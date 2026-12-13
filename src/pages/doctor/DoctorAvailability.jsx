import { useEffect, useState } from 'react';
import { CalendarClock, Moon, Plus, Trash2 } from 'lucide-react';
import { api } from '../../services/api';

const WEEKDAYS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

const PERIOD_DEFAULTS = {
  morning: { startTime: '09:00', endTime: '12:00', label: 'Morning' },
  afternoon: { startTime: '14:00', endTime: '17:00', label: 'Afternoon' },
  after_hours: { startTime: '20:00', endTime: '23:00', label: 'After-Hours (Evening/Night)' },
};

export default function DoctorAvailability() {
  const [doctor, setDoctor] = useState(null);
  const [form, setForm] = useState({
    weekday: 0,
    period: 'after_hours',
    startTime: '20:00',
    endTime: '23:00',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.doctors.me()
      .then(({ doctor: profile }) => setDoctor(profile))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handlePeriodChange = (period) => {
    const preset = PERIOD_DEFAULTS[period];
    setForm((prev) => ({
      ...prev,
      period,
      startTime: preset.startTime,
      endTime: preset.endTime,
    }));
  };

  const addSlot = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { doctor: updated } = await api.doctors.addAvailability(form);
      setDoctor(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeSlot = async (slotId) => {
    setError('');
    try {
      const { doctor: updated } = await api.doctors.removeAvailability(slotId);
      setDoctor(updated);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <p className="text-sm text-slate-600">Loading availability…</p>;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Weekly Schedule</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Availability & After-Hours Slots</h1>
        <p className="mt-1 text-sm text-slate-500">Set your available consultation time slots across morning, afternoon, and after-hours night windows.</p>
      </div>

      <form onSubmit={addSlot} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="font-bold text-slate-900 flex items-center gap-2">
          <Plus className="h-4 w-4 text-teal-700" /> Add Availability Slot
        </h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Weekday</span>
            <select
              value={form.weekday}
              onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {WEEKDAYS.map((w) => (
                <option key={w.value} value={w.value}>{w.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Session Period</span>
            <select
              value={form.period}
              onChange={(e) => handlePeriodChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="after_hours">After-Hours (Night)</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Start Time</span>
            <input type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">End Time</span>
            <input type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
        </div>
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
          <CalendarClock className="h-4 w-4" /> {saving ? 'Adding…' : 'Add Time Slot'}
        </button>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="font-bold text-slate-900">Your Active Time Slots ({doctor?.availability?.length || 0})</h2>
        {!doctor?.availability?.length ? (
          <p className="mt-4 text-sm text-slate-500">No slots configured yet. Add a slot above so patients can book consultations.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {doctor.availability.map((slot) => (
              <div key={slot.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{slot.weekdayName}</span>
                    {slot.period === 'after_hours' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                        <Moon className="h-3 w-3" /> After-Hours
                      </span>
                    )}
                    {slot.period !== 'after_hours' && (
                      <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                        {slot.periodLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{slot.startTime} – {slot.endTime}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removeSlot(slot.id)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-rose-600"
                  title="Remove slot"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
