import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Check, FileText, Pause, Play, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { api } from '../../services/api';
import { useCart } from '../../context/cartState';
import { shortDate } from '../../utils/format';

export default function DigitalPrescriptionsPage() {
  const navigate = useNavigate();
  const { refreshCart } = useCart();
  const [tab, setTab] = useState('prescriptions');
  const [prescriptions, setPrescriptions] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [newReminder, setNewReminder] = useState({
    medicineName: '',
    dosage: '1 tablet',
    timesText: '08:00, 20:00',
  });

  useEffect(() => {
    let active = true;
    Promise.all([api.digitalPrescriptions.list(), api.reminders.list()])
      .then(([rxRes, remRes]) => {
        if (!active) return;
        setPrescriptions(rxRes.prescriptions || []);
        setReminders(remRes.reminders || []);
        setError('');
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const orderMedicines = async (rxId) => {
    setError('');
    try {
      const res = await api.digitalPrescriptions.order(rxId);
      await refreshCart();
      window.sessionStorage.setItem(
        'shusthobazaar_checkout_draft',
        JSON.stringify({ digitalPrescriptionId: rxId }),
      );
      if (res.skippedItems?.length) {
        setMessage(`Added ${res.addedItems.length} item(s). Skipped: ${res.skippedItems.map((s) => s.medicineName).join(', ')}`);
      }
      navigate('/cart');
    } catch (err) {
      setError(err.message);
    }
  };

  const logDose = async (reminderId, scheduleTime, status) => {
    try {
      const { reminders: updated } = await api.reminders.log(reminderId, { scheduleTime, status });
      setReminders(updated);
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleReminder = async (reminder) => {
    try {
      const { reminders: updated } = await api.reminders.toggle(reminder.id, !reminder.isActive);
      setReminders(updated);
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteReminder = async (id) => {
    try {
      const { reminders: updated } = await api.reminders.remove(id);
      setReminders(updated);
    } catch (err) {
      setError(err.message);
    }
  };

  const createCustomReminder = async (e) => {
    e.preventDefault();
    const scheduleTimes = newReminder.timesText
      .split(',')
      .map((t) => t.trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t));
    if (!scheduleTimes.length) {
      setError('Enter valid HH:MM times separated by commas (e.g. 08:00, 20:00).');
      return;
    }
    try {
      const { reminders: updated } = await api.reminders.create({
        medicineName: newReminder.medicineName,
        dosage: newReminder.dosage,
        scheduleTimes,
      });
      setReminders(updated);
      setNewReminder({ medicineName: '', dosage: '1 tablet', timesText: '08:00, 20:00' });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const pendingDosesCount = reminders
    .filter((r) => r.isDueToday)
    .reduce((sum, r) => sum + r.todaySchedule.filter((s) => s.status === 'pending').length, 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Prescriptions & Care</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Digital Prescriptions & Dose Reminders</h1>
          <p className="mt-1 text-sm text-slate-600">Order medicines directly from doctor prescriptions and track your daily medication doses.</p>
        </div>
        {pendingDosesCount > 0 && (
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-4 py-2 text-xs font-bold text-amber-900">
            <BellRing className="h-4 w-4 text-amber-700" /> {pendingDosesCount} dose(s) scheduled today
          </div>
        )}
      </div>

      <div className="mb-6 flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('prescriptions')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'prescriptions' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
        >
          Digital Prescriptions ({prescriptions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('reminders')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'reminders' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
        >
          Medication Dose Reminders ({reminders.length})
        </button>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      {loading ? (
        <p className="text-sm text-slate-600">Loading…</p>
      ) : tab === 'prescriptions' ? (
        prescriptions.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center">
            <FileText className="mx-auto h-10 w-10 text-teal-700" />
            <h2 className="mt-4 text-xl font-bold text-slate-900">No digital prescriptions yet</h2>
            <p className="mt-2 text-sm text-slate-600">Digital prescriptions issued during doctor consultations appear here for one-click medicine ordering.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {prescriptions.map((rx) => (
              <article key={rx.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800">{rx.id}</span>
                      <span className="text-xs text-slate-500">Issued {shortDate(rx.issuedAt)}</span>
                    </div>
                    <h2 className="mt-2 text-xl font-bold text-slate-900">{rx.diagnosis}</h2>
                    <p className="text-sm text-slate-600">
                      {rx.doctorName} ({rx.doctorSpecialty}) · BMDC: {rx.bmdcRegNo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => orderMedicines(rx.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    <ShoppingCart className="h-4 w-4" /> Order All Medicines
                  </button>
                </div>

                {rx.advice && (
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                    <strong>Doctor Advice:</strong> {rx.advice}
                  </p>
                )}

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                  {rx.items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                      <div>
                        <p className="font-bold text-slate-900">{item.medicineName}</p>
                        <p className="text-xs text-slate-500">
                          {item.dosage} · {item.frequency} · {item.durationDays} days {item.instructions ? `· ${item.instructions}` : ''}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="font-semibold text-slate-800">Qty: {item.quantity}</p>
                        <p className={item.catalogAvailable ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                          {item.catalogAvailable ? `৳${item.catalogPrice} · ${item.sellerName}` : 'Not in marketplace stock'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-6">
          <form onSubmit={createCustomReminder} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-teal-700" /> Add Medication Dose Reminder
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <input required placeholder="Medicine (e.g. Seclo 20mg)" value={newReminder.medicineName} onChange={(e) => setNewReminder({ ...newReminder, medicineName: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input required placeholder="Dosage (e.g. 1 cap)" value={newReminder.dosage} onChange={(e) => setNewReminder({ ...newReminder, dosage: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input required placeholder="Times (08:00, 20:00)" value={newReminder.timesText} onChange={(e) => setNewReminder({ ...newReminder, timesText: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <button type="submit" className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                Add Reminder
              </button>
            </div>
          </form>

          {reminders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No dose reminders yet. Reminders are automatically added when a doctor issues a digital prescription, or you can add one above.
            </div>
          ) : (
            <div className="space-y-4">
              {reminders.map((rem) => (
                <article key={rem.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900">{rem.medicineName}</h3>
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${rem.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                          {rem.isActive ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {rem.dosage} · {rem.startDate} to {rem.endDate}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => toggleReminder(rem)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                        {rem.isActive ? <><Pause className="h-3.5 w-3.5" /> Pause</> : <><Play className="h-3.5 w-3.5" /> Resume</>}
                      </button>
                      <button type="button" onClick={() => deleteReminder(rem.id)} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {rem.isActive && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                      {rem.todaySchedule.map((slot) => (
                        <div key={slot.time} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                          <span className="font-bold text-slate-800">{slot.time}</span>
                          {slot.status === 'taken' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <Check className="h-3.5 w-3.5" /> Taken
                            </span>
                          ) : slot.status === 'skipped' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                              <X className="h-3.5 w-3.5" /> Skipped
                            </span>
                          ) : (
                            <>
                              <button type="button" onClick={() => logDose(rem.id, slot.time, 'taken')} className="rounded-lg bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-700">
                                Mark Taken
                              </button>
                              <button type="button" onClick={() => logDose(rem.id, slot.time, 'skipped')} className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-600">
                                Skip
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
