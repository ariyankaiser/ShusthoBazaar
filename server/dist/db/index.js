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
const resolvedDbPath = path.resolve(config.dbPath);
fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
export const db = new Database(resolvedDbPath);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
const migrationsDirectory = path.join(serverDirectory, 'db/migrations');
function addColumnIfMissing(table, column, definition) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((entry) => entry.name);
    if (!columns.includes(column))
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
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
    const existing = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1").get();
    if (!existing)
        db.exec(fs.readFileSync(schemaPath, 'utf8'));
    // Incremental, idempotent upgrades for databases created by earlier versions.
    ensureDoctorRoleSupported();
    addColumnIfMissing('orders', 'rejection_reason', 'TEXT');
    addColumnIfMissing('orders', 'digital_prescription_id', 'INTEGER');
    for (const file of fs.readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')).sort()) {
        db.exec(fs.readFileSync(path.join(migrationsDirectory, file), 'utf8'));
    }
    addColumnIfMissing('doctors', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE CASCADE');
    addColumnIfMissing('doctors', 'degree', 'TEXT');
    addColumnIfMissing('doctors', 'bio', 'TEXT');
    addColumnIfMissing('doctors', 'reviewed_by', 'INTEGER REFERENCES users(id)');
}
export function closeDatabase() {
    if (db.open)
        db.close();
}
migrate();
