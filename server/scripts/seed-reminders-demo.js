import { db } from '../db/index.js';

const customer = db
  .prepare(`SELECT id FROM users WHERE email = ?`)
  .get('customer@shusthobazaar.demo');

if (!customer) {
  console.error('Demo customer customer@shusthobazaar.demo not found. Run node db\\seed.js first.');
  process.exit(1);
}

const product =
  db.prepare(`SELECT id, name FROM products WHERE name LIKE '%Napa Extra%' LIMIT 1`).get() ||
  db.prepare(`SELECT id, name FROM products LIMIT 1`).get();

if (!product) {
  console.error('No products found in database. Run node db\\seed.js first.');
  process.exit(1);
}

const order = db
  .prepare(`SELECT id FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 1`)
  .get(customer.id);

const nowIso = new Date().toISOString();
const pastDueIso = new Date(Date.now() - 60 * 1000).toISOString();

db.prepare(`
  DELETE FROM notification_logs
  WHERE user_id = ? AND reminder_type IN ('refill_due', 'abandoned_cart')
`).run(customer.id);

db.prepare(`
  DELETE FROM refill_reminders
  WHERE user_id = ? AND product_id = ?
`).run(customer.id, product.id);

const reminderResult = db.prepare(`
  INSERT INTO refill_reminders (user_id, order_id, product_id, interval_days, next_refill_at, status, last_notified_at)
  VALUES (?, ?, ?, 30, ?, 'reminded', ?)
`).run(customer.id, order ? order.id : 1, product.id, pastDueIso, nowIso);

const reminderId = Number(reminderResult.lastInsertRowid);

db.prepare(`
  INSERT INTO notification_logs (user_id, channel, reminder_type, reference_id, subject, message, sent_at)
  VALUES (?, 'in_app', 'refill_due', ?, ?, ?, ?)
`).run(
  customer.id,
  reminderId,
  `Time to refill ${product.name}`,
  `Hi Aminul Islam, your scheduled refill for ${product.name} is due now.`,
  nowIso
);

console.log(`Seeded fresh refill_due alert for ${product.name} at ${nowIso}`);