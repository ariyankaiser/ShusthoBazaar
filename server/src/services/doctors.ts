import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { publicDoctorId } from '../utils/ids.js';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const PERIOD_LABELS: Record<string, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  after_hours: 'After-Hours (Evening/Night)',
};

function mapSlot(row: any) {
  return {
    id: `slot-${row.id}`,
    internalId: row.id,
    weekday: row.weekday,
    weekdayName: WEEKDAY_NAMES[row.weekday] || `Day ${row.weekday}`,
    period: row.period,
    periodLabel: PERIOD_LABELS[row.period] || row.period,
    startTime: row.start_time,
    endTime: row.end_time,
    isActive: Boolean(row.is_active),
  };
}

function mapDoctor(row: any, slots: any[] = []) {
  return {
    id: publicDoctorId(row.id),
    internalId: row.id,
    name: row.full_name,
    email: row.email,
    phone: row.phone || '',
    specialty: row.specialty,
    experienceYears: row.experience_years || 0,
    degree: row.degree || 'MBBS',
    bmdcRegNo: row.bmdc_reg_no,
    bio: row.bio || '',
    consultationFee: Number((row.consultation_fee / 100).toFixed(2)),
    status: row.status,
    rejectionReason: row.rejection_reason || null,
    reviewedAt: row.reviewed_at || null,
    hasAfterHours: slots.some((s) => s.period === 'after_hours' && s.isActive),
    availability: slots,
  };
}

export function getDoctorByUserId(userId: number) {
  const doc = db.prepare('SELECT * FROM doctors WHERE user_id = ?').get(userId) as any;
  if (!doc) throw new AppError(404, 'Doctor profile not found.');
  const slots = db
    .prepare('SELECT * FROM doctor_availability WHERE doctor_id = ? AND is_active = 1 ORDER BY weekday, start_time')
    .all(doc.id)
    .map(mapSlot);
  return mapDoctor(doc, slots);
}

export function updateDoctorProfile(
  userId: number,
  input: {
    specialty?: string;
    degree?: string;
    phone?: string;
    bio?: string;
    consultationFee?: number;
    bmdcRegNo?: string;
  },
) {
  const doc = db.prepare('SELECT * FROM doctors WHERE user_id = ?').get(userId) as any;
  if (!doc) throw new AppError(404, 'Doctor profile not found.');

  const updates: Array<[string, any]> = [];
  if (input.specialty !== undefined) updates.push(['specialty', input.specialty]);
  if (input.degree !== undefined) updates.push(['degree', input.degree]);
  if (input.phone !== undefined) updates.push(['phone', input.phone || null]);
  if (input.bio !== undefined) updates.push(['bio', input.bio || null]);
  if (input.consultationFee !== undefined) {
    updates.push(['consultation_fee', Math.round(input.consultationFee * 100)]);
  }
  if (input.bmdcRegNo !== undefined && input.bmdcRegNo.toUpperCase() !== doc.bmdc_reg_no) {
    const duplicate = db
      .prepare('SELECT id FROM doctors WHERE upper(bmdc_reg_no) = upper(?) AND id != ?')
      .get(input.bmdcRegNo, doc.id);
    if (duplicate) throw new AppError(409, 'Another doctor already uses that BMDC registration number.');
    updates.push(['bmdc_reg_no', input.bmdcRegNo.toUpperCase()]);
    // Re-submit for verification if credentials changed or previously rejected
    updates.push(['status', 'pending']);
    updates.push(['rejection_reason', null]);
  } else if (doc.status === 'rejected' && updates.length > 0) {
    updates.push(['status', 'pending']);
    updates.push(['rejection_reason', null]);
  }

  if (updates.length > 0) {
    const sql = `UPDATE doctors SET ${updates.map(([col]) => `${col} = ?`).join(', ')} WHERE id = ?`;
    db.prepare(sql).run(...updates.map(([, val]) => val), doc.id);
  }
  return getDoctorByUserId(userId);
}

