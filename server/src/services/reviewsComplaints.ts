import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';

const pad = (id: number) => String(id).padStart(3, '0');
const reviewPublicId = (id: number) => `r${pad(id)}`;
const complaintPublicId = (id: number) => `CMP-${String(id).padStart(6, '0')}`;
const doctorPublicId = (id: number) => `d${pad(id)}`;

function parseId(value: string, prefix: string, label: string) {
  const match = new RegExp(`^${prefix}(\\d+)$`, 'i').exec(String(value));
  if (!match) throw new AppError(400, `Invalid ${label}.`);
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(400, `Invalid ${label}.`);
  return id;
}

function targetColumn(targetType: string) {
  if (targetType === 'product') return { column: 'product_id', prefix: 'p', label: 'product' };
  if (targetType === 'seller') return { column: 'seller_id', prefix: 's', label: 'seller' };
  if (targetType === 'doctor') return { column: 'doctor_id', prefix: 'd', label: 'doctor' };
  throw new AppError(400, 'Target type must be product, seller, or doctor.');
}

function targetIdFor(targetType: string, targetId: string) {
  const target = targetColumn(targetType);
  return parseId(targetId, target.prefix, `${target.label} ID`);
}

function assertTargetExists(targetType: string, targetId: number) {
  const target = targetColumn(targetType);
  const table = targetType === 'product' ? 'products' : targetType === 'seller' ? 'sellers' : 'doctors';
  const row = db.prepare(`SELECT id FROM ${table} WHERE id = ? ${targetType === 'doctor' ? "AND status = 'approved'" : ''}`).get(targetId);
  if (!row) throw new AppError(404, `${target.label[0].toUpperCase()}${target.label.slice(1)} not found.`);
}

function reviewTargetPredicate(targetType: string, targetId: number) {
  const target = targetColumn(targetType);
  return { column: target.column, id: targetId };
}

function hasVerifiedPurchase(customerId: number, targetType: string, targetId: number) {
  if (targetType === 'product') {
    return Boolean(db.prepare(`
      SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.customer_id = ? AND oi.product_id = ? AND o.status = 'delivered' LIMIT 1
    `).get(customerId, targetId));
  }
  if (targetType === 'seller') {
    return Boolean(db.prepare(`
      SELECT 1 FROM orders WHERE customer_id = ? AND seller_id = ? AND status = 'delivered' LIMIT 1
    `).get(customerId, targetId));
  }
  // Appointment records are part of the wider SRS model but are not present in
  // this project's current database. Doctor reviews therefore remain unverified.
  return false;
}

function mapReview(row: any) {
  return {
    id: reviewPublicId(row.id),
    rating: row.rating,
    comment: row.comment,
    verified: Boolean(row.is_verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customer: { name: row.customer_name },
    target: { type: row.target_type, id: row.target_public_id, name: row.target_name },
    visible: Boolean(row.is_visible),
  };
}

export function listReviews(targetType: string, targetId: string, includeHidden = false) {
  const id = targetIdFor(targetType, targetId);
  assertTargetExists(targetType, id);
  const { column } = reviewTargetPredicate(targetType, id);
  const where = includeHidden ? '' : 'AND r.is_visible = 1';
  const rows = db.prepare(`
    SELECT r.*, u.full_name AS customer_name,
      CASE r.target_type
        WHEN 'product' THEN 'p' || printf('%03d', p.id)
        WHEN 'seller' THEN 's' || printf('%03d', s.id)
        WHEN 'doctor' THEN 'd' || printf('%03d', d.id)
      END AS target_public_id,
      CASE r.target_type
        WHEN 'product' THEN p.name
        WHEN 'seller' THEN s.pharmacy_name
        WHEN 'doctor' THEN d.full_name
      END AS target_name
    FROM reviews r
    JOIN users u ON u.id = r.customer_id
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN sellers s ON s.id = r.seller_id
    LEFT JOIN doctors d ON d.id = r.doctor_id
    WHERE r.${column} = ? ${where}
    ORDER BY r.created_at DESC, r.id DESC
  `).all(id).map(mapReview);
  const summary = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(ROUND(AVG(rating), 1), 0) AS average
    FROM reviews WHERE ${column} = ? AND is_visible = 1
  `).get(id);
  const distribution = db.prepare(`
    SELECT rating, COUNT(*) AS count FROM reviews
    WHERE ${column} = ? AND is_visible = 1 GROUP BY rating
  `).all(id);
  return {
    reviews: rows,
    summary: {
      average: summary.average,
      count: summary.count,
      distribution: Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
        rating, distribution.find((item: any) => item.rating === rating)?.count || 0,
      ])),
    },
  };
}


export function listMyReviews(customerId: number) {
  const rows = db.prepare(`
    SELECT r.*, u.full_name AS customer_name,
      CASE r.target_type
        WHEN 'product' THEN 'p' || printf('%03d', p.id)
        WHEN 'seller' THEN 's' || printf('%03d', s.id)
        WHEN 'doctor' THEN 'd' || printf('%03d', d.id)
      END AS target_public_id,
      CASE r.target_type
        WHEN 'product' THEN p.name WHEN 'seller' THEN s.pharmacy_name WHEN 'doctor' THEN d.full_name
      END AS target_name
    FROM reviews r JOIN users u ON u.id = r.customer_id
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN sellers s ON s.id = r.seller_id
    LEFT JOIN doctors d ON d.id = r.doctor_id
    WHERE r.customer_id = ? ORDER BY r.updated_at DESC, r.id DESC
  `).all(customerId);
  return rows.map((row: any) => ({ ...mapReview(row), isMine: true }));
}

export function listAllReviews() {
  const rows = db.prepare(`
    SELECT r.*, u.full_name AS customer_name,
      CASE r.target_type
        WHEN 'product' THEN 'p' || printf('%03d', p.id)
        WHEN 'seller' THEN 's' || printf('%03d', s.id)
        WHEN 'doctor' THEN 'd' || printf('%03d', d.id)
      END AS target_public_id,
      CASE r.target_type
        WHEN 'product' THEN p.name
        WHEN 'seller' THEN s.pharmacy_name
        WHEN 'doctor' THEN d.full_name
      END AS target_name
    FROM reviews r JOIN users u ON u.id = r.customer_id
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN sellers s ON s.id = r.seller_id
    LEFT JOIN doctors d ON d.id = r.doctor_id
    ORDER BY r.created_at DESC, r.id DESC LIMIT 500
  `).all();
  return rows.map(mapReview);
}

export function createReview(customerId: number, input: any) {
  const id = targetIdFor(input.targetType, input.targetId);
  assertTargetExists(input.targetType, id);
  const { column } = reviewTargetPredicate(input.targetType, id);
  const verified = hasVerifiedPurchase(customerId, input.targetType, id) ? 1 : 0;
  try {
    const result = db.prepare(`
      INSERT INTO reviews (customer_id, target_type, ${column}, rating, comment, is_verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(customerId, input.targetType, id, input.rating, input.comment.trim(), verified);
    return getReview(Number(result.lastInsertRowid), customerId, false);
  } catch (error: any) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new AppError(409, 'You have already reviewed this item. You can edit your existing review.');
    }
    throw error;
  }
}

function getReview(id: number, customerId?: number, admin = false) {
  const row = db.prepare(`
    SELECT r.*, u.full_name AS customer_name,
      CASE r.target_type
        WHEN 'product' THEN 'p' || printf('%03d', p.id)
        WHEN 'seller' THEN 's' || printf('%03d', s.id)
        WHEN 'doctor' THEN 'd' || printf('%03d', d.id)
      END AS target_public_id,
      CASE r.target_type
        WHEN 'product' THEN p.name WHEN 'seller' THEN s.pharmacy_name WHEN 'doctor' THEN d.full_name
      END AS target_name
    FROM reviews r JOIN users u ON u.id = r.customer_id
    LEFT JOIN products p ON p.id = r.product_id
    LEFT JOIN sellers s ON s.id = r.seller_id
    LEFT JOIN doctors d ON d.id = r.doctor_id
    WHERE r.id = ?
  `).get(id);
  if (!row || (!admin && row.customer_id !== customerId)) throw new AppError(404, 'Review not found.');
  return mapReview(row);
}

export function updateReview(reviewId: string, customerId: number, input: any) {
  const id = parseId(reviewId, 'r', 'review ID');
  const existing = db.prepare('SELECT id FROM reviews WHERE id = ? AND customer_id = ?').get(id, customerId);
  if (!existing) throw new AppError(404, 'Review not found.');
  db.prepare(`UPDATE reviews SET rating = ?, comment = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(input.rating, input.comment.trim(), id);
  return getReview(id, customerId);
}

export function deleteReview(reviewId: string, customerId: number, isAdmin = false) {
  const id = parseId(reviewId, 'r', 'review ID');
  const result = isAdmin
    ? db.prepare('DELETE FROM reviews WHERE id = ?').run(id)
    : db.prepare('DELETE FROM reviews WHERE id = ? AND customer_id = ?').run(id, customerId);
  if (!result.changes) throw new AppError(404, 'Review not found.');
  return { success: true };
}

export function moderateReview(reviewId: string, visible: boolean) {
  const id = parseId(reviewId, 'r', 'review ID');
  const result = db.prepare('UPDATE reviews SET is_visible = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(visible ? 1 : 0, id);
  if (!result.changes) throw new AppError(404, 'Review not found.');
  return { success: true, visible };
}

function mapComplaint(row: any) {
  return {
    id: complaintPublicId(row.id),
    subject: row.subject,
    description: row.description,
    category: row.category,
    status: row.status,
    adminResolution: row.admin_resolution || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
    customer: { id: `u${row.customer_id}`, name: row.customer_name, email: row.customer_email },
    related: {
      orderId: row.related_order_id ? `SB-${String(row.related_order_id).padStart(6, '0')}` : null,
      productId: row.product_id ? `p${pad(row.product_id)}` : null,
      sellerId: row.seller_id ? `s${pad(row.seller_id)}` : null,
      doctorId: row.doctor_id ? doctorPublicId(row.doctor_id) : null,
    },
  };
}

export function listComplaints(auth: any, status = '') {
  const clauses: string[] = [];
  const params: any[] = [];
  if (auth.role !== 'admin') {
    clauses.push('c.customer_id = ?');
    params.push(auth.id);
  }
  if (status) {
    clauses.push('c.status = ?');
    params.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT c.*, u.full_name AS customer_name, u.email AS customer_email
    FROM feedback_complaints c JOIN users u ON u.id = c.customer_id
    ${where} ORDER BY c.created_at DESC, c.id DESC
  `).all(...params);
  return rows.map(mapComplaint);
}

