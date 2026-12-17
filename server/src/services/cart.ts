import { db } from '../../db/index.js';
import { config } from '../../config/index.js';
import { AppError } from '../middleware/errors.js';
import { parseAddressId, publicSellerId } from '../utils/ids.js';
import { mapProduct } from './catalogue.js';
import { evaluateTargetedCoupon, mapBundle } from './marketing.service.js';
import { calculateDistanceDeliveryFee } from './delivery.js';

const cartIdForUser = db.prepare("SELECT id FROM carts WHERE user_id = ? AND status = 'active'");

export function getOrCreateCartId(userId) {
  let cart = cartIdForUser.get(userId);
  if (!cart) {
    const result = db.prepare(
      "INSERT INTO carts (user_id, status) VALUES (?, 'active')",
    ).run(userId);
    cart = { id: Number(result.lastInsertRowid) };
  }
  return cart.id;
}

function cartRows(cartId) {
  return db.prepare(`
    SELECT p.id, p.name, p.generic_name, p.description, p.price, p.stock_qty,
           p.requires_prescription, p.is_active, c.name AS category,
           s.id AS seller_id, s.pharmacy_name AS seller_name,
           s.latitude AS seller_latitude, s.longitude AS seller_longitude,
           (SELECT image_url FROM product_images pi
            WHERE pi.product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image,
           ci.quantity
    FROM cart_items ci
    JOIN products p ON p.id = ci.product_id
    JOIN categories c ON c.id = p.category_id
    JOIN sellers s ON s.id = p.seller_id
    WHERE ci.cart_id = ?
    ORDER BY p.id
  `).all(cartId);
}

function cartBundleRows(cartId) {
  const rows = db.prepare(`
    SELECT b.*, s.pharmacy_name AS seller_name, cb.quantity AS cart_quantity
    FROM cart_bundles cb
    JOIN product_bundles b ON b.id = cb.bundle_id
    LEFT JOIN sellers s ON s.id = b.seller_id
    WHERE cb.cart_id = ?
    ORDER BY b.id
  `).all(cartId);

  return rows.map((row) => {
    const mapped = mapBundle(row);
    const maxStock = mapped.items.length > 0
      ? Math.min(...mapped.items.map((item) => Math.floor(item.stock_qty / item.quantity)))
      : 0;
    return {
      ...mapped,
      quantity: row.cart_quantity,
      maxQuantity: Math.max(0, maxStock),
    };
  });
}

function validCoupon(couponId) {
  if (!couponId) return null;
  return db.prepare(`
    SELECT id, code, title, seller_id, discount_type, discount_value,
           min_order_amt, max_discount_amt, first_order_only, usage_limit, used_count,
           valid_from, valid_to, is_active
    FROM coupons
    WHERE id = ?
  `).get(couponId) || null;
}

export function calculateDiscount(subtotal, coupon, allowBelowMinimum = false) {
  if (!coupon || (subtotal < coupon.min_order_amt && !allowBelowMinimum)) return 0;
  const discount = coupon.discount_type === 'percent'
    ? Math.round((subtotal * coupon.discount_value) / 100)
    : coupon.discount_value;
  return Math.min(subtotal, discount);
}

function buildEligibleCouponLines(rows, bundles) {
  const lines = rows.map((row) => ({
    seller_id: row.seller_id,
    price: row.price,
    quantity: row.quantity,
  }));
  for (const b of bundles) {
    lines.push({
      seller_id: b.seller_id,
      price: Math.round(b.bundlePrice * 100),
      quantity: b.quantity,
    });
  }
  return lines;
}

