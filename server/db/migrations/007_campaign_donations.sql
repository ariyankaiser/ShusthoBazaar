PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS campaign_donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  donor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bkash', 'nagad', 'card', 'mock')),
  payment_status TEXT NOT NULL DEFAULT 'success' CHECK (payment_status IN ('pending', 'success', 'failed')),
  receipt_no TEXT NOT NULL UNIQUE,
  donor_note TEXT,
  is_anonymous INTEGER NOT NULL DEFAULT 0 CHECK (is_anonymous IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_campaign_donations_campaign ON campaign_donations(campaign_id, created_at);
CREATE INDEX IF NOT EXISTS idx_campaign_donations_donor ON campaign_donations(donor_id, created_at);

CREATE TABLE IF NOT EXISTS campaign_proof_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  creator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  update_text TEXT NOT NULL,
  spent_amount INTEGER NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  file_name TEXT,
  file_type TEXT,
  storage_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_campaign_proofs_campaign ON campaign_proof_updates(campaign_id, created_at);
