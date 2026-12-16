PRAGMA foreign_keys = ON;

-- ============ FEATURE 10: DISTANCE-BASED DELIVERY FEE & STATUS ============
CREATE TABLE IF NOT EXISTS delivery_fee_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  min_km REAL NOT NULL,
  max_km REAL NOT NULL,
  fee INTEGER NOT NULL CHECK (fee >= 0),
  label TEXT NOT NULL,
  CHECK (max_km > min_km)
);

INSERT OR IGNORE INTO delivery_fee_rules (id, min_km, max_km, fee, label) VALUES
  (1, 0, 3, 4000, 'Hyper-local (0-3 km)'),
  (2, 3, 12, 6000, 'Standard intra-city (3-12 km)'),
  (3, 12, 25, 9000, 'Extended city (12-25 km)'),
  (4, 25, 9999, 13000, 'Outer metro (25+ km)');

CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  distance_km REAL NOT NULL,
  fee_rule_id INTEGER REFERENCES delivery_fee_rules(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dispatched', 'out_for_delivery', 'delivered')),
  dispatched_at TEXT,
  delivered_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============ FEATURE 11: DOCTOR AVAILABILITY (INCLUDING AFTER-HOURS) ============
CREATE TABLE IF NOT EXISTS doctor_availability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  period TEXT NOT NULL CHECK (period IN ('morning', 'afternoon', 'after_hours')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  CHECK (end_time > start_time),
  UNIQUE (doctor_id, weekday, start_time)
);

-- ============ FEATURE 12: APPOINTMENTS & CONSULTATION ============
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  slot_date TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('morning', 'afternoon', 'after_hours')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'in_progress', 'completed', 'cancelled')),
  fee INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0),
  chief_complaint TEXT,
  meeting_link TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (doctor_id, slot_date, start_time)
);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id, slot_date);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id, slot_date);

CREATE TABLE IF NOT EXISTS consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  medical_notes TEXT,
  started_at TEXT,
  ended_at TEXT
);

CREATE TABLE IF NOT EXISTS consultation_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consultation_id INTEGER NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_consult_messages_consult ON consultation_messages(consultation_id, id);

-- ============ FEATURE 13: DIGITAL PRESCRIPTIONS & MEDICATION REMINDERS ============
CREATE TABLE IF NOT EXISTS digital_prescriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  diagnosis TEXT NOT NULL,
  advice TEXT,
  valid_until TEXT,
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS digital_prescription_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  digital_prescription_id INTEGER NOT NULL REFERENCES digital_prescriptions(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  medicine_name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  frequency TEXT NOT NULL,
  duration_days INTEGER NOT NULL DEFAULT 7 CHECK (duration_days > 0),
  instructions TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS medication_reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  digital_prescription_item_id INTEGER REFERENCES digital_prescription_items(id) ON DELETE SET NULL,
  medicine_name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  schedule_times TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_med_reminders_user ON medication_reminders(user_id, is_active);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reminder_id INTEGER NOT NULL REFERENCES medication_reminders(id) ON DELETE CASCADE,
  scheduled_date TEXT NOT NULL,
  schedule_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'taken' CHECK (status IN ('taken', 'skipped')),
  logged_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (reminder_id, scheduled_date, schedule_time)
);

-- ============ FEATURE 14: MEDICAL CAMPAIGNS & ADMIN VERIFICATION ============
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  condition_summary TEXT NOT NULL,
  hospital_name TEXT NOT NULL,
  story TEXT NOT NULL,
  target_amount INTEGER NOT NULL CHECK (target_amount > 0),
  raised_amount INTEGER NOT NULL DEFAULT 0 CHECK (raised_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_remarks TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status, created_at);

CREATE TABLE IF NOT EXISTS campaign_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
  uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('hospital_paper', 'prescription', 'medical_bill')),
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
