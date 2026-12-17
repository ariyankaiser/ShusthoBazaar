import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';

const DEFAULT_COURSE_DAYS = 30;

const todayIso = () => new Date().toISOString().slice(0, 10);

function addDaysIso(dateIso: string, days: number) {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseTimes(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapReminder(row: any, logsByKey: Map<string, string>, today: string) {
  const scheduleTimes = parseTimes(row.schedule_times);
  const isDueToday = Boolean(row.is_active) && row.start_date <= today && today <= row.end_date;
  return {
    id: `rem-${row.id}`,
    medicineName: row.medicine_name,
    dosage: row.dosage,
    scheduleTimes,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: Boolean(row.is_active),
    isDueToday,
    todaySchedule: scheduleTimes.map((time) => ({
      time,
      status: logsByKey.get(`${row.id}|${time}`) || 'pending',
    })),
  };
}

export function listReminders(userId: number) {
  const today = todayIso();
  const rows = db
    .prepare('SELECT * FROM medication_reminders WHERE user_id = ? ORDER BY is_active DESC, created_at DESC, id DESC')
    .all(userId) as any[];
  if (!rows.length) return [];

  const logs = db
    .prepare(
      `SELECT l.reminder_id, l.schedule_time, l.status
       FROM reminder_logs l
       JOIN medication_reminders r ON r.id = l.reminder_id
       WHERE r.user_id = ? AND l.scheduled_date = ?`,
    )
    .all(userId, today) as any[];
  const logsByKey = new Map(logs.map((log) => [`${log.reminder_id}|${log.schedule_time}`, log.status]));
  return rows.map((row) => mapReminder(row, logsByKey, today));
}

function assertOwned(userId: number, reminderId: number) {
  const row = db
    .prepare('SELECT id, schedule_times FROM medication_reminders WHERE id = ? AND user_id = ?')
    .get(reminderId, userId) as any;
  if (!row) throw new AppError(404, 'Reminder not found.');
  return row;
}

export function createReminder(
  userId: number,
  input: { medicineName: string; dosage: string; scheduleTimes: string[]; startDate?: string; endDate?: string },
) {
  const startDate = input.startDate || todayIso();
  const endDate = input.endDate || addDaysIso(startDate, DEFAULT_COURSE_DAYS);
  if (endDate < startDate) throw new AppError(400, 'End date cannot be before the start date.');
  for (const time of input.scheduleTimes) {
    const [hours, minutes] = time.split(':').map(Number);
    if (hours > 23 || minutes > 59) throw new AppError(400, `Invalid reminder time ${time}.`);
  }
  const times = [...new Set(input.scheduleTimes)].sort();
  db.prepare(
    `INSERT INTO medication_reminders (user_id, medicine_name, dosage, schedule_times, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(userId, input.medicineName.trim(), input.dosage.trim(), JSON.stringify(times), startDate, endDate);
  return listReminders(userId);
}

export function toggleReminder(userId: number, reminderId: number, isActive: boolean) {
  assertOwned(userId, reminderId);
  db.prepare('UPDATE medication_reminders SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, reminderId);
  return listReminders(userId);
}

export function logReminderDose(
  userId: number,
  reminderId: number,
  input: { scheduleTime: string; status: 'taken' | 'skipped'; date?: string },
) {
  const reminder = assertOwned(userId, reminderId);
  if (!parseTimes(reminder.schedule_times).includes(input.scheduleTime)) {
    throw new AppError(400, 'That time is not part of this reminder schedule.');
  }
  db.prepare(
    `INSERT INTO reminder_logs (reminder_id, scheduled_date, schedule_time, status)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (reminder_id, scheduled_date, schedule_time)
     DO UPDATE SET status = excluded.status, logged_at = CURRENT_TIMESTAMP`,
  ).run(reminderId, input.date || todayIso(), input.scheduleTime, input.status);
  return listReminders(userId);
}

export function deleteReminder(userId: number, reminderId: number) {
  assertOwned(userId, reminderId);
  db.prepare('DELETE FROM medication_reminders WHERE id = ?').run(reminderId);
  return listReminders(userId);
}
