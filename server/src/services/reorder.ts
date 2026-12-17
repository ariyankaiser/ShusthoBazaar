import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { publicProductId } from '../utils/ids.js';
import { assertOrderAccess } from './orders.js';
import { getCart, getOrCreateCartId } from './cart.js';

export type ReorderSkipReason = 'unavailable' | 'out_of_stock' | 'cart_limit_reached';

type OrderLine = {
  product_id: number;
  quantity: number;
  name: string;
  stock_qty: number;
  is_active: number;
};

/**
 * One-click reorder: copies the items of a previous order into the customer's
 * active cart. Existing cart contents are kept and quantities are merged.
 * Items that are inactive or out of stock are skipped, and quantities are
 * reduced to what the pharmacy can still supply. Prices are always the
 * current catalogue prices, never the historical order prices.
 */
export function reorderOrder(orderId: number, auth: { id: number; role: string }) {
  const order = assertOrderAccess(orderId, auth as never);
  if (auth.role !== 'customer' || order.customer_id !== auth.id) {
    throw new AppError(404, 'Order not found.');
  }

  const lines = db.prepare(`
    SELECT oi.product_id, SUM(oi.quantity) AS quantity, p.name, p.stock_qty, p.is_active
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
    GROUP BY oi.product_id
    ORDER BY MIN(oi.id)
  `).all(orderId) as OrderLine[];
  if (lines.length === 0) throw new AppError(422, 'This order has no items to reorder.');

  const added: { productId: string; name: string; quantity: number; requested: number }[] = [];
  const skipped: { productId: string; name: string; requested: number; reason: ReorderSkipReason }[] = [];

  const run = db.transaction(() => {
    const cartId = getOrCreateCartId(auth.id);
    const inCart = db.prepare('SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?');
    const upsert = db.prepare(`
      INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = excluded.quantity
    `);

    for (const line of lines) {
      const productId = publicProductId(line.product_id);
      const base = { productId, name: line.name, requested: line.quantity };
      if (!line.is_active) {
        skipped.push({ ...base, reason: 'unavailable' });
        continue;
      }
      if (line.stock_qty < 1) {
        skipped.push({ ...base, reason: 'out_of_stock' });
        continue;
      }
      const existing = (inCart.get(cartId, line.product_id) as { quantity: number } | undefined)?.quantity || 0;
      const room = line.stock_qty - existing;
      if (room < 1) {
        skipped.push({ ...base, reason: 'cart_limit_reached' });
        continue;
      }
      const toAdd = Math.min(line.quantity, room);
      upsert.run(cartId, line.product_id, existing + toAdd);
      added.push({ ...base, quantity: toAdd });
    }
    if (added.length > 0) {
      db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cartId);
    }
  });
  run();

  return {
    cart: getCart(auth.id),
    added,
    skipped,
    partial: added.some((item) => item.quantity < item.requested),
  };
}