export function addDoctorAvailability(
  userId: number,
  input: { weekday: number; period: 'morning' | 'afternoon' | 'after_hours'; startTime: string; endTime: string },
) {
  const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(userId) as { id: number } | undefined;
  if (!doc) throw new AppError(404, 'Doctor profile not found.');
  if (input.endTime <= input.startTime) {
    throw new AppError(422, 'End time must be after start time.');
  }

  try {
    db.prepare(
      `INSERT INTO doctor_availability (doctor_id, weekday, period, start_time, end_time)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(doc.id, input.weekday, input.period, input.startTime, input.endTime);
  } catch (err: any) {
    if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new AppError(409, 'You already have a slot starting at that time on that weekday.');
    }
    throw err;
  }
  return getDoctorByUserId(userId);
}

export function removeDoctorAvailability(userId: number, slotId: number) {
  const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(userId) as { id: number } | undefined;
  if (!doc) throw new AppError(404, 'Doctor profile not found.');
  const result = db.prepare('DELETE FROM doctor_availability WHERE id = ? AND doctor_id = ?').run(slotId, doc.id);
  if (!result.changes) throw new AppError(404, 'Availability slot not found.');
  return getDoctorByUserId(userId);
}

export function listPublicDoctors(filters: {
  q?: string;
  specialty?: string;
  period?: string;
  weekday?: number;
  afterHours?: boolean;
}) {
  const clauses = ["d.status = 'approved'"];
  const params: any[] = [];

  if (filters.q) {
    clauses.push('(d.full_name LIKE ? OR d.specialty LIKE ? OR COALESCE(d.degree, \'\') LIKE ?)');
    const like = `%${filters.q}%`;
    params.push(like, like, like);
  }
  if (filters.specialty) {
    clauses.push('lower(d.specialty) LIKE lower(?)');
    params.push(`%${filters.specialty}%`);
  }

  const docs = db
    .prepare(`SELECT * FROM doctors d WHERE ${clauses.join(' AND ')} ORDER BY d.full_name ASC`)
    .all(...params) as any[];

  const mapped = docs.map((doc) => {
    const slots = db
      .prepare('SELECT * FROM doctor_availability WHERE doctor_id = ? AND is_active = 1 ORDER BY weekday, start_time')
      .all(doc.id)
      .map(mapSlot);
    return mapDoctor(doc, slots);
  });

  return mapped.filter((doc) => {
    if (filters.afterHours && !doc.availability.some((s) => s.period === 'after_hours')) {
      return false;
    }
    if (filters.period && !doc.availability.some((s) => s.period === filters.period)) {
      return false;
    }
    if (filters.weekday !== undefined && !doc.availability.some((s) => s.weekday === filters.weekday)) {
      return false;
    }
    return true;
  });
}

export function listDoctorSpecialties() {
  return db
    .prepare("SELECT DISTINCT specialty FROM doctors WHERE status = 'approved' ORDER BY specialty ASC")
    .all()
    .map((r: any) => r.specialty);
}

export function getPublicDoctorDetail(doctorId: number) {
  const doc = db.prepare("SELECT * FROM doctors WHERE id = ? AND status = 'approved'").get(doctorId) as any;
  if (!doc) throw new AppError(404, 'Verified doctor not found.');

  const slots = db
    .prepare('SELECT * FROM doctor_availability WHERE doctor_id = ? AND is_active = 1 ORDER BY weekday, start_time')
    .all(doc.id)
    .map(mapSlot);

  const today = new Date().toISOString().slice(0, 10);
  const bookedSlots = db
    .prepare(
      `SELECT slot_date AS slotDate, start_time AS startTime
       FROM appointments
       WHERE doctor_id = ? AND slot_date >= ? AND status != 'cancelled'`,
    )
    .all(doc.id, today);

  return {
    doctor: mapDoctor(doc, slots),
    bookedSlots,
  };
}
