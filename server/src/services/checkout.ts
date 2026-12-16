import { randomUUID } from 'node:crypto';
import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { parseAddressId, parseDigitalRxId, parsePrescriptionId } from '../utils/ids.js';
import { calculateDiscount } from './cart.js';
import { calculateDistanceDeliveryFee } from './delivery.js';
import { getOrderView } from './orders.js';
import { assertCustomerPrescription } from './prescriptions.js';
import { awardOrderLoyaltyPoints, evaluateTargetedCoupon, mapBundle } from './marketing.service.js';

export function createOrdersFromCart(
  userId,
  { addressId, paymentMethod, prescriptionId = undefined, digitalPrescriptionId = undefined },
) {
  const addressInternalId = parseAddressId(addressId);
  const prescriptionInternalId = prescriptionId ? parsePrescriptionId(prescriptionId) : null;
  const digitalRxInternalId = digitalPrescriptionId ? parseDigitalRxId(digitalPrescriptionId) : null;
  const checkoutReference = `SB-CHECKOUT-${randomUUID()}`;

  const transaction = db.transaction(() => {
    const cart = db.prepare("SELECT id, coupon_id, points_to_redeem FROM carts WHERE user_id = ? AND status = 'active'").get(userId);
    if (!cart) throw new AppError(422, 'Your cart is empty.');

    const address = db.prepare('SELECT id, latitude, longitude FROM addresses WHERE id = ? AND user_id = ?')
      .get(addressInternalId, userId);
    if (!address) throw new AppError(404, 'Delivery address not found.');

    const items = db.prepare(`
      SELECT ci.product_id, ci.quantity, p.price, p.stock_qty, p.is_active,
             p.seller_id, p.name, p.requires_prescription,
             s.latitude AS seller_latitude, s.longitude AS seller_longitude
      FROM cart_items ci
      JOIN products p ON p.id = ci.product_id
      JOIN sellers s ON s.id = p.seller_id
      WHERE ci.cart_id = ?
      ORDER BY p.seller_id, p.id
    `).all(cart.id);

    const rawBundles = db.prepare(`
      SELECT b.*, s.pharmacy_name AS seller_name, cb.quantity AS cart_quantity
      FROM cart_bundles cb
      JOIN product_bundles b ON b.id = cb.bundle_id
      LEFT JOIN sellers s ON s.id = b.seller_id
      WHERE cb.cart_id = ?
      ORDER BY b.seller_id, b.id
    `).all(cart.id);

    if (items.length === 0 && rawBundles.length === 0) throw new AppError(422, 'Your cart is empty.');

    const mappedBundles = rawBundles.map((row) => ({
      ...mapBundle(row),
      cartQuantity: row.cart_quantity,
    }));

    // Validate combined stock across individual items + bundle items
    const stockRequired = new Map();
    let requiresPrescription = false;

    for (const item of items) {
      if (!item.is_active) throw new AppError(409, `${item.name} is no longer available.`);
      if (item.requires_prescription) requiresPrescription = true;
      stockRequired.set(item.product_id, {
        name: item.name,
        stock: item.stock_qty,
        qty: (stockRequired.get(item.product_id)?.qty || 0) + item.quantity,
      });
    }
  for (const bundle of mappedBundles) {
      if (!bundle.is_active) throw new AppError(409, `Bundle "${bundle.name}" is no longer available.`);
      for (const bItem of bundle.items) {
        if (!bItem.is_active) throw new AppError(409, `${bItem.name} inside "${bundle.name}" is unavailable.`);
        if (bItem.requires_prescription) requiresPrescription = true;
        stockRequired.set(bItem.product_id, {
          name: bItem.name,
          stock: bItem.stock_qty,
          qty: (stockRequired.get(bItem.product_id)?.qty || 0) + bItem.quantity * bundle.cartQuantity,
        });
      }
    }

    for (const entry of stockRequired.values()) {
      if (entry.qty > entry.stock) {
        throw new AppError(409, `${entry.name} no longer has enough stock.`);
      }
    }

    if (requiresPrescription || items.some((item) => item.requires_prescription)) {
      if (prescriptionInternalId) {
        assertCustomerPrescription(prescriptionInternalId, userId);
      } else if (digitalRxInternalId) {
        const drx = db.prepare('SELECT id, patient_id FROM digital_prescriptions WHERE id = ?').get(digitalRxInternalId);
        if (!drx || drx.patient_id !== userId) {
          throw new AppError(404, 'Digital prescription not found.');
        }
      } else {
        throw new AppError(422, 'Upload a prescription for the prescription-only medicines in your cart.');
      }
    }


    // Build seller groups combining regular items + locked bundles
    const groups = new Map();
    const ensureGroup = (sellerId) => {
      if (!groups.has(sellerId)) {
        groups.set(sellerId, {
          sellerId,
          items: [],
          bundles: [],
          subtotal: 0,
          bundleDiscount: 0,
          discount: 0,
        });
      }
      return groups.get(sellerId);
    };

    for (const item of items) {
      const group = ensureGroup(item.seller_id);
        if (group.sellerLatitude == null) group.sellerLatitude = item.seller_latitude;
        if (group.sellerLongitude == null) group.sellerLongitude = item.seller_longitude;
      group.items.push(item);
      group.subtotal += item.price * item.quantity;
    }

    for (const bundle of mappedBundles) {
      const group = ensureGroup(bundle.seller_id);
      const bundleUnitPaisa = Math.round(bundle.bundlePrice * 100);
      const originalUnitPaisa = Math.round(bundle.originalTotal * 100);
      const savingsPerBundlePaisa = Math.max(0, originalUnitPaisa - bundleUnitPaisa);
      group.bundles.push({
        ...bundle,
        bundleUnitPaisa,
        originalUnitPaisa,
      });
      group.subtotal += bundleUnitPaisa * bundle.cartQuantity;
      group.bundleDiscount += savingsPerBundlePaisa * bundle.cartQuantity;
    }

    const couponLines = [
      ...items.map((i) => ({ seller_id: i.seller_id, price: i.price, quantity: i.quantity })),
      ...mappedBundles.map((b) => ({
        seller_id: b.seller_id,
        price: Math.round(b.bundlePrice * 100),
        quantity: b.cartQuantity,
      })),
    ];

    const cartSubtotal = [...groups.values()].reduce((sum, g) => sum + g.subtotal, 0);
    let coupon = null;
    let totalDiscount = 0;
    if (cart.coupon_id) {
      coupon = db.prepare(`
        SELECT id, code, seller_id, discount_type, discount_value,
               min_order_amt, max_discount_amt, first_order_only, usage_limit, used_count,
               valid_from, valid_to, is_active
        FROM coupons
        WHERE id = ?
      `).get(cart.coupon_id);
      totalDiscount = evaluateTargetedCoupon(userId, coupon, couponLines);
    }

    const requestedPts = Number(cart.points_to_redeem || 0);
    const userLoyalty = requestedPts > 0
      ? db.prepare('SELECT loyalty_points FROM users WHERE id = ?').get(userId)
      : null;
    const usablePts = Math.min(
      requestedPts,
      userLoyalty?.loyalty_points || 0,
      Math.floor(Math.max(0, cartSubtotal - totalDiscount) / 100),
    );
    const pointsDiscountPaisa = usablePts * 100;

    const sellerGroups = [...groups.values()];
    const eligibleGroups = coupon?.seller_id
      ? sellerGroups.filter((g) => g.sellerId === coupon.seller_id)
      : sellerGroups;
    const eligibleSubtotal = eligibleGroups.reduce((sum, g) => sum + g.subtotal, 0);

    let allocatedDiscount = 0;
    for (const group of sellerGroups) {
      if (coupon?.seller_id && group.sellerId !== coupon.seller_id) {
        group.discount = 0;
      } else {
        group.discount = eligibleSubtotal > 0
          ? Math.floor((totalDiscount * group.subtotal) / eligibleSubtotal)
          : 0;
        allocatedDiscount += group.discount;
      }
    }
    for (let remainder = totalDiscount - allocatedDiscount, index = 0; remainder > 0 && eligibleGroups.length > 0; remainder -= 1, index += 1) {
      eligibleGroups[index % eligibleGroups.length].discount += 1;
    }

    const insertOrder = db.prepare(`
      INSERT INTO orders
        (customer_id, seller_id, address_id, coupon_id, status, subtotal, discount_amt, bundle_discount_amt, delivery_fee, total_amt, points_redeemed, points_discount_amt, digital_prescription_id)
      VALUES (?, ?, ?, ?, 'placed', ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertDelivery = db.prepare(`
      INSERT INTO deliveries (order_id, distance_km, fee_rule_id, status)
      VALUES (?, ?, ?, 'pending')
    `);
    const insertOrderItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
    );
    const insertOrderBundle = db.prepare(`
      INSERT INTO order_bundles (order_id, bundle_id, bundle_name, quantity, original_unit_price, bundle_unit_price)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertHistory = db.prepare(
      "INSERT INTO order_status_history (order_id, status, changed_by) VALUES (?, 'placed', ?)",
    );
    const insertPayment = db.prepare(`
      INSERT INTO payments (order_id, checkout_reference, method, status, amount)
      VALUES (?, ?, ?, 'pending', ?)
    `);
    const updateStock = db.prepare(
      'UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND stock_qty >= ? AND is_active = 1',
    );
    const insertOrderPrescription = db.prepare(
      "INSERT INTO order_prescriptions (order_id, prescription_id, status) VALUES (?, ?, 'pending')",
    );
    const orderIds = [];

    let pointsApplied = false;
    for (const group of sellerGroups) {
      const deliveryCalc = calculateDistanceDeliveryFee(
        group.sellerLatitude,
        group.sellerLongitude,
        address.latitude,
        address.longitude,
      );
      const deliveryFee = deliveryCalc.feePaisa;
      const orderPts = !pointsApplied ? usablePts : 0;
      const orderPtsDiscount = !pointsApplied ? pointsDiscountPaisa : 0;
      pointsApplied = true;
      const total = Math.max(0, group.subtotal - group.discount - orderPtsDiscount + deliveryFee);
      const hasRx = group.items.some((item) => item.requires_prescription) ||
    group.bundles.some((b) => b.items.some((item) => item.requires_prescription));
      const orderResult = insertOrder.run(
        userId,
        group.sellerId,
        addressInternalId,
        coupon?.id || null,
        group.subtotal,
        group.discount,
        group.bundleDiscount,
        deliveryFee,
        total,
        orderPts,
        orderPtsDiscount,
        hasRx && !prescriptionInternalId ? digitalRxInternalId : null,
      );
      const orderId = Number(orderResult.lastInsertRowid);
      orderIds.push(orderId);
      insertDelivery.run(orderId, deliveryCalc.distanceKm, deliveryCalc.feeRuleId);
      insertHistory.run(orderId, userId);
      insertPayment.run(orderId, checkoutReference, paymentMethod, total);

      // Consolidate product quantities for order_items & stock deduction
      const consolidatedItems = new Map();
      for (const item of group.items) {
        const entry = consolidatedItems.get(item.product_id) || {
          productId: item.product_id,
          name: item.name,
          quantity: 0,
          unitPrice: item.price,
          requiresPrescription: false,
        };
        entry.quantity += item.quantity;
        if (item.requires_prescription) entry.requiresPrescription = true;
        consolidatedItems.set(item.product_id, entry);
      }
     for (const bundle of group.bundles) {
        insertOrderBundle.run(
          orderId,
          bundle.id,
          bundle.name,
          bundle.cartQuantity,
          bundle.originalUnitPaisa,
          bundle.bundleUnitPaisa,
      );
      for (const bItem of bundle.items) {
        const discountedUnitPrice = bundle.originalUnitPaisa > 0
          ? Math.round((bItem.price * 100 * bundle.bundleUnitPaisa) / bundle.originalUnitPaisa)
          : Math.round(bItem.price * 100);
        const entry = consolidatedItems.get(bItem.product_id) || {
          productId: bItem.product_id,
          name: bItem.name,
          quantity: 0,
          unitPrice: discountedUnitPrice,
          requiresPrescription: false,
        };
        entry.quantity += bItem.quantity * bundle.cartQuantity;
        if (bItem.requires_prescription) entry.requiresPrescription = true;
        consolidatedItems.set(bItem.product_id, entry);
      }
    }

    let groupHasRx = false;
    for (const entry of consolidatedItems.values()) {
      if (entry.requiresPrescription) groupHasRx = true;
      const stockResult = updateStock.run(entry.quantity, entry.productId, entry.quantity);
      if (!stockResult.changes) throw new AppError(409, `${entry.name} no longer has enough stock.`);
      insertOrderItem.run(orderId, entry.productId, entry.quantity, entry.unitPrice);
    }

    // Each pharmacy selling prescription-only items gets its own review of the uploaded prescription.
    if ((groupHasRx || hasRx) && prescriptionInternalId) {
        insertOrderPrescription.run(orderId, prescriptionInternalId);
      }
    }

    const checkedOut = db.prepare(
      "UPDATE carts SET status = 'checked_out', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'active'",
    ).run(cart.id);
    if (!checkedOut.changes) throw new AppError(409, 'Cart has already been checked out.');
    if (coupon) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(coupon.id);
    }

    if (usablePts > 0) {
      db.prepare('UPDATE users SET loyalty_points = loyalty_points - ? WHERE id = ?').run(usablePts, userId);
      db.prepare(`
        INSERT INTO loyalty_transactions (user_id, order_id, tx_type, points_delta, description)
        VALUES (?, ?, 'redeem_checkout', ?, ?)
      `).run(userId, orderIds[0], -usablePts, `Redeemed ${usablePts} loyalty points at checkout`);
    }

    const netSpend = Math.max(0, cartSubtotal - totalDiscount - pointsDiscountPaisa);
    if (orderIds.length > 0 && netSpend > 0) {
      awardOrderLoyaltyPoints(userId, orderIds[0], netSpend);
    }

    return { orderIds, checkoutReference };
  });

  const { orderIds: createdOrderIds, checkoutReference: reference } = transaction();
  return {
    checkoutReference: reference,
    orders: createdOrderIds.map((id) => getOrderView(id)),
  };
}