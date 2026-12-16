import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { AuthUser } from '../security/auth.guards.js';
import {
  publicAppointmentId,
  publicDigitalRxId,
  publicDoctorId,
  publicProductId,
} from '../utils/ids.js';
import { addCartItem, getCart } from './cart.js';

function defaultTimesForFrequency(frequency: string): string[] {
  const f = frequency.trim().toLowerCase();
  if (f === '1+1+1' || f.includes('3 times') || f.includes('thrice')) return ['08:00', '14:00', '20:00'];
  if (f === '1+0+1' || f.includes('twice')) return ['08:00', '20:00'];
  if (f === '1+0+0' || f.includes('morning')) return ['08:00'];
  if (f === '0+0+1' || f.includes('night') || f.includes('bedtime')) return ['21:00'];
  if (f === '0+1+0' || f.includes('noon') || f.includes('afternoon')) return ['13:00'];
  return ['09:00', '21:00'];
}

function addDaysIso(startIso: string, days: number): string {
  const date = new Date(`${startIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.max(0, days - 1));
  return date.toISOString().slice(0, 10);
}

export function getDigitalPrescriptionView(rxId: number, auth?: AuthUser) {
  const row = db
    .prepare(
      `SELECT dp.*,
              d.full_name AS doctor_name, d.specialty, d.degree, d.bmdc_reg_no, d.user_id AS doctor_user_id,
              u.full_name AS patient_name, u.email AS patient_email
       FROM digital_prescriptions dp
       JOIN doctors d ON d.id = dp.doctor_id
       JOIN users u ON u.id = dp.patient_id
       WHERE dp.id = ?`,
    )
    .get(rxId) as any;
  if (!row) throw new AppError(404, 'Digital prescription not found.');

  if (auth) {
    const allowed =
      auth.role === 'admin' ||
      auth.role === 'seller' ||
      (auth.role === 'customer' && row.patient_id === auth.id) ||
      (auth.role === 'doctor' && row.doctor_user_id === auth.id);
    if (!allowed) throw new AppError(404, 'Digital prescription not found.');
  }

  const items = db
    .prepare(
      `SELECT dpi.*, p.price AS catalog_price, p.stock_qty AS catalog_stock,
              p.is_active AS catalog_active, p.requires_prescription AS catalog_rx,
              s.pharmacy_name AS seller_name
       FROM digital_prescription_items dpi
       LEFT JOIN products p ON p.id = dpi.product_id
       LEFT JOIN sellers s ON s.id = p.seller_id
       WHERE dpi.digital_prescription_id = ?
       ORDER BY dpi.id ASC`,
    )
    .all(rxId)
    .map((item: any) => ({
      id: item.id,
      productId: item.product_id ? publicProductId(item.product_id) : null,
      medicineName: item.medicine_name,
      dosage: item.dosage,
      frequency: item.frequency,
      durationDays: item.duration_days,
      instructions: item.instructions || '',
      quantity: item.quantity,
      catalogAvailable: Boolean(item.product_id && item.catalog_active && item.catalog_stock >= item.quantity),
      catalogPrice: item.catalog_price != null ? Number((item.catalog_price / 100).toFixed(2)) : null,
      sellerName: item.seller_name || null,
      requiresPrescription: Boolean(item.catalog_rx),
    }));

  return {
    id: publicDigitalRxId(row.id),
    appointmentId: publicAppointmentId(row.appointment_id),
    doctorId: publicDoctorId(row.doctor_id),
    doctorName: row.doctor_name,
    doctorSpecialty: row.specialty,
    doctorDegree: row.degree || 'MBBS',
    bmdcRegNo: row.bmdc_reg_no,
    patientName: row.patient_name,
    diagnosis: row.diagnosis,
    advice: row.advice || '',
    validUntil: row.valid_until || null,
    issuedAt: row.issued_at,
    items,
  };
}

export function issueDigitalPrescription(
  appointmentId: number,
  auth: AuthUser,
  input: {
    diagnosis: string;
    advice?: string;
    validUntil?: string;
    items: Array<{
      productId?: number | null;
      medicineName: string;
      dosage: string;
      frequency: string;
      durationDays: number;
      instructions?: string;
      quantity: number;
      scheduleTimes?: string[];
    }>;
  },
) {
  const appt = db
    .prepare(
      `SELECT a.*, d.user_id AS doctor_user_id
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       WHERE a.id = ?`,
    )
    .get(appointmentId) as any;
  if (!appt) throw new AppError(404, 'Appointment not found.');
  if (auth.role !== 'admin' && appt.doctor_user_id !== auth.id) {
    throw new AppError(403, 'Only the consultation doctor can issue this digital prescription.');
  }
  if (appt.status === 'cancelled') {
    throw new AppError(409, 'Cannot issue a prescription for a cancelled appointment.');
  }
  const existing = db
    .prepare('SELECT id FROM digital_prescriptions WHERE appointment_id = ?')
    .get(appointmentId);
  if (existing) {
    throw new AppError(409, 'A digital prescription has already been issued for this appointment.');
  }

  const today = new Date().toISOString().slice(0, 10);
  const validUntil = input.validUntil || addDaysIso(today, 30);

  const rxId = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO digital_prescriptions (appointment_id, doctor_id, patient_id, diagnosis, advice, valid_until)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(appointmentId, appt.doctor_id, appt.patient_id, input.diagnosis, input.advice || null, validUntil);
    const id = Number(res.lastInsertRowid);

    const insertItem = db.prepare(
      `INSERT INTO digital_prescription_items
         (digital_prescription_id, product_id, medicine_name, dosage, frequency, duration_days, instructions, quantity)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertReminder = db.prepare(
      `INSERT INTO medication_reminders
         (user_id, digital_prescription_item_id, medicine_name, dosage, schedule_times, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of input.items) {
      let resolvedProductId = item.productId ?? null;
      let resolvedName = item.medicineName;
      if (resolvedProductId) {
        const prod = db.prepare('SELECT id, name FROM products WHERE id = ?').get(resolvedProductId) as
          | { id: number; name: string }
          | undefined;
        if (!prod) throw new AppError(404, `Catalog product not found for ${item.medicineName}.`);
        resolvedName = item.medicineName || prod.name;
      } else {
        // Try fuzzy match against active catalog products so direct ordering works seamlessly
        const match = db
          .prepare('SELECT id FROM products WHERE is_active = 1 AND lower(name) LIKE lower(?) ORDER BY stock_qty DESC LIMIT 1')
          .get(`%${item.medicineName}%`) as { id: number } | undefined;
        if (match) resolvedProductId = match.id;
      }

      const itemRes = insertItem.run(
        id,
        resolvedProductId,
        resolvedName,
        item.dosage,
        item.frequency,
        item.durationDays,
        item.instructions || null,
        item.quantity,
      );
      const rxItemId = Number(itemRes.lastInsertRowid);
      const times =
        item.scheduleTimes && item.scheduleTimes.length > 0
          ? item.scheduleTimes
          : defaultTimesForFrequency(item.frequency);
      const endDate = addDaysIso(today, item.durationDays);
      insertReminder.run(
        appt.patient_id,
        rxItemId,
        resolvedName,
        `${item.dosage} (${item.frequency})`,
        JSON.stringify(times),
        today,
        endDate,
      );
    }

    if (appt.status === 'booked' || appt.status === 'in_progress') {
      db.prepare("UPDATE appointments SET status = 'completed' WHERE id = ?").run(appointmentId);
      db.prepare('UPDATE consultations SET ended_at = CURRENT_TIMESTAMP WHERE appointment_id = ?').run(appointmentId);
    }
    return id;
  })();

  return getDigitalPrescriptionView(rxId, auth);
}

export function listDigitalPrescriptions(auth: AuthUser) {
  let rows: { id: number }[];
  if (auth.role === 'admin') {
    rows = db.prepare('SELECT id FROM digital_prescriptions ORDER BY issued_at DESC, id DESC').all() as { id: number }[];
  } else if (auth.role === 'doctor') {
    if (!auth.doctorId) return [];
    rows = db
      .prepare('SELECT id FROM digital_prescriptions WHERE doctor_id = ? ORDER BY issued_at DESC, id DESC')
      .all(auth.doctorId) as { id: number }[];
  } else {
    rows = db
      .prepare('SELECT id FROM digital_prescriptions WHERE patient_id = ? ORDER BY issued_at DESC, id DESC')
      .all(auth.id) as { id: number }[];
  }
  return rows.map((r) => getDigitalPrescriptionView(r.id));
}

export function addDigitalPrescriptionToCart(rxId: number, userId: number) {
  const rx = db.prepare('SELECT id, patient_id FROM digital_prescriptions WHERE id = ?').get(rxId) as
    | { id: number; patient_id: number }
    | undefined;
  if (!rx || rx.patient_id !== userId) {
    throw new AppError(404, 'Digital prescription not found.');
  }

  const items = db
    .prepare('SELECT * FROM digital_prescription_items WHERE digital_prescription_id = ?')
    .all(rxId) as any[];

  const addedItems: string[] = [];
  const skippedItems: Array<{ medicineName: string; reason: string }> = [];

  for (const item of items) {
    if (!item.product_id) {
      skippedItems.push({ medicineName: item.medicine_name, reason: 'Not matched to a marketplace product' });
      continue;
    }
    try {
      addCartItem(userId, item.product_id, item.quantity);
      addedItems.push(item.medicine_name);
    } catch (err: any) {
      skippedItems.push({ medicineName: item.medicine_name, reason: err?.message || 'Unavailable' });
    }
  }

  return {
    digitalPrescriptionId: publicDigitalRxId(rxId),
    addedItems,
    skippedItems,
    cart: getCart(userId),
  };
}
