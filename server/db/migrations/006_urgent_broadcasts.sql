PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS urgent_broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address_id INTEGER REFERENCES addresses(id) ON DELETE SET NULL,
  latitude NUMERIC NOT NULL,
  longitude NUMERIC NOT NULL,
  radius_km NUMERIC NOT NULL DEFAULT 5 CHECK (radius_km > 0),
  medicine_notes TEXT NOT NULL,
  prescription_id INTEGER REFERENCES prescriptions(id) ON DELETE SET NULL,
  urgency_level TEXT NOT NULL DEFAULT 'urgent' CHECK (urgency_level IN ('urgent', 'emergency')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'cancelled')),
  accepted_quote_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_urgent_broadcasts_customer ON urgent_broadcasts(customer_id, created_at);

CREATE TABLE IF NOT EXISTS broadcast_targets (
  broadcast_id INTEGER NOT NULL REFERENCES urgent_broadcasts(id) ON DELETE CASCADE,
  seller_id INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  distance_km NUMERIC NOT NULL,
  PRIMARY KEY (broadcast_id, seller_id)
);
CREATE INDEX IF NOT EXISTS idx_broadcast_targets_seller ON broadcast_targets(seller_id, broadcast_id);

CREATE TABLE IF NOT EXISTS broadcast_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broadcast_id INTEGER NOT NULL REFERENCES urgent_broadcasts(id) ON DELETE CASCADE,
  seller_id INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'quoted' CHECK (status IN ('quoted', 'unavailable', 'accepted', 'declined')),
  quoted_total INTEGER NOT NULL DEFAULT 0 CHECK (quoted_total >= 0),
  delivery_eta_mins INTEGER NOT NULL DEFAULT 45 CHECK (delivery_eta_mins >= 5),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (broadcast_id, seller_id)
);
CREATE INDEX IF NOT EXISTS idx_broadcast_quotes_broadcast ON broadcast_quotes(broadcast_id, status);
