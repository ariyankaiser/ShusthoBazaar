import { randomUUID } from 'node:crypto';
import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { AuthUser } from '../security/auth.guards.js';
import { publicAppointmentId, publicDigitalRxId, publicDoctorId } from '../utils/ids.js';

function assertAppointmentAccess(appointmentId: number, auth: AuthUser) {
  const appt = db
    .prepare(
      `SELECT a.*, d.user_id AS doctor_user_id
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       WHERE a.id = ?`,
    )
    .get(appointmentId) as any;
  if (!appt) throw new AppError(404, 'Appointment not found.');
  if (auth.role === 'admin') return appt;
  if (auth.role === 'customer' && appt.patient_id === auth.id) return appt;
  if (auth.role === 'doctor' && appt.doctor_user_id === auth.id) return appt;
  throw new AppError(404, 'Appointment not found.');
}

export function getAppointmentDetail(appointmentId: number, auth?: AuthUser) {
  if (auth) assertAppointmentAccess(appointmentId, auth);

  const row = db
    .prepare(
      `SELECT a.*,
              p.full_name AS patient_name, p.email AS patient_email, p.phone AS patient_phone,
              d.full_name AS doctor_name, d.specialty, d.degree, d.bmdc_reg_no, d.user_id AS doctor_user_id,
              c.id AS consultation_id, c.medical_notes, c.started_at, c.ended_at,
              dp.id AS digital_rx_id
       FROM appointments a
       JOIN users p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       LEFT JOIN consultations c ON c.appointment_id = a.id
       LEFT JOIN digital_prescriptions dp ON dp.appointment_id = a.id
       WHERE a.id = ?`,
    )
    .get(appointmentId) as any;
  if (!row) throw new AppError(404, 'Appointment not found.');

  const messages = row.consultation_id
    ? db
        .prepare(
          `SELECT m.id, m.sender_id, m.body, m.sent_at, u.full_name AS sender_name, r.name AS sender_role
           FROM consultation_messages m
           JOIN users u ON u.id = m.sender_id
           JOIN roles r ON r.id = u.role_id
           WHERE m.consultation_id = ?
           ORDER BY m.id ASC`,
        )
        .all(row.consultation_id)
        .map((m: any) => ({
          id: m.id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          body: m.body,
          sentAt: m.sent_at,
        }))
    : [];

  return {
    id: publicAppointmentId(row.id),
    doctorId: publicDoctorId(row.doctor_id),
    doctorName: row.doctor_name,
    doctorSpecialty: row.specialty,
    doctorDegree: row.degree || 'MBBS',
    bmdcRegNo: row.bmdc_reg_no,
    patientId: `u${row.patient_id}`,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    slotDate: row.slot_date,
    period: row.period,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    fee: Number((row.fee / 100).toFixed(2)),
    chiefComplaint: row.chief_complaint || '',
    meetingLink: row.meeting_link || '',
    createdAt: row.created_at,
    consultation: row.consultation_id
      ? {
          id: row.consultation_id,
          medicalNotes: row.medical_notes || '',
          startedAt: row.started_at,
          endedAt: row.ended_at,
        }
      : null,
    digitalPrescriptionId: row.digital_rx_id ? publicDigitalRxId(row.digital_rx_id) : null,
    messages,
  };
}

export function bookAppointment(
  patientId: number,
  input: { doctorId: number; availabilityId: number; slotDate: string; chiefComplaint?: string },
) {
  const doctor = db
    .prepare("SELECT id, consultation_fee, status FROM doctors WHERE id = ? AND status = 'approved'")
    .get(input.doctorId) as { id: number; consultation_fee: number; status: string } | undefined;
  if (!doctor) throw new AppError(404, 'Verified doctor not found.');

  const slot = db
    .prepare('SELECT * FROM doctor_availability WHERE id = ? AND doctor_id = ? AND is_active = 1')
    .get(input.availabilityId, input.doctorId) as any;
  if (!slot) throw new AppError(404, 'Selected availability slot not found.');

  const parsedDate = new Date(`${input.slotDate}T00:00:00Z`);
  if (Number.isNaN(parsedDate.getTime())) throw new AppError(422, 'Invalid appointment date.');
  const todayStr = new Date().toISOString().slice(0, 10);
  if (input.slotDate < todayStr) throw new AppError(422, 'Appointment date cannot be in the past.');
  if (parsedDate.getUTCDay() !== slot.weekday) {
    throw new AppError(422, 'Selected date does not match the weekday of this time slot.');
  }

  const existing = db
    .prepare(
      `SELECT id FROM appointments
       WHERE doctor_id = ? AND slot_date = ? AND start_time = ? AND status != 'cancelled'`,
    )
    .get(input.doctorId, input.slotDate, slot.start_time);
  if (existing) throw new AppError(409, 'This appointment slot has already been booked.');

  const appointmentId = db.transaction(() => {
    const meetingToken = randomUUID().slice(0, 8);
    const provisionalLink = `https://meet.jit.si/shusthobazaar-consult-${input.doctorId}-${meetingToken}`;
    // Remove a previously cancelled row at the same unique key if present so re-booking works
    db.prepare(
      "DELETE FROM appointments WHERE doctor_id = ? AND slot_date = ? AND start_time = ? AND status = 'cancelled'",
    ).run(input.doctorId, input.slotDate, slot.start_time);

    const apptRes = db
      .prepare(
        `INSERT INTO appointments
           (patient_id, doctor_id, slot_date, period, start_time, end_time, status, fee, chief_complaint, meeting_link)
         VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?)`,
      )
      .run(
        patientId,
        input.doctorId,
        input.slotDate,
        slot.period,
        slot.start_time,
        slot.end_time,
        doctor.consultation_fee,
        input.chiefComplaint || null,
        provisionalLink,
      );
    const id = Number(apptRes.lastInsertRowid);
    db.prepare('INSERT INTO consultations (appointment_id, started_at) VALUES (?, CURRENT_TIMESTAMP)').run(id);
    return id;
  })();

  return getAppointmentDetail(appointmentId);
}

export function listAppointments(auth: AuthUser) {
  let rows: { id: number }[];
  if (auth.role === 'admin') {
    rows = db.prepare('SELECT id FROM appointments ORDER BY slot_date DESC, start_time DESC, id DESC').all() as { id: number }[];
  } else if (auth.role === 'doctor') {
    if (!auth.doctorId) return [];
    rows = db
      .prepare('SELECT id FROM appointments WHERE doctor_id = ? ORDER BY slot_date DESC, start_time DESC, id DESC')
      .all(auth.doctorId) as { id: number }[];
  } else {
    rows = db
      .prepare('SELECT id FROM appointments WHERE patient_id = ? ORDER BY slot_date DESC, start_time DESC, id DESC')
      .all(auth.id) as { id: number }[];
  }
  return rows.map((r) => getAppointmentDetail(r.id));
}

export function updateAppointmentStatus(
  appointmentId: number,
  status: 'in_progress' | 'completed' | 'cancelled',
  auth: AuthUser,
) {
  const appt = assertAppointmentAccess(appointmentId, auth);
  if (auth.role === 'customer' && status !== 'cancelled') {
    throw new AppError(403, 'Customers can only cancel appointments.');
  }
  if (appt.status === 'cancelled' || appt.status === 'completed') {
    throw new AppError(409, `Appointment is already ${appt.status}.`);
  }

  db.transaction(() => {
    db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, appointmentId);
    if (status === 'completed') {
      db.prepare('UPDATE consultations SET ended_at = CURRENT_TIMESTAMP WHERE appointment_id = ?').run(appointmentId);
    }
  })();

  return getAppointmentDetail(appointmentId, auth);
}

export function updateConsultationDetails(
  appointmentId: number,
  input: { medicalNotes?: string; meetingLink?: string },
  auth: AuthUser,
) {
  const appt = assertAppointmentAccess(appointmentId, auth);
  if (auth.role !== 'doctor' && auth.role !== 'admin') {
    throw new AppError(403, 'Only the assigned doctor can update consultation notes.');
  }
  if (input.meetingLink !== undefined) {
    db.prepare('UPDATE appointments SET meeting_link = ? WHERE id = ?').run(input.meetingLink || null, appt.id);
  }
  if (input.medicalNotes !== undefined) {
    db.prepare('UPDATE consultations SET medical_notes = ? WHERE appointment_id = ?').run(input.medicalNotes, appt.id);
  }
  return getAppointmentDetail(appointmentId, auth);
}

export function listConsultationMessages(appointmentId: number, auth: AuthUser) {
  assertAppointmentAccess(appointmentId, auth);
  const consult = db.prepare('SELECT id FROM consultations WHERE appointment_id = ?').get(appointmentId) as
    | { id: number }
    | undefined;
  if (!consult) return [];
  return db
    .prepare(
      `SELECT m.id, m.sender_id, m.body, m.sent_at, u.full_name AS sender_name, r.name AS sender_role
       FROM consultation_messages m
       JOIN users u ON u.id = m.sender_id
       JOIN roles r ON r.id = u.role_id
       WHERE m.consultation_id = ?
       ORDER BY m.id ASC`,
    )
    .all(consult.id)
    .map((m: any) => ({
      id: m.id,
      senderName: m.sender_name,
      senderRole: m.sender_role,
      body: m.body,
      sentAt: m.sent_at,
    }));
}

export function postConsultationMessage(appointmentId: number, body: string, auth: AuthUser) {
  const appt = assertAppointmentAccess(appointmentId, auth);
  if (appt.status === 'cancelled') {
    throw new AppError(409, 'Cannot send messages in a cancelled appointment.');
  }
  const consult = db.prepare('SELECT id FROM consultations WHERE appointment_id = ?').get(appointmentId) as
    | { id: number }
    | undefined;
  if (!consult) throw new AppError(404, 'Consultation room not found.');

  db.transaction(() => {
    db.prepare('INSERT INTO consultation_messages (consultation_id, sender_id, body) VALUES (?, ?, ?)').run(
      consult.id,
      auth.id,
      body,
    );
    if (appt.status === 'booked') {
      db.prepare("UPDATE appointments SET status = 'in_progress' WHERE id = ?").run(appointmentId);
    }
  })();

  return listConsultationMessages(appointmentId, auth);
}
