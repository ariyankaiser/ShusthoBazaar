import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
function mapReminder(row, todayLogs) {
    let times = [];
    try {
        times = JSON.parse(row.schedule_times);
    }
    catch {
        times = ['08:00'];
    }
    const today = new Date().toISOString().slice(0, 10);
    const inRange = row.is_active === 1 && today >= row.start_date && today <= row.end_date;
    return {
        id: `rem-${row.id}`,
        medicineName: row.medicine_name,
        dosage: row.dosage,
        scheduleTimes: times,
        startDate: row.start_date,
        endDate: row.end_date,
        isActive: Boolean(row.is_active),
        isDueToday: inRange,
        todaySchedule: times.map((time) => ({
            time,
            status: todayLogs.get(`${row.id}:${time}`) || 'pending',
        })),
        createdAt: row.created_at,
    };
}
export function listReminders(userId) {
    const today = new Date().toISOString().slice(0, 10);
    const rows = db
        .prepare('SELECT * FROM medication_reminders WHERE user_id = ? ORDER BY is_active DESC, id DESC')
        .all(userId);
    const logs = db
        .prepare(`SELECT rl.reminder_id, rl.schedule_time, rl.status
       FROM reminder_logs rl
       JOIN medication_reminders mr ON mr.id = rl.reminder_id
       WHERE mr.user_id = ? AND rl.scheduled_date = ?`)
        .all(userId, today);
    const logMap = new Map();
    for (const l of logs) {
        logMap.set(`${l.reminder_id}:${l.schedule_time}`, l.status);
    }
    return rows.map((r) => mapReminder(r, logMap));
}
export function createReminder(userId, input) {
    const today = new Date().toISOString().slice(0, 10);
    const start = input.startDate || today;
    const endDateObj = new Date(`${start}T00:00:00Z`);
    endDateObj.setUTCDate(endDateObj.getUTCDate() + 6);
    const end = input.endDate || endDateObj.toISOString().slice(0, 10);
    if (end < start)
        throw new AppError(422, 'End date cannot be before start date.');
    db.prepare(`INSERT INTO medication_reminders (user_id, medicine_name, dosage, schedule_times, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?)`).run(userId, input.medicineName, input.dosage, JSON.stringify(input.scheduleTimes), start, end);
    return listReminders(userId);
}
export function toggleReminder(userId, reminderId, isActive) {
    const res = db
        .prepare('UPDATE medication_reminders SET is_active = ? WHERE id = ? AND user_id = ?')
        .run(isActive ? 1 : 0, reminderId, userId);
    if (!res.changes)
        throw new AppError(404, 'Medication reminder not found.');
    return listReminders(userId);
}
export function logReminderDose(userId, reminderId, input) {
    const rem = db
        .prepare('SELECT id FROM medication_reminders WHERE id = ? AND user_id = ?')
        .get(reminderId, userId);
    if (!rem)
        throw new AppError(404, 'Medication reminder not found.');
    const scheduledDate = input.date || new Date().toISOString().slice(0, 10);
    db.prepare(`INSERT INTO reminder_logs (reminder_id, scheduled_date, schedule_time, status)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (reminder_id, scheduled_date, schedule_time)
     DO UPDATE SET status = excluded.status, logged_at = CURRENT_TIMESTAMP`).run(reminderId, scheduledDate, input.scheduleTime, input.status);
    return listReminders(userId);
}
export function deleteReminder(userId, reminderId) {
    const res = db.prepare('DELETE FROM medication_reminders WHERE id = ? AND user_id = ?').run(reminderId, userId);
    if (!res.changes)
        throw new AppError(404, 'Medication reminder not found.');
    return listReminders(userId);
}
