CREATE TABLE IF NOT EXISTS doctors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  bmdc_reg_no TEXT UNIQUE,
  experience_years INTEGER NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
  consultation_fee INTEGER NOT NULL DEFAULT 0 CHECK (consultation_fee >= 0),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('product', 'seller', 'doctor')),
  product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
  seller_id INTEGER REFERENCES sellers(id) ON DELETE CASCADE,
  doctor_id INTEGER REFERENCES doctors(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL CHECK (length(trim(comment)) BETWEEN 3 AND 2000),
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  is_visible INTEGER NOT NULL DEFAULT 1 CHECK (is_visible IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (target_type = 'product' AND product_id IS NOT NULL AND seller_id IS NULL AND doctor_id IS NULL) OR
    (target_type = 'seller' AND seller_id IS NOT NULL AND product_id IS NULL AND doctor_id IS NULL) OR
    (target_type = 'doctor' AND doctor_id IS NOT NULL AND product_id IS NULL AND seller_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_customer_product
  ON reviews(customer_id, product_id) WHERE product_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_customer_seller
  ON reviews(customer_id, seller_id) WHERE seller_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_customer_doctor
  ON reviews(customer_id, doctor_id) WHERE doctor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reviews_product_visible ON reviews(product_id, is_visible, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_seller_visible ON reviews(seller_id, is_visible, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_doctor_visible ON reviews(doctor_id, is_visible, created_at DESC);

CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 5 AND 160),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 10 AND 4000),
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('order', 'product', 'seller', 'doctor', 'payment', 'delivery', 'general')),
  related_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  seller_id INTEGER REFERENCES sellers(id) ON DELETE SET NULL,
  doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'rejected')),
  admin_resolution TEXT,
  assigned_admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_complaints_customer ON complaints(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, created_at DESC);