export function getCart(userId, addressId = undefined) {
  const cartId = getOrCreateCartId(userId);
  const rows = cartRows(cartId);
  const bundles = cartBundleRows(cartId);

  const items = rows.map((row) => ({ ...mapProduct(row), quantity: row.quantity }));
const itemsSubtotalPaisa = rows.reduce((sum, row) => sum + row.price * row.quantity, 0);
  const bundlesOriginalPaisa = bundles.reduce((sum, b) => sum + Math.round(b.originalTotal * 100) * b.quantity, 0);
  const bundlesSubtotalPaisa = bundles.reduce((sum, b) => sum + Math.round(b.bundlePrice * 100) * b.quantity, 0);
  const bundleSavingsPaisa = Math.max(0, bundlesOriginalPaisa - bundlesSubtotalPaisa);

  const subtotalPaisa = itemsSubtotalPaisa + bundlesSubtotalPaisa;

  const cartMeta = db.prepare('SELECT coupon_id, points_to_redeem FROM carts WHERE id = ?').get(cartId);
  const coupon = validCoupon(cartMeta?.coupon_id);
  let discountPaisa = 0;
  let activeCouponCode = null;
  if (coupon && (rows.length > 0 || bundles.length > 0)) {
    try {
      discountPaisa = evaluateTargetedCoupon(userId, coupon, buildEligibleCouponLines(rows, bundles));
      activeCouponCode = coupon.code;
    } catch {
      discountPaisa = 0;
    }
  }

  // Loyalty points calculation (1 pt = BDT 1 = 100 paisa, capped to remaining product/bundle subtotal)
  const userRow = db.prepare('SELECT loyalty_points FROM users WHERE id = ?').get(userId);
  const loyaltyBalance = Math.max(0, Number(userRow?.loyalty_points || 0));
  const maxRedeemablePoints = Math.min(
    loyaltyBalance,
    Math.floor(Math.max(0, subtotalPaisa - discountPaisa) / 100),
  );
  const rawRequestedPts = Math.max(0, Math.floor(Number(cartMeta?.points_to_redeem || 0)));
  const pointsRedeemed = Math.min(rawRequestedPts, maxRedeemablePoints);
  if (pointsRedeemed !== rawRequestedPts) {
    db.prepare('UPDATE carts SET points_to_redeem = ? WHERE id = ?').run(pointsRedeemed, cartId);
  }
  const pointsDiscountPaisa = pointsRedeemed * 100;

  const sellers = new Map();
  for (const row of rows) {
    if (!sellers.has(row.seller_id)) {
      sellers.set(row.seller_id, {
        sellerId: row.seller_id,
        sellerName: row.seller_name,
        latitude: row.seller_latitude,
        longitude: row.seller_longitude,
      });
    }
  }
  for (const b of bundles) {
    if (b.seller_id && !sellers.has(b.seller_id)) {
      sellers.set(b.seller_id, {
        sellerId: b.seller_id,
        sellerName: b.seller_name,
        latitude: b.seller_latitude,
        longitude: b.seller_longitude,
      });
    }
  }
  const sellerCount = sellers.size;

  let deliveryAddress = null;
  if (addressId) {
    const internalAddressId = parseAddressId(addressId);
    deliveryAddress = db.prepare('SELECT id, latitude, longitude FROM addresses WHERE id = ? AND user_id = ?')
      .get(internalAddressId, userId);
  } else {
    deliveryAddress = db.prepare('SELECT id, latitude, longitude FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC LIMIT 1')
      .get(userId);
  }

  let shippingFee = 0;
  const deliveryBreakdown = [];
  if (deliveryAddress && sellerCount > 0) {
    for (const seller of sellers.values()) {
      const calc = calculateDistanceDeliveryFee(
        seller.latitude,
        seller.longitude,
        deliveryAddress.latitude,
        deliveryAddress.longitude,
      );
      shippingFee += calc.feePaisa;
      deliveryBreakdown.push({
        sellerId: publicSellerId(seller.sellerId),
        sellerName: seller.sellerName,
        distanceKm: calc.distanceKm,
        fee: calc.feePaisa / 100,
        ruleLabel: calc.ruleLabel,
      });
    }
  } else {
    shippingFee = sellerCount * config.deliveryFee * 100;
  }
  const shippingFeePaisa = shippingFee;

  return {
    items,
    bundles,
    itemsSubtotal: itemsSubtotalPaisa / 100,
    bundlesOriginalSubtotal: bundlesOriginalPaisa / 100,
    bundlesSubtotal: bundlesSubtotalPaisa / 100,
    bundleSavings: bundleSavingsPaisa / 100,
    subtotal: subtotalPaisa / 100,
    discount: discountPaisa / 100,
    couponCode: activeCouponCode,
    loyaltyBalance,
    maxRedeemablePoints,
    pointsRedeemed,
    pointsDiscount: pointsDiscountPaisa / 100,
    sellerCount,
shippingFee: shippingFeePaisa / 100,
  deliveryBreakdown,
  distanceBased: Boolean(deliveryAddress),
  totalItems: items.reduce((sum, item) => sum + item.quantity, 0) +
    bundles.reduce((sum, b) => sum + b.quantity, 0),
  total: Math.max(0, subtotalPaisa - discountPaisa - pointsDiscountPaisa + shippingFeePaisa) / 100,
  };
}

function assertCombinedStockAvailable(cartId, extraProductNeeds = new Map()) {
  const needed = new Map(extraProductNeeds);
  for (const row of cartRows(cartId)) {
    needed.set(row.id, (needed.get(row.id) || 0) + row.quantity);
  }
  for (const b of cartBundleRows(cartId)) {
    for (const item of b.items) {
      needed.set(item.product_id, (needed.get(item.product_id) || 0) + item.quantity * b.quantity);
    }
  }
  for (const [productId, totalQty] of needed.entries()) {
    const product = db.prepare('SELECT name, stock_qty, is_active FROM products WHERE id = ?').get(productId);
    if (!product || !product.is_active) throw new AppError(404, 'A medicine in your cart is unavailable.');
    if (totalQty > product.stock_qty) {
      throw new AppError(409, `Requested quantity for ${product.name} exceeds available stock (${product.stock_qty}).`);
    }
  }
}

export function addCartItem(userId, productId, quantity) {
  const cartId = getOrCreateCartId(userId);
  const product = db.prepare(
    'SELECT id, stock_qty, is_active FROM products WHERE id = ?',
  ).get(productId);
  if (!product || !product.is_active) throw new AppError(404, 'Product is unavailable.');

  const existing = db.prepare(
    'SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?',
  ).get(cartId, productId);
  const newQuantity = (existing?.quantity || 0) + quantity;
  assertCombinedStockAvailable(cartId, new Map([[productId, quantity]]));

  db.prepare(`
    INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)
    ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = excluded.quantity
  `).run(cartId, productId, newQuantity);
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function updateCartItem(userId, productId, quantity) {
  const cartId = getOrCreateCartId(userId);
  const product = db.prepare('SELECT stock_qty, is_active FROM products WHERE id = ?').get(productId);
  if (!product?.is_active) throw new AppError(404, 'Product is unavailable.');
  const existing = db.prepare('SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?').get(cartId, productId);
  if (!existing) throw new AppError(404, 'Cart item not found.');

  const delta = quantity - existing.quantity;
  if (delta > 0) {
    assertCombinedStockAvailable(cartId, new Map([[productId, delta]]));
  }

  db.prepare(
    'UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?',
  ).run(quantity, cartId, productId);
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function removeCartItem(userId, productId) {
  const cartId = getOrCreateCartId(userId);
  const result = db.prepare(
    'DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?',
  ).run(cartId, productId);
  if (!result.changes) throw new AppError(404, 'Cart item not found.');
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function addCartBundle(userId, bundleId, quantity = 1) {
  const cartId = getOrCreateCartId(userId);
  const bundleRow = db.prepare('SELECT * FROM product_bundles WHERE id = ? AND is_active = 1').get(bundleId);
  if (!bundleRow) throw new AppError(404, 'Bundle is unavailable.');
  const mapped = mapBundle(bundleRow);

  const extra = new Map();
  for (const item of mapped.items) {
    extra.set(item.product_id, (extra.get(item.product_id) || 0) + item.quantity * quantity);
  }
  assertCombinedStockAvailable(cartId, extra);

  const existing = db.prepare('SELECT quantity FROM cart_bundles WHERE cart_id = ? AND bundle_id = ?').get(cartId, bundleId);
  const newQty = (existing?.quantity || 0) + quantity;
  db.prepare(`
    INSERT INTO cart_bundles (cart_id, bundle_id, quantity) VALUES (?, ?, ?)
    ON CONFLICT (cart_id, bundle_id) DO UPDATE SET quantity = excluded.quantity
  `).run(cartId, bundleId, newQty);
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function updateCartBundle(userId, bundleId, quantity) {
  const cartId = getOrCreateCartId(userId);
  const existing = db.prepare('SELECT quantity FROM cart_bundles WHERE cart_id = ? AND bundle_id = ?').get(cartId, bundleId);
  if (!existing) throw new AppError(404, 'Bundle not found in cart.');

  const delta = quantity - existing.quantity;
  if (delta > 0) {
    const bundleRow = db.prepare('SELECT * FROM product_bundles WHERE id = ? AND is_active = 1').get(bundleId);
    if (!bundleRow) throw new AppError(404, 'Bundle is no longer available.');
    const mapped = mapBundle(bundleRow);
    const extra = new Map();
    for (const item of mapped.items) {
      extra.set(item.product_id, (extra.get(item.product_id) || 0) + item.quantity * delta);
    }
    assertCombinedStockAvailable(cartId, extra);
  }

  db.prepare('UPDATE cart_bundles SET quantity = ? WHERE cart_id = ? AND bundle_id = ?').run(quantity, cartId, bundleId);
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function removeCartBundle(userId, bundleId) {
  const cartId = getOrCreateCartId(userId);
  const result = db.prepare('DELETE FROM cart_bundles WHERE cart_id = ? AND bundle_id = ?').run(cartId, bundleId);
  if (!result.changes) throw new AppError(404, 'Bundle not found in cart.');
  db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
}

export function applyCartCoupon(userId, code) {
  const cartId = getOrCreateCartId(userId);
  const coupon = db.prepare(`
    SELECT id, code, title, seller_id, discount_type, discount_value,
           min_order_amt, max_discount_amt, first_order_only, usage_limit, used_count,
           valid_from, valid_to, is_active
    FROM coupons
    WHERE upper(code) = upper(?)
  `).get(code);
  if (!coupon) throw new AppError(404, 'Coupon is invalid or expired.');

  const rows = cartRows(cartId);
  const bundles = cartBundleRows(cartId);
  if (rows.length === 0 && bundles.length === 0) {
    throw new AppError(422, 'Add items or a bundle to your cart before applying a promo code.');
  }
  evaluateTargetedCoupon(userId, coupon, buildEligibleCouponLines(rows, bundles));

  db.prepare('UPDATE carts SET coupon_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(coupon.id, cartId);
}

export function removeCartCoupon(userId) {
  const cartId = getOrCreateCartId(userId);
  db.prepare('UPDATE carts SET coupon_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(cartId);
}

export function clearCartItems(userId) {
  const cartId = getOrCreateCartId(userId);
  const clear = db.transaction(() => {
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
    db.prepare('DELETE FROM cart_bundles WHERE cart_id = ?').run(cartId);
    db.prepare('UPDATE carts SET coupon_id = NULL, points_to_redeem = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
  });
  clear();
}