import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { getCart, getOrCreateCartId } from './cart.js';

function getSellerIdForUser(userId: number): number {
  const seller = db.prepare('SELECT id, status FROM sellers WHERE user_id = ?').get(userId) as
    | { id: number; status: string }
    | undefined;
  if (!seller) throw new AppError(403, 'Seller profile not found.');
  return seller.id;
}

export function evaluateTargetedCoupon(
  userId: number,
  coupon: any,
  items: Array<{ seller_id: number; price: number; quantity: number }>,
) {
  const now = new Date().toISOString();
  if (!coupon || !coupon.is_active || coupon.valid_from > now || coupon.valid_to < now) {
    throw new AppError(409, 'Coupon is invalid or expired.');
  }
  if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) {
    throw new AppError(409, 'This promo code has reached its maximum usage limit.');
  }
  if (coupon.first_order_only) {
    const priorOrder = db.prepare(
      "SELECT id FROM orders WHERE customer_id = ? AND status NOT IN ('cancelled', 'rejected') LIMIT 1",
    ).get(userId);
    if (priorOrder) {
      throw new AppError(422, 'This promo code is valid on your first order only.');
    }
  }

  const eligibleItems = coupon.seller_id
    ? items.filter((item) => item.seller_id === coupon.seller_id)
    : items;

  const eligibleSubtotal = eligibleItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (coupon.seller_id && eligibleSubtotal === 0) {
    throw new AppError(422, 'This promo code applies only to items from the issuing pharmacy.');
  }
  if (eligibleSubtotal < coupon.min_order_amt) {
    throw new AppError(422, `Minimum eligible spend of BDT ${(coupon.min_order_amt / 100).toFixed(2)} is required.`);
  }

  let discount = coupon.discount_type === 'percent'
    ? Math.round((eligibleSubtotal * coupon.discount_value) / 100)
    : coupon.discount_value;

  if (coupon.max_discount_amt != null && discount > coupon.max_discount_amt) {
    discount = coupon.max_discount_amt;
  }
  return Math.min(eligibleSubtotal, discount);
}

export function listPromos(user: { id: number; role: string }) {
  if (user.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    return db.prepare(`
      SELECT c.*, s.pharmacy_name AS seller_name
      FROM coupons c
      LEFT JOIN sellers s ON s.id = c.seller_id
      WHERE c.seller_id = ?
      ORDER BY c.id DESC
    `).all(sellerId);
  }
  if (user.role === 'admin') {
    return db.prepare(`
      SELECT c.*, s.pharmacy_name AS seller_name
      FROM coupons c
      LEFT JOIN sellers s ON s.id = c.seller_id
      ORDER BY c.id DESC
    `).all();
  }
  const now = new Date().toISOString();
  return db.prepare(`
    SELECT c.id, c.code, c.title, c.description, c.discount_type, c.discount_value,
           c.min_order_amt, c.max_discount_amt, c.first_order_only, c.valid_from, c.valid_to,
           c.seller_id, s.pharmacy_name AS seller_name
    FROM coupons c
    LEFT JOIN sellers s ON s.id = c.seller_id
    WHERE c.is_active = 1 AND c.valid_from <= ? AND c.valid_to >= ?
      AND (c.usage_limit IS NULL OR c.used_count < c.usage_limit)
    ORDER BY c.id DESC
  `).all(now, now);
}

function parsePromoFields(body: any) {
  const code = String(body.code || '').trim().toUpperCase();
  if (!code || code.length < 3) throw new AppError(400, 'Promo code must be at least 3 characters.');
  if (!['percent', 'fixed'].includes(body.discountType)) {
    throw new AppError(400, 'discountType must be percent or fixed.');
  }
  const rawValue = Number(body.discountValue);
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    throw new AppError(400, 'Discount value must be greater than 0.');
  }
  if (body.discountType === 'percent' && rawValue > 90) {
    throw new AppError(400, 'Percentage discount cannot exceed 90%.');
  }

  const discountValue = body.discountType === 'percent' ? Math.round(rawValue) : Math.round(rawValue * 100);
  const minOrderAmt = Math.max(0, Math.round(Number(body.minOrderAmt || 0) * 100));
  const maxDiscountAmt = body.maxDiscountAmt != null && body.maxDiscountAmt !== ''
    ? Math.round(Number(body.maxDiscountAmt) * 100)
    : null;
  const usageLimit = body.usageLimit != null && body.usageLimit !== ''
    ? Math.max(1, Math.round(Number(body.usageLimit)))
    : null;
  const firstOrderOnly = body.firstOrderOnly ? 1 : 0;

  return {
    code,
    title: body.title ? String(body.title).trim() : code,
    description: body.description ? String(body.description).trim() : null,
    discountType: body.discountType,
    discountValue,
    minOrderAmt,
    maxDiscountAmt,
    usageLimit,
    firstOrderOnly,
  };
}

export function createPromo(user: { id: number; role: string }, body: any) {
  const parsed = parsePromoFields(body);
  const validFrom = body.validFrom ? new Date(body.validFrom).toISOString() : new Date().toISOString();
  const validTo = body.validTo
    ? new Date(body.validTo).toISOString()
    : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  if (validTo <= validFrom) throw new AppError(400, 'validTo must be after validFrom.');
  const sellerId = user.role === 'seller' ? getSellerIdForUser(user.id) : null;

  try {
    const result = db.prepare(`
      INSERT INTO coupons (
        code, title, description, seller_id, discount_type, discount_value,
        min_order_amt, max_discount_amt, first_order_only, usage_limit,
        valid_from, valid_to, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      parsed.code,
      parsed.title,
      parsed.description,
      sellerId,
      parsed.discountType,
      parsed.discountValue,
      parsed.minOrderAmt,
      parsed.maxDiscountAmt,
      parsed.firstOrderOnly,
      parsed.usageLimit,
      validFrom,
      validTo,
    );
    return db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(result.lastInsertRowid));
  } catch (err: any) {
    if (String(err?.message).includes('UNIQUE')) {
      throw new AppError(409, `Promo code "${parsed.code}" already exists.`);
    }
    throw err;
  }
}

export function updatePromo(user: { id: number; role: string }, promoId: number, body: any) {
  const promo = db.prepare('SELECT * FROM coupons WHERE id = ?').get(promoId) as any;
  if (!promo) throw new AppError(404, 'Promo code not found.');
  if (user.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    if (promo.seller_id !== sellerId) throw new AppError(403, 'You can only edit your own promos.');
  }

  const parsed = parsePromoFields({
    code: body.code ?? promo.code,
    title: body.title ?? promo.title,
    description: body.description !== undefined ? body.description : promo.description,
    discountType: body.discountType ?? promo.discount_type,
    discountValue: body.discountValue ?? (promo.discount_type === 'percent' ? promo.discount_value : promo.discount_value / 100),
    minOrderAmt: body.minOrderAmt !== undefined ? body.minOrderAmt : promo.min_order_amt / 100,
    maxDiscountAmt: body.maxDiscountAmt !== undefined
      ? body.maxDiscountAmt
      : (promo.max_discount_amt != null ? promo.max_discount_amt / 100 : null),
    usageLimit: body.usageLimit !== undefined ? body.usageLimit : promo.usage_limit,
    firstOrderOnly: body.firstOrderOnly !== undefined ? body.firstOrderOnly : Boolean(promo.first_order_only),
  });

  try {
    db.prepare(`
      UPDATE coupons
      SET code = ?, title = ?, description = ?, discount_type = ?, discount_value = ?,
          min_order_amt = ?, max_discount_amt = ?, first_order_only = ?, usage_limit = ?
      WHERE id = ?
    `).run(
      parsed.code,
      parsed.title,
      parsed.description,
      parsed.discountType,
      parsed.discountValue,
      parsed.minOrderAmt,
      parsed.maxDiscountAmt,
      parsed.firstOrderOnly,
      parsed.usageLimit,
      promoId,
    );
    return db.prepare('SELECT * FROM coupons WHERE id = ?').get(promoId);
  } catch (err: any) {
    if (String(err?.message).includes('UNIQUE')) {
      throw new AppError(409, `Promo code "${parsed.code}" already exists.`);
    }
    throw err;
  }
}

export function deletePromo(user: { id: number; role: string }, promoId: number) {
  const promo = db.prepare('SELECT id, seller_id FROM coupons WHERE id = ?').get(promoId) as
    | { id: number; seller_id: number | null }
    | undefined;
  if (!promo) throw new AppError(404, 'Promo code not found.');
  if (user.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    if (promo.seller_id !== sellerId) throw new AppError(403, 'You can only delete your own promos.');
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE carts SET coupon_id = NULL WHERE coupon_id = ?').run(promoId);
    const hasOrders = db.prepare('SELECT 1 FROM orders WHERE coupon_id = ? LIMIT 1').get(promoId);
    if (hasOrders) {
      // Preserve order history reference while hiding & deactivating the coupon
      db.prepare('UPDATE orders SET coupon_id = NULL WHERE coupon_id = ?').run(promoId);
    }
    db.prepare('DELETE FROM coupons WHERE id = ?').run(promoId);
  });
  tx();
  return { deleted: true };
}

export function togglePromoStatus(user: { id: number; role: string }, promoId: number, isActive: boolean) {
  const promo = db.prepare('SELECT id, seller_id FROM coupons WHERE id = ?').get(promoId) as
    | { id: number; seller_id: number | null }
    | undefined;
  if (!promo) throw new AppError(404, 'Promo code not found.');
  if (user.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    if (promo.seller_id !== sellerId) throw new AppError(403, 'You can only manage your own promos.');
  }
  db.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, promoId);
  return db.prepare('SELECT * FROM coupons WHERE id = ?').get(promoId);
}

// --- Direct-Priced Healthcare Product Bundles ---
export function mapBundle(bundle: any) {
  const items = db.prepare(`
    SELECT bi.product_id, bi.quantity, p.name, p.generic_name, p.price, p.stock_qty,
           p.requires_prescription, p.is_active,
           (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image
    FROM bundle_items bi
    JOIN products p ON p.id = bi.product_id
    WHERE bi.bundle_id = ?
    ORDER BY p.id
  `).all(bundle.id) as Array<any>;

  const originalTotalPaisa = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const customPricePaisa = bundle.bundle_price != null
    ? bundle.bundle_price
    : Math.max(
        0,
        originalTotalPaisa -
          (bundle.discount_type === 'percent'
            ? Math.round((originalTotalPaisa * bundle.discount_value) / 100)
            : Math.min(originalTotalPaisa, bundle.discount_value)),
      );
  const savingsPaisa = Math.max(0, originalTotalPaisa - customPricePaisa);

  return {
    ...bundle,
    items: items.map((item) => ({
      ...item,
      price: item.price / 100,
      image: item.image || '/images/napa-extra-paracetamol-box-and-tablet-strip.webp',
    })),
    originalTotal: originalTotalPaisa / 100,
    bundlePrice: customPricePaisa / 100,
    savings: savingsPaisa / 100,
  };
}

export function listBundles(onlyActive = true, user?: { id: number; role: string }) {
  const now = new Date().toISOString();
  let bundles: any[];
  if (!onlyActive && user?.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    bundles = db.prepare(`
      SELECT b.*, s.pharmacy_name AS seller_name
      FROM product_bundles b
      LEFT JOIN sellers s ON s.id = b.seller_id
      WHERE b.seller_id = ?
      ORDER BY b.id DESC
    `).all(sellerId);
  } else if (!onlyActive) {
    bundles = db.prepare(`
      SELECT b.*, s.pharmacy_name AS seller_name
      FROM product_bundles b
      LEFT JOIN sellers s ON s.id = b.seller_id
      ORDER BY b.id DESC
    `).all();
  } else {
    bundles = db.prepare(`
      SELECT b.*, s.pharmacy_name AS seller_name
      FROM product_bundles b
      LEFT JOIN sellers s ON s.id = b.seller_id
      WHERE b.is_active = 1 AND b.valid_from <= ? AND b.valid_to >= ?
      ORDER BY b.id DESC
    `).all(now, now);
  }

  return bundles.map(mapBundle);
}

function validateBundleItemsAndPrice(sellerId: number | null, rawItems: any[], rawBundlePrice: any) {
  if (!Array.isArray(rawItems) || rawItems.length < 2) {
    throw new AppError(400, 'A bundle must contain at least 2 medicines.');
  }

  let originalTotalPaisa = 0;
  const validatedItems: Array<{ productId: number; quantity: number; sellerId: number }> = [];
  const seen = new Set<number>();

  for (const entry of rawItems) {
    const productId = Number(entry.productId);
    if (seen.has(productId)) {
      throw new AppError(400, 'Duplicate medicine in bundle; adjust its quantity instead.');
    }
    seen.add(productId);
    const qty = Math.max(1, Math.round(Number(entry.quantity || 1)));
    const product = db.prepare('SELECT id, seller_id, price, is_active FROM products WHERE id = ?').get(productId) as
      | { id: number; seller_id: number; price: number; is_active: number }
      | undefined;
    if (!product || !product.is_active) throw new AppError(404, `Product ${productId} is unavailable.`);
    if (sellerId && product.seller_id !== sellerId) {
      throw new AppError(403, 'Sellers can only bundle their own medicines.');
    }
    originalTotalPaisa += product.price * qty;
    validatedItems.push({ productId, quantity: qty, sellerId: product.seller_id });
  }

  const distinctSellers = new Set(validatedItems.map((item) => item.sellerId));
  if (distinctSellers.size > 1) {
    throw new AppError(400, 'All items in a bundle must belong to the same pharmacy.');
  }

  const parsedPrice = Number(rawBundlePrice);
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    throw new AppError(400, 'Bundle price must be greater than 0.');
  }
  const bundlePricePaisa = Math.round(parsedPrice * 100);
  if (bundlePricePaisa > originalTotalPaisa) {
    throw new AppError(
      400,
      `Bundle price (BDT ${(bundlePricePaisa / 100).toFixed(2)}) cannot exceed the items subtotal (BDT ${(originalTotalPaisa / 100).toFixed(2)}).`,
    );
  }

  const resolvedSellerId = sellerId ?? validatedItems[0].sellerId;
  const savingsPaisa = Math.max(0, originalTotalPaisa - bundlePricePaisa);
  return { validatedItems, bundlePricePaisa, savingsPaisa, resolvedSellerId };
}

export function createBundle(user: { id: number; role: string }, body: any) {
  const name = String(body.name || '').trim();
  if (!name) throw new AppError(400, 'Bundle name is required.');

  const sellerId = user.role === 'seller' ? getSellerIdForUser(user.id) : null;
  const { validatedItems, bundlePricePaisa, savingsPaisa, resolvedSellerId } = validateBundleItemsAndPrice(
    sellerId,
    body.items,
    body.bundlePrice,
  );

  const validFrom = body.validFrom ? new Date(body.validFrom).toISOString() : new Date().toISOString();
  const validTo = body.validTo
    ? new Date(body.validTo).toISOString()
    : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  const tx = db.transaction(() => {
    const res = db.prepare(`
      INSERT INTO product_bundles (
        seller_id, name, description, discount_type, discount_value, bundle_price, valid_from, valid_to, is_active
      ) VALUES (?, ?, ?, 'fixed', ?, ?, ?, ?, 1)
    `).run(
      resolvedSellerId,
      name,
      body.description ? String(body.description).trim() : null,
      savingsPaisa,
      bundlePricePaisa,
      validFrom,
      validTo,
    );
    const bundleId = Number(res.lastInsertRowid);

    const insertItem = db.prepare('INSERT INTO bundle_items (bundle_id, product_id, quantity) VALUES (?, ?, ?)');
    for (const item of validatedItems) {
      insertItem.run(bundleId, item.productId, item.quantity);
    }
    return bundleId;
  });

  const bundleId = tx();
  return listBundles(false).find((b: any) => b.id === bundleId);
}

export function updateBundle(user: { id: number; role: string }, bundleId: number, body: any) {
  const existing = db.prepare('SELECT * FROM product_bundles WHERE id = ?').get(bundleId) as any;
  if (!existing) throw new AppError(404, 'Bundle not found.');

  const sellerId = user.role === 'seller' ? getSellerIdForUser(user.id) : null;
  if (sellerId && existing.seller_id !== sellerId) {
    throw new AppError(403, 'You can only edit your own bundles.');
  }

  const name = body.name !== undefined ? String(body.name).trim() : existing.name;
  if (!name) throw new AppError(400, 'Bundle name is required.');

  const rawItems = body.items ?? db.prepare('SELECT product_id AS productId, quantity FROM bundle_items WHERE bundle_id = ?').all(bundleId);
  const rawPrice = body.bundlePrice !== undefined ? body.bundlePrice : (existing.bundle_price / 100);
  const { validatedItems, bundlePricePaisa, savingsPaisa } = validateBundleItemsAndPrice(
    sellerId ?? existing.seller_id,
    rawItems,
    rawPrice,
  );

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE product_bundles
      SET name = ?, description = ?, discount_type = 'fixed', discount_value = ?, bundle_price = ?,
          is_active = ?
      WHERE id = ?
    `).run(
      name,
      body.description !== undefined ? (body.description ? String(body.description).trim() : null) : existing.description,
      savingsPaisa,
      bundlePricePaisa,
      body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active,
      bundleId,
    );

    if (body.items) {
      db.prepare('DELETE FROM bundle_items WHERE bundle_id = ?').run(bundleId);
      const insertItem = db.prepare('INSERT INTO bundle_items (bundle_id, product_id, quantity) VALUES (?, ?, ?)');
      for (const item of validatedItems) {
        insertItem.run(bundleId, item.productId, item.quantity);
      }
    }
  });

  tx();
  return listBundles(false).find((b: any) => b.id === bundleId);
}

export function deleteBundle(user: { id: number; role: string }, bundleId: number) {
  const existing = db.prepare('SELECT id, seller_id FROM product_bundles WHERE id = ?').get(bundleId) as
    | { id: number; seller_id: number | null }
    | undefined;
  if (!existing) throw new AppError(404, 'Bundle not found.');
  if (user.role === 'seller') {
    const sellerId = getSellerIdForUser(user.id);
    if (existing.seller_id !== sellerId) throw new AppError(403, 'You can only delete your own bundles.');
  }

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM cart_bundles WHERE bundle_id = ?').run(bundleId);
    db.prepare('DELETE FROM product_bundles WHERE id = ?').run(bundleId);
  });
  tx();
  return { deleted: true };
}

// ============================================================================
// FEATURE 17: Abandoned-Cart & Refill Reminders
// ============================================================================
export function getCustomerReminders(userId: number) {
  // Auto-complete any due/reminded refill if the user has ordered that medicine since it became due
  const dueOrReminded = db.prepare(`
    SELECT id, product_id, interval_days, next_refill_at, last_notified_at
    FROM refill_reminders
    WHERE user_id = ? AND status IN ('active', 'reminded')
  `).all(userId) as Array<any>;

  for (const r of dueOrReminded) {
    if (!r.last_notified_at) continue;
    const recentOrder = db.prepare(`
      SELECT o.id FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      WHERE o.customer_id = ?
        AND oi.product_id = ?
        AND unixepoch(o.placed_at) > unixepoch(?)
      LIMIT 1
    `).get(userId, r.product_id, r.last_notified_at);

    if (recentOrder) {
      const nextDate = new Date(Date.now() + r.interval_days * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(`
        UPDATE refill_reminders
        SET status = 'active', next_refill_at = ?, last_notified_at = NULL
        WHERE id = ?
      `).run(nextDate, r.id);

      db.prepare(`
        DELETE FROM notification_logs
        WHERE user_id = ? AND reminder_type = 'refill_due' AND reference_id = ?
      `).run(userId, r.id);
    }
  }

  const refills = db.prepare(`
    SELECT rr.id, rr.order_id, rr.product_id, rr.interval_days, rr.next_refill_at,
           rr.status, rr.last_notified_at, p.name AS product_name, p.price,
           s.pharmacy_name AS seller_name
    FROM refill_reminders rr
    JOIN products p ON p.id = rr.product_id
    JOIN sellers s ON s.id = p.seller_id
    WHERE rr.user_id = ? AND rr.status IN ('active', 'reminded')
    ORDER BY rr.next_refill_at ASC
  `).all(userId);

  const notifications = db.prepare(`
    SELECT id, channel, reminder_type, reference_id, subject, message, sent_at
    FROM notification_logs
    WHERE user_id = ?
    ORDER BY sent_at DESC
    LIMIT 20
  `).all(userId);

  return { refills, notifications };
}

export function scheduleRefillReminder(userId: number, orderId: number, productId: number, intervalDays = 30) {
  const days = Math.max(1, Math.min(365, Math.round(Number(intervalDays || 30))));
  const orderItem = db.prepare(`
    SELECT o.id FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    WHERE o.id = ? AND o.customer_id = ? AND oi.product_id = ?
  `).get(orderId, userId, productId);
  if (!orderItem) throw new AppError(404, 'Matching ordered medicine not found.');

  const nextRefillAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const existing = db.prepare(
    "SELECT id FROM refill_reminders WHERE user_id = ? AND product_id = ? AND status IN ('active', 'reminded')",
  ).get(userId, productId) as { id: number } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE refill_reminders
      SET order_id = ?, interval_days = ?, next_refill_at = ?, status = 'active'
      WHERE id = ?
    `).run(orderId, days, nextRefillAt, existing.id);
    return db.prepare('SELECT * FROM refill_reminders WHERE id = ?').get(existing.id);
  }

  const res = db.prepare(`
    INSERT INTO refill_reminders (user_id, order_id, product_id, interval_days, next_refill_at, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `).run(userId, orderId, productId, days, nextRefillAt);
  return db.prepare('SELECT * FROM refill_reminders WHERE id = ?').get(Number(res.lastInsertRowid));
}

export function updateRefillReminderStatus(userId: number, reminderId: number, action: 'snooze' | 'dismiss' | 'complete', snoozeDays = 7) {
  const reminder = db.prepare('SELECT * FROM refill_reminders WHERE id = ? AND user_id = ?').get(reminderId, userId) as any;
  if (!reminder) throw new AppError(404, 'Refill reminder not found.');

  if (action === 'snooze') {
    const currentNext = new Date(reminder.next_refill_at).getTime();
    const baseTime = Number.isFinite(currentNext) && currentNext > Date.now() ? currentNext : Date.now();
    const nextDate = new Date(baseTime + Math.max(1, snoozeDays) * 24 * 60 * 60 * 1000).toISOString();
    db.prepare("UPDATE refill_reminders SET next_refill_at = ?, status = 'active', last_notified_at = NULL WHERE id = ?").run(nextDate, reminderId);
    db.prepare("DELETE FROM notification_logs WHERE user_id = ? AND reminder_type = 'refill_due' AND reference_id = ?").run(userId, reminderId);
  } else if (action === 'complete') {
    const nextDate = new Date(Date.now() + reminder.interval_days * 24 * 60 * 60 * 1000).toISOString();
    db.prepare("UPDATE refill_reminders SET next_refill_at = ?, status = 'active', last_notified_at = NULL WHERE id = ?").run(nextDate, reminderId);
    db.prepare("DELETE FROM notification_logs WHERE user_id = ? AND reminder_type = 'refill_due' AND reference_id = ?").run(userId, reminderId);
  } else {
    db.prepare("UPDATE refill_reminders SET status = 'dismissed' WHERE id = ?").run(reminderId);
    db.prepare("DELETE FROM notification_logs WHERE user_id = ? AND reminder_type = 'refill_due' AND reference_id = ?").run(userId, reminderId);
  }
  return db.prepare('SELECT * FROM refill_reminders WHERE id = ?').get(reminderId);
}

export function runReminderBatch(abandonedHours = 2) {
  const nowIso = new Date().toISOString();
  const cutoffIso = new Date(Date.now() - Math.max(0, abandonedHours) * 60 * 60 * 1000).toISOString();

  const insertLog = db.prepare(`
    INSERT INTO notification_logs (user_id, channel, reminder_type, reference_id, subject, message)
    VALUES (?, 'in_app', ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    const abandonedCarts = db.prepare(`
      SELECT c.id AS cart_id, c.user_id, u.full_name, u.email,
             (
               (SELECT COUNT(*) FROM cart_items ci WHERE ci.cart_id = c.id) +
               (SELECT COUNT(*) FROM cart_bundles cb WHERE cb.cart_id = c.id)
             ) AS item_count
      FROM carts c
      JOIN users u ON u.id = c.user_id
      WHERE c.status = 'active'
        AND c.updated_at <= ?
        AND (
          EXISTS (SELECT 1 FROM cart_items ci WHERE ci.cart_id = c.id)
          OR EXISTS (SELECT 1 FROM cart_bundles cb WHERE cb.cart_id = c.id)
        )
        AND NOT EXISTS (
          SELECT 1 FROM notification_logs nl
          WHERE nl.reminder_type = 'abandoned_cart'
            AND nl.reference_id = c.id
            AND nl.sent_at >= datetime('now', '-24 hours')
        )
    `).all(cutoffIso) as Array<any>;

    for (const cart of abandonedCarts) {
      insertLog.run(
        cart.user_id,
        'abandoned_cart',
        cart.cart_id,
        'You left medicines in your ShusthoBazaar cart',
        `Hi ${cart.full_name}, you still have ${cart.item_count} item(s)/bundle(s) waiting in your cart. Complete checkout before stock runs out.`,
      );
    }

    const dueRefills = db.prepare(`
      SELECT rr.id, rr.user_id, rr.product_id, u.full_name, p.name AS product_name
      FROM refill_reminders rr
      JOIN users u ON u.id = rr.user_id
      JOIN products p ON p.id = rr.product_id
      WHERE rr.status = 'active' AND rr.next_refill_at <= ?
    `).all(nowIso) as Array<any>;

    const markReminded = db.prepare(
      "UPDATE refill_reminders SET status = 'reminded', last_notified_at = ? WHERE id = ?",
    );

    for (const refill of dueRefills) {
      insertLog.run(
        refill.user_id,
        'refill_due',
        refill.id,
        `Time to refill ${refill.product_name}`,
        `Hi ${refill.full_name}, your scheduled refill for ${refill.product_name} is due now.`,
      );
      markReminded.run(nowIso, refill.id);
    }

    return {
      abandonedCartRemindersSent: abandonedCarts.length,
      refillRemindersSent: dueRefills.length,
    };
  });

  return tx();
}

// ============================================================================
// FEATURE 18: Loyalty Points & Referral Program
// ============================================================================
const POINTS_PER_100_BDT = 5;
const BDT_PER_POINT = 1;
const REFERRAL_BONUS_POINTS = 50;

export function ensureUserReferralCode(userId: number): string {
  const user = db.prepare('SELECT id, full_name, referral_code FROM users WHERE id = ?').get(userId) as
    | { id: number; full_name: string; referral_code: string | null }
    | undefined;
  if (!user) throw new AppError(404, 'User not found.');
  if (user.referral_code) return user.referral_code;

  const prefix = user.full_name.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4) || 'USER';
  const code = `${prefix}${user.id}${Math.floor(100 + Math.random() * 900)}`;
  db.prepare('UPDATE users SET referral_code = ? WHERE id = ?').run(code, userId);
  return code;
}

export function getLoyaltySummary(userId: number) {
  const referralCode = ensureUserReferralCode(userId);
  const user = db.prepare('SELECT loyalty_points, referred_by FROM users WHERE id = ?').get(userId) as {
    loyalty_points: number;
    referred_by: number | null;
  };
  const transactions = db.prepare(`
    SELECT id, order_id, tx_type, points_delta, description, created_at
    FROM loyalty_transactions
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 30
  `).all(userId);
  const referralCount = (db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE referred_by = ?').get(userId) as { cnt: number }).cnt;

  return {
    pointsBalance: user.loyalty_points,
    redeemableBdt: user.loyalty_points * BDT_PER_POINT,
    referralCode,
    hasAppliedReferral: Boolean(user.referred_by),
    referralCount,
    transactions,
  };
}

export function claimReferralCode(userId: number, rawCode: string) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) throw new AppError(400, 'Referral code is required.');

  const tx = db.transaction(() => {
    const user = db.prepare('SELECT id, referred_by FROM users WHERE id = ?').get(userId) as
      | { id: number; referred_by: number | null }
      | undefined;
    if (!user) throw new AppError(404, 'User not found.');
    if (user.referred_by) throw new AppError(409, 'You have already claimed a referral code.');

    const priorOrder = db.prepare('SELECT id FROM orders WHERE customer_id = ? LIMIT 1').get(userId);
    if (priorOrder) throw new AppError(422, 'Referral codes can only be claimed before your first order.');

    const referrer = db.prepare('SELECT id, full_name FROM users WHERE upper(referral_code) = ?').get(code) as
      | { id: number; full_name: string }
      | undefined;
    if (!referrer) throw new AppError(404, 'Referral code not found.');
    if (referrer.id === userId) throw new AppError(422, 'You cannot use your own referral code.');

    db.prepare('UPDATE users SET referred_by = ?, loyalty_points = loyalty_points + ? WHERE id = ?')
      .run(referrer.id, REFERRAL_BONUS_POINTS, userId);
    db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?')
      .run(REFERRAL_BONUS_POINTS, referrer.id);

    const insertTx = db.prepare(`
      INSERT INTO loyalty_transactions (user_id, tx_type, points_delta, description)
      VALUES (?, 'earn_referral', ?, ?)
    `);
    insertTx.run(userId, REFERRAL_BONUS_POINTS, `Welcome bonus from referral code ${code}`);
    insertTx.run(referrer.id, REFERRAL_BONUS_POINTS, `Referral reward for inviting a new customer`);
  });

  tx();
  return getLoyaltySummary(userId);
}

export function setCartPointsToRedeem(userId: number, points: number) {
  const requested = Math.max(0, Math.floor(Number(points || 0)));
  const user = db.prepare('SELECT loyalty_points FROM users WHERE id = ?').get(userId) as { loyalty_points: number };
  if (requested > user.loyalty_points) {
    throw new AppError(422, `You only have ${user.loyalty_points} loyalty points available.`);
  }
  const cartId = getOrCreateCartId(userId);
  db.prepare('UPDATE carts SET points_to_redeem = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(requested, cartId);

  const updatedCart = getCart(userId);
  return {
    ...updatedCart,
    pointsToRedeem: updatedCart.pointsRedeemed,
    discountBdt: updatedCart.pointsDiscount,
  };
}

export function awardOrderLoyaltyPoints(userId: number, orderId: number, netPaidPaisa: number) {
  const earned = Math.floor(netPaidPaisa / 10000) * POINTS_PER_100_BDT;
  if (earned <= 0) return 0;
  db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(earned, userId);
  db.prepare(`
    INSERT INTO loyalty_transactions (user_id, order_id, tx_type, points_delta, description)
    VALUES (?, ?, 'earn_order', ?, ?)
  `).run(userId, orderId, earned, `Earned ${earned} pts from order #${orderId}`);
  return earned;
}