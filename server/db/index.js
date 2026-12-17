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

export function migrate() {
  const existing = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1",
  ).get();
  if (!existing) db.exec(fs.readFileSync(schemaPath, 'utf8'));
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  if (fs.existsSync(migrationsDirectory)) {
    const applied = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((row) => row.name));
    for (const filename of fs.readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')).sort()) {
      if (applied.has(filename)) continue;
      const sql = fs.readFileSync(path.join(migrationsDirectory, filename), 'utf8');
      const applyMigration = db.transaction(() => {
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(filename);
      });
      applyMigration();
    }
  }
}

export function closeDatabase() {
  if (db.open) db.close();
}

migrate();
