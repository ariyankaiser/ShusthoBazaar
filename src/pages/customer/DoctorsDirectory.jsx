import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, Calendar, Clock, Moon, Search, Stethoscope } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';

function nextMatchingDate(weekday) {
  const now = new Date();
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    if (candidate.getUTCDay() === weekday) {
      return candidate.toISOString().slice(0, 10);
    }
  }
  return now.toISOString().slice(0, 10);
}

export default function DoctorsDirectory() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [period, setPeriod] = useState('');
  const [afterHoursOnly, setAfterHoursOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [bookingDoctor, setBookingDoctor] = useState(null);
  const [bookedSlots, setBookedSlots] = useState([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [slotDate, setSlotDate] = useState('');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');

  useEffect(() => {
    let active = true;
    api.doctors.list({
      q: q.trim(),
      specialty,
      period,
      afterHours: afterHoursOnly ? 'true' : '',
    })
      .then((res) => {
        if (!active) return;
        setDoctors(res.doctors || []);
        setSpecialties(res.specialties || []);
        setError('');
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [q, specialty, period, afterHoursOnly]);

  const openBooking = async (doctor) => {
    if (!user) {
      navigate('/login');
      return;
    }
    setBookingError('');
    setChiefComplaint('');
    setBookingDoctor(doctor);
    const firstSlot = doctor.availability?.[0];
    setSelectedSlotId(firstSlot?.id || '');
    setSlotDate(firstSlot ? nextMatchingDate(firstSlot.weekday) : '');
    try {
      const detail = await api.doctors.detail(doctor.id);
      setBookedSlots(detail.bookedSlots || []);
    } catch {
      setBookedSlots([]);
    }
  };

  const activeSlot = useMemo(
    () => bookingDoctor?.availability?.find((s) => s.id === selectedSlotId),
    [bookingDoctor, selectedSlotId],
  );

  const isSlotTaken = useMemo(() => {
    if (!activeSlot || !slotDate) return false;
    return bookedSlots.some((b) => b.slotDate === slotDate && b.startTime === activeSlot.startTime);
  }, [activeSlot, bookedSlots, slotDate]);

  const handleBook = async (e) => {
    e.preventDefault();
    if (!bookingDoctor || !selectedSlotId || !slotDate) return;
    setBookingBusy(true);
    setBookingError('');
    try {
      const { appointment } = await api.appointments.book({
        doctorId: bookingDoctor.id,
        availabilityId: selectedSlotId,
        slotDate,
        chiefComplaint,
      });
      setBookingDoctor(null);
      navigate(`/consultations/${appointment.id}`);
    } catch (err) {
      setBookingError(err.message);
    } finally {
      setBookingBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="rounded-3xl bg-gradient-to-r from-teal-900 to-emerald-800 p-8 text-white shadow-md mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-teal-100 mb-3">
          <BadgeCheck className="h-4 w-4 text-teal-300" /> BMDC-Verified Doctors · Including After-Hours
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Online Doctor Consultation</h1>
        <p className="mt-2 max-w-2xl text-sm text-teal-100">
          Search verified physicians by specialty and availability, book a time slot (including late-evening after-hours), consult via chat or video link, and receive digital prescriptions.
        </p>
      </div>

      <div className="mb-8 grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-4">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            placeholder="Search doctor, degree, or specialty..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <option value="">All Specialties</option>
          {specialties.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <option value="">Any Time Period</option>
          <option value="morning">Morning</option>
          <option value="afternoon">Afternoon</option>
          <option value="after_hours">After-Hours (Evening/Night)</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={afterHoursOnly} onChange={(e) => setAfterHoursOnly(e.target.checked)} className="accent-teal-700" />
          <Moon className="h-4 w-4 text-indigo-600" /> After-Hours Available
        </label>
      </div>

      {error && <p role="alert" className="mb-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-600">Loading verified doctors…</p>
      ) : doctors.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">
          No verified doctors match your search filters.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => (
            <article key={doc.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                    <Stethoscope className="h-6 w-6" />
                  </div>
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                      <BadgeCheck className="h-3 w-3" /> {doc.bmdcRegNo}
                    </span>
                    {doc.hasAfterHours && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">
                        <Moon className="h-3 w-3" /> After-Hours
                      </span>
                    )}
                  </div>
                </div>

                <h2 className="mt-4 text-xl font-bold text-slate-900">{doc.name}</h2>
                <p className="text-sm font-semibold text-teal-700">{doc.specialty}</p>
                <p className="mt-0.5 text-xs text-slate-500">{doc.degree}</p>
                {doc.bio && <p className="mt-3 text-sm text-slate-600 leading-relaxed">{doc.bio}</p>}

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Available Slots</p>
                  {doc.availability?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {doc.availability.slice(0, 4).map((slot) => (
                        <span key={slot.id} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                          {slot.weekdayName.slice(0, 3)} {slot.startTime}–{slot.endTime}
                        </span>
                      ))}
                      {doc.availability.length > 4 && (
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500">
                          +{doc.availability.length - 4} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">No slots listed yet</p>
                  )}
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                <div>
                  <p className="text-[11px] text-slate-500">Consultation Fee</p>
                  <p className="text-lg font-extrabold text-slate-900">৳{doc.consultationFee}</p>
                </div>
                <button
                  type="button"
                  disabled={!doc.availability?.length || (user && user.role !== 'customer')}
                  onClick={() => openBooking(doc)}
                  className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Book Slot
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {bookingDoctor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-bold text-slate-900">Book Consultation · {bookingDoctor.name}</h2>
            <p className="text-sm text-slate-500">{bookingDoctor.specialty} · {bookingDoctor.degree} · ৳{bookingDoctor.consultationFee}</p>

            <form onSubmit={handleBook} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">1. Choose Weekly Slot</label>
                <div className="grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2">
                  {bookingDoctor.availability.map((slot) => (
                    <button
                      type="button"
                      key={slot.id}
                      onClick={() => {
                        setSelectedSlotId(slot.id);
                        setSlotDate(nextMatchingDate(slot.weekday));
                      }}
                      className={`rounded-xl border p-2.5 text-left text-xs transition ${
                        selectedSlotId === slot.id
                          ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-100'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="font-bold text-slate-900 flex items-center justify-between">
                        <span>{slot.weekdayName}</span>
                        {slot.period === 'after_hours' && <Moon className="h-3 w-3 text-indigo-600" />}
                      </p>
                      <p className="mt-0.5 text-slate-600 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {slot.startTime} – {slot.endTime}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">2. Appointment Date (matches {activeSlot?.weekdayName})</span>
                <div className="relative">
                  <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="date"
                    required
                    value={slotDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setSlotDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm"
                  />
                </div>
                {isSlotTaken && (
                  <p className="mt-1 text-xs font-semibold text-rose-600">This date & time slot is already booked. Pick another date or slot.</p>
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">3. Symptoms / Chief Complaint</span>
                <textarea
                  rows={2}
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="Briefly describe your symptoms or question for the doctor..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </label>

              {bookingError && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{bookingError}</p>}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setBookingDoctor(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={bookingBusy || isSlotTaken} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50">
                  {bookingBusy ? 'Booking…' : 'Confirm Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