export function createComplaint(customerId: number, input: any) {
  let orderId: number | null = null;
  let productId: number | null = null;
  let sellerId: number | null = null;
  let doctorId: number | null = null;
  if (input.relatedOrderId) {
    orderId = parseId(input.relatedOrderId, 'SB-', 'order ID');
    const order = db.prepare('SELECT id FROM orders WHERE id = ? AND customer_id = ?').get(orderId, customerId);
    if (!order) throw new AppError(404, 'Related order not found in your account.');
  }
  if (input.productId) {
    productId = parseId(input.productId, 'p', 'product ID');
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(productId)) throw new AppError(404, 'Product not found.');
  }
  if (input.sellerId) {
    sellerId = parseId(input.sellerId, 's', 'seller ID');
    if (!db.prepare('SELECT id FROM sellers WHERE id = ?').get(sellerId)) throw new AppError(404, 'Seller not found.');
  }
  if (input.doctorId) {
    doctorId = parseId(input.doctorId, 'd', 'doctor ID');
    if (!db.prepare("SELECT id FROM doctors WHERE id = ? AND status = 'approved'").get(doctorId)) {
      throw new AppError(404, 'Doctor not found.');
    }
  }
  const result = db.prepare(`
    INSERT INTO feedback_complaints
      (customer_id, subject, description, category, related_order_id, product_id, seller_id, doctor_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(customerId, input.subject.trim(), input.description.trim(), input.category, orderId, productId, sellerId, doctorId);
  return getComplaint(Number(result.lastInsertRowid), customerId, false);
}

function getComplaint(id: number, customerId?: number, admin = false) {
  const row = db.prepare(`
    SELECT c.*, u.full_name AS customer_name, u.email AS customer_email
    FROM feedback_complaints c JOIN users u ON u.id = c.customer_id WHERE c.id = ?
  `).get(id);
  if (!row || (!admin && row.customer_id !== customerId)) throw new AppError(404, 'Complaint not found.');
  return mapComplaint(row);
}

export function updateComplaint(complaintId: string, adminId: number, input: any) {
  const id = parseId(complaintId, 'CMP-', 'complaint ID');
  const existing = db.prepare('SELECT id FROM feedback_complaints WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Complaint not found.');
  const resolvedAt = ['resolved', 'rejected'].includes(input.status) ? new Date().toISOString() : null;
  db.prepare(`
    UPDATE feedback_complaints
    SET status = ?, admin_resolution = ?, assigned_admin_id = ?,
        updated_at = CURRENT_TIMESTAMP, resolved_at = ?
    WHERE id = ?
  `).run(input.status, input.adminResolution.trim(), adminId, resolvedAt, id);
  return getComplaint(id, undefined, true);
}

// Admin-added doctor profile (F6). Email is required by the doctors table, so a
// placeholder is derived from the BMDC number; such profiles have no login.
export function createDoctorProfile(input: {
  fullName: string;
  specialty: string;
  bmdcRegistrationNo: string;
  experienceYears: number;
  consultationFee: number;
}) {
  const bmdc = input.bmdcRegistrationNo.trim();
  const email = `${bmdc.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@profiles.shusthobazaar.local`;
  try {
    const result = db.prepare(`
      INSERT INTO doctors (full_name, email, specialty, bmdc_reg_no, experience_years, consultation_fee, status)
      VALUES (?, ?, ?, ?, ?, ?, 'approved')
    `).run(input.fullName.trim(), email, input.specialty.trim(), bmdc, input.experienceYears, Math.round(input.consultationFee * 100));
    return { ...input, id: doctorPublicId(Number(result.lastInsertRowid)), status: 'approved' };
  } catch (error: any) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new AppError(409, 'A doctor profile with this BMDC registration number already exists.');
    }
    throw error;
  }
}
