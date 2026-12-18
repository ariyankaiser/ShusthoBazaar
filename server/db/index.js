import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { config } from '../config/index.js';

const runtimeDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverDirectory = path.basename(runtimeDirectory) === 'dist'
  ? path.dirname(runtimeDirectory)
  : runtimeDirectory;
const schemaPath = path.join(serverDirectory, 'db/schema.sql');
const migrationsDirectory = path.join(serverDirectory, 'db/migrations');
const resolvedDbPath = path.resolve(config.dbPath);
fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });

export const db = new Database(resolvedDbPath);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

function addColumnIfMissing(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((entry) => entry.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

function ensureDoctorRoleSupported() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'roles'").get();
  if (row?.sql && !row.sql.includes("'doctor'")) {
    db.pragma('foreign_keys = OFF');
    const upgrade = db.transaction(() => {
      db.exec(`
        CREATE TABLE roles_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE CHECK (name IN ('customer', 'seller', 'doctor', 'admin'))
        );
        INSERT INTO roles_new (id, name) SELECT id, name FROM roles;
        DROP TABLE roles;
        ALTER TABLE roles_new RENAME TO roles;
      `);
    });
    upgrade();
    db.pragma('foreign_keys = ON');
  }
  const hasRoles = db.prepare('SELECT COUNT(*) AS count FROM roles').get().count > 0;
  if (hasRoles) {
    db.prepare("INSERT OR IGNORE INTO roles (name) VALUES ('doctor')").run();
  }
}

export function migrate() {
  const existing = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1",
  ).get();
  if (!existing) db.exec(fs.readFileSync(schemaPath, 'utf8'));

  // Incremental, idempotent upgrades for databases created by earlier versions.
  ensureDoctorRoleSupported();
  addColumnIfMissing('orders', 'rejection_reason', 'TEXT');

  // Feature 16: Targeted promo & bundle columns
  addColumnIfMissing('coupons', 'seller_id', 'INTEGER REFERENCES sellers(id) ON DELETE CASCADE');
  addColumnIfMissing('coupons', 'title', 'TEXT');
  addColumnIfMissing('coupons', 'description', 'TEXT');
  addColumnIfMissing('coupons', 'first_order_only', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('coupons', 'max_discount_amt', 'INTEGER');
  addColumnIfMissing('coupons', 'usage_limit', 'INTEGER');
  addColumnIfMissing('coupons', 'used_count', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('orders', 'bundle_discount_amt', 'INTEGER NOT NULL DEFAULT 0');

  // Feature 18: Loyalty & referral columns on users, carts, orders
  addColumnIfMissing('users', 'loyalty_points', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('users', 'referral_code', 'TEXT');
  addColumnIfMissing('users', 'referred_by', 'INTEGER REFERENCES users(id)');
  addColumnIfMissing('carts', 'points_to_redeem', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('orders', 'points_redeemed', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('orders', 'points_discount_amt', 'INTEGER NOT NULL DEFAULT 0');

  for (const file of fs.readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(path.join(migrationsDirectory, file), 'utf8'));
  }

  addColumnIfMissing('product_bundles', 'bundle_price', 'INTEGER');

  // Locked cart & order bundle tables (supports multiple bundle quantities without item edits)
  db.exec(`
    CREATE TABLE IF NOT EXISTS cart_bundles (
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      bundle_id INTEGER NOT NULL REFERENCES product_bundles(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
      PRIMARY KEY (cart_id, bundle_id)
    );

    CREATE TABLE IF NOT EXISTS order_bundles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      bundle_id INTEGER REFERENCES product_bundles(id) ON DELETE SET NULL,
      bundle_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      original_unit_price INTEGER NOT NULL CHECK (original_unit_price >= 0),
      bundle_unit_price INTEGER NOT NULL CHECK (bundle_unit_price >= 0)
    );
  `);
  addColumnIfMissing('orders', 'digital_prescription_id', 'INTEGER');
  addColumnIfMissing('doctors', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE CASCADE');
  addColumnIfMissing('doctors', 'degree', 'TEXT');
  addColumnIfMissing('doctors', 'bio', 'TEXT');
  addColumnIfMissing('doctors', 'reviewed_by', 'INTEGER REFERENCES users(id)');
  addColumnIfMissing('doctors', 'experience_years', 'INTEGER NOT NULL DEFAULT 0');
}

export function closeDatabase() {
  if (db.open) db.close();
}

migrate();
