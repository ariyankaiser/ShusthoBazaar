import { db } from '../db/index.js';

const DEMO_CUSTOMERS = [
  {
    fullName: 'Aminul Islam',
    email: 'customer@shusthobazaar.demo',
    phone: '+8801711000100',
    area: 'Gulshan-2',
    addressLine: 'House 12, Road 53, Gulshan-2',
    postalCode: '1212',
    lat: 23.7925,
    lng: 90.4078,
    referralCode: 'AMIN100',
  },
  {
    fullName: 'Nusrat Jahan',
    email: 'nusrat@shusthobazaar.demo',
    phone: '+8801711000101',
    area: 'Dhanmondi',
    addressLine: 'House 18, Road 7, Dhanmondi',
    postalCode: '1205',
    lat: 23.7461,
    lng: 90.3742,
    referralCode: 'NUSR101',
  },
  {
    fullName: 'Tanvir Ahmed',
    email: 'tanvir@shusthobazaar.demo',
    phone: '+8801711000102',
    area: 'Uttara',
    addressLine: 'House 42, Sector 7, Uttara',
    postalCode: '1230',
    lat: 23.8693,
    lng: 90.3984,
    referralCode: 'TANV102',
  },
  {
    fullName: 'Farhana Akter',
    email: 'farhana@shusthobazaar.demo',
    phone: '+8801711000103',
    area: 'Mirpur',
    addressLine: 'Block C, Section 10, Mirpur',
    postalCode: '1216',
    lat: 23.8069,
    lng: 90.3687,
    referralCode: 'FARH103',
  },
];

const run = db.transaction(() => {
  const customerRole = db.prepare("SELECT id FROM roles WHERE name = 'customer'").get();
  if (!customerRole) throw new Error('Customer role missing in roles table.');

  const existingCustomer = db.prepare(
    "SELECT password_hash FROM users WHERE email = 'customer@shusthobazaar.demo' LIMIT 1",
  ).get() || db.prepare(
    'SELECT password_hash FROM users WHERE role_id = ? LIMIT 1',
  ).get(customerRole.id);
  if (!existingCustomer) throw new Error('No existing customer account found to copy password hash from.');

  const lazzSeller = db.prepare(
    "SELECT id, pharmacy_name FROM sellers WHERE lower(pharmacy_name) LIKE '%lazz%' LIMIT 1",
  ).get() || db.prepare('SELECT id, pharmacy_name FROM sellers LIMIT 1').get();
  if (!lazzSeller) throw new Error('No seller found in database.');

  const otherSellers = db.prepare(
    "SELECT id, pharmacy_name FROM sellers WHERE id != ? AND status = 'approved'",
  ).all(lazzSeller.id);

  let lazzCoupon = db.prepare("SELECT * FROM coupons WHERE upper(code) = 'LAZZ15'").get();
  if (!lazzCoupon) {
    const now = new Date().toISOString();
    const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const res = db.prepare(`
      INSERT INTO coupons (
        code, title, description, seller_id, discount_type, discount_value,
        min_order_amt, max_discount_amt, first_order_only, valid_from, valid_to, is_active
      ) VALUES ('LAZZ15', 'Lazz Pharma 15% Off', '15% savings on Lazz Pharma orders', ?, 'percent', 15, 25000, 30000, 0, ?, ?, 1)
    `).run(lazzSeller.id, now, nextYear);
    lazzCoupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(res.lastInsertRowid));
  }

  const lazzProducts = db.prepare(
    'SELECT id, name, price FROM products WHERE seller_id = ? AND is_active = 1 AND price > 0',
  ).all(lazzSeller.id);
  if (lazzProducts.length === 0) throw new Error('Lazz Pharma has no active products.');

  const allProductsBySeller = new Map();
  allProductsBySeller.set(lazzSeller.id, lazzProducts);
  for (const s of otherSellers) {
    const prods = db.prepare(
      'SELECT id, name, price FROM products WHERE seller_id = ? AND is_active = 1 AND price > 0',
    ).all(s.id);
    if (prods.length > 0) allProductsBySeller.set(s.id, prods);
  }

  const lazzBundles = db.prepare(
    'SELECT * FROM product_bundles WHERE seller_id = ? AND is_active = 1',
  ).all(lazzSeller.id).map((b) => {
    const items = db.prepare(`
      SELECT bi.product_id, bi.quantity, p.price
      FROM bundle_items bi JOIN products p ON p.id = bi.product_id
      WHERE bi.bundle_id = ?
    `).all(b.id);
    const originalUnitPaisa = items.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const bundleUnitPaisa = b.bundle_price ?? originalUnitPaisa;
    return { ...b, items, originalUnitPaisa, bundleUnitPaisa };
  }).filter((b) => b.items.length > 0 && b.bundleUnitPaisa > 0);

  const insertUser = db.prepare(`
    INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active, loyalty_points, referral_code)
    VALUES (?, ?, ?, ?, ?, 1, 0, ?)
  `);
  const insertAddress = db.prepare(`
    INSERT INTO addresses (user_id, label, recipient, phone, postal_code, address_line, area, city, latitude, longitude, is_default)
    VALUES (?, 'Home', ?, ?, ?, ?, ?, 'Dhaka', ?, ?, 1)
  `);
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      customer_id, seller_id, address_id, coupon_id, status,
      subtotal, discount_amt, bundle_discount_amt, delivery_fee, total_amt, placed_at
    ) VALUES (?, ?, ?, ?, 'delivered', ?, ?, ?, ?, ?, ?)
  `);
  const insertOrderItem = db.prepare(
    'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
  );
  const insertOrderBundle = db.prepare(`
    INSERT INTO order_bundles (order_id, bundle_id, bundle_name, quantity, original_unit_price, bundle_unit_price)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertHistory = db.prepare(
    'INSERT INTO order_status_history (order_id, status, changed_by, changed_at) VALUES (?, ?, ?, ?)',
  );
  const insertPayment = db.prepare(`
    INSERT INTO payments (order_id, checkout_reference, method, status, amount, transaction_id, paid_at, created_at)
    VALUES (?, ?, 'mock', 'success', ?, ?, ?, ?)
  `);
  const insertInvoice = db.prepare(
    'INSERT INTO invoices (order_id, invoice_no, issued_at) VALUES (?, ?, ?)',
  );
  const insertLoyaltyTx = db.prepare(`
    INSERT INTO loyalty_transactions (user_id, order_id, tx_type, points_delta, description, created_at)
    VALUES (?, ?, 'earn_order', ?, ?, ?)
  `);

  const sellerPool = [...allProductsBySeller.keys()];
  let totalCreatedOrders = 0;

  for (let cIdx = 0; cIdx < DEMO_CUSTOMERS.length; cIdx += 1) {
    const cust = DEMO_CUSTOMERS[cIdx];
    let userRow = db.prepare('SELECT id, loyalty_points FROM users WHERE email = ?').get(cust.email);
    let userId;

    if (!userRow) {
      const userRes = insertUser.run(
        customerRole.id,
        cust.fullName,
        cust.email,
        cust.phone,
        existingCustomer.password_hash,
        cust.referralCode,
      );
      userId = Number(userRes.lastInsertRowid);
    } else {
      userId = userRow.id;
    }

    let addrRow = db.prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1').get(userId);
    if (!addrRow) {
      const addrRes = insertAddress.run(
        userId,
        cust.fullName,
        cust.phone,
        cust.postalCode,
        cust.addressLine,
        cust.area,
        cust.lat,
        cust.lng,
      );
      addrRow = { id: Number(addrRes.lastInsertRowid) };
    }
    const addressId = addrRow.id;

    // Check how many orders this customer already has and top up to 15
    const existingOrderCount = db.prepare('SELECT COUNT(*) AS cnt FROM orders WHERE customer_id = ?').get(userId).cnt;
    const ordersToCreate = Math.max(0, 15 - existingOrderCount);
    if (ordersToCreate === 0) {
      console.log(`${cust.fullName} (${cust.email}) already has ${existingOrderCount} orders.`);
      continue;
    }

    let earnedPointsTotal = 0;

    for (let i = 0; i < ordersToCreate; i += 1) {
      const isLazzOrder = i % 4 !== 3 || sellerPool.length === 1;
      const sellerId = isLazzOrder
        ? lazzSeller.id
        : sellerPool[(i + cIdx) % sellerPool.length];
      const catalog = allProductsBySeller.get(sellerId);

      const targetSubtotal = 36000 + ((cIdx * 17000 + i * 13500) % 58000);
      const lineItems = new Map();
      let subtotal = 0;
      let bundleDiscountAmt = 0;
      let chosenBundle = null;

      if (isLazzOrder && lazzBundles.length > 0 && i % 3 === 0) {
        chosenBundle = lazzBundles[(i + cIdx) % lazzBundles.length];
        if (chosenBundle.bundleUnitPaisa <= 90000) {
          subtotal += chosenBundle.bundleUnitPaisa;
          bundleDiscountAmt += Math.max(0, chosenBundle.originalUnitPaisa - chosenBundle.bundleUnitPaisa);
          for (const bItem of chosenBundle.items) {
            const discountedUnit = chosenBundle.originalUnitPaisa > 0
              ? Math.round((bItem.price * chosenBundle.bundleUnitPaisa) / chosenBundle.originalUnitPaisa)
              : bItem.price;
            lineItems.set(bItem.product_id, {
              productId: bItem.product_id,
              qty: bItem.quantity,
              unitPrice: discountedUnit,
            });
          }
        } else {
          chosenBundle = null;
        }
      }

      let cursor = (i * 3 + cIdx) % catalog.length;
      let guard = 0;
      while (subtotal < targetSubtotal && guard < 20) {
        const prod = catalog[cursor % catalog.length];
        cursor += 1;
        guard += 1;
        if (prod.price <= 0 || subtotal + prod.price > 98000) continue;
        const entry = lineItems.get(prod.id) || { productId: prod.id, qty: 0, unitPrice: prod.price };
        entry.qty += 1;
        lineItems.set(prod.id, entry);
        subtotal += prod.price;
      }

      let couponId = null;
      let discountAmt = 0;
      if (isLazzOrder && subtotal >= lazzCoupon.min_order_amt) {
        couponId = lazzCoupon.id;
        discountAmt = lazzCoupon.discount_type === 'percent'
          ? Math.round((subtotal * lazzCoupon.discount_value) / 100)
          : lazzCoupon.discount_value;
        if (lazzCoupon.max_discount_amt != null && discountAmt > lazzCoupon.max_discount_amt) {
          discountAmt = lazzCoupon.max_discount_amt;
        }
        discountAmt = Math.min(subtotal, discountAmt);
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(lazzCoupon.id);
      }

      const deliveryFee = 6000;
      const totalAmt = Math.max(30000, subtotal - discountAmt + deliveryFee);

      const daysAgo = (ordersToCreate - i) * 9 + cIdx * 2;
      const placedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();

      const orderRes = insertOrder.run(
        userId,
        sellerId,
        addressId,
        couponId,
        subtotal,
        discountAmt,
        bundleDiscountAmt,
        deliveryFee,
        totalAmt,
        placedAt,
      );
      const orderId = Number(orderRes.lastInsertRowid);
      totalCreatedOrders += 1;

      for (const entry of lineItems.values()) {
        insertOrderItem.run(orderId, entry.productId, entry.qty, entry.unitPrice);
      }

      if (chosenBundle) {
        insertOrderBundle.run(
          orderId,
          chosenBundle.id,
          chosenBundle.name,
          1,
          chosenBundle.originalUnitPaisa,
          chosenBundle.bundleUnitPaisa,
        );
      }

      insertHistory.run(orderId, 'placed', userId, placedAt);
      insertHistory.run(orderId, 'confirmed', userId, placedAt);
      insertHistory.run(orderId, 'delivered', userId, placedAt);

      insertPayment.run(
        orderId,
        `SB-DEMO-${userId}-${orderId}`,
        totalAmt,
        `TXN-DEMO-${userId}-${orderId}`,
        placedAt,
        placedAt,
      );
      insertInvoice.run(orderId, `INV-DEMO-${orderId}`, placedAt);

      const netSpendPaisa = Math.max(0, subtotal - discountAmt);
      const earnedPts = Math.floor(netSpendPaisa / 10000) * 5;
      if (earnedPts > 0) {
        earnedPointsTotal += earnedPts;
        insertLoyaltyTx.run(
          userId,
          orderId,
          earnedPts,
          `Earned ${earnedPts} pts from order #${orderId}`,
          placedAt,
        );
      }
    }

    db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(
      earnedPointsTotal,
      userId,
    );
    console.log(
      `Added ${ordersToCreate} orders to ${cust.fullName} (${cust.email}) (+${earnedPointsTotal} loyalty points).`,
    );
  }

  console.log(`Done! Total new demo orders inserted: ${totalCreatedOrders}`);
});

run();