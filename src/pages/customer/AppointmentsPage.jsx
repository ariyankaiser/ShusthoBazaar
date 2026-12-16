import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MessageSquare, Stethoscope, Video, XCircle } from 'lucide-react';
import { api } from '../../services/api';

const statusStyles = {
  booked: 'bg-amber-100 text-amber-800',
  in_progress: 'bg-sky-100 text-sky-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
};

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    api.appointments.list()
      .then(({ appointments: rows }) => setAppointments(rows))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const cancelAppt = async (id) => {
    try {
      await api.appointments.updateStatus(id, 'cancelled');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Telehealth</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">My Doctor Appointments</h1>
          <p className="mt-1 text-sm text-slate-600">Join live consultation chat/video rooms and view issued digital prescriptions.</p>
        </div>
        <Link to="/doctors" className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">
          <Stethoscope className="h-4 w-4" /> Find a Doctor
        </Link>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-600">Loading appointments…</p>
      ) : appointments.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center">
          <Stethoscope className="mx-auto h-10 w-10 text-teal-700" />
          <h2 className="mt-4 text-xl font-bold text-slate-900">No appointments yet</h2>
          <p className="mt-2 text-sm text-slate-600">Browse BMDC-verified doctors and book a morning, afternoon, or after-hours consultation.</p>
          <Link to="/doctors" className="mt-5 inline-flex rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white">Browse Doctors</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {appointments.map((appt) => (
            <article key={appt.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-slate-900">{appt.doctorName}</h2>
                    <span className="text-xs text-slate-500">({appt.doctorSpecialty})</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusStyles[appt.status] || 'bg-slate-100'}`}>
                      {appt.status.replace('_', ' ')}
                    </span>
                    {appt.digitalPrescriptionId && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        Digital Rx: {appt.digitalPrescriptionId}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-600">
                    <Calendar className="h-4 w-4 text-teal-700" />
                    {appt.slotDate} · {appt.startTime}–{appt.endTime} · Fee: ৳{appt.fee}
                  </p>
                  {appt.chiefComplaint && (
                    <p className="mt-1 text-xs text-slate-500">Complaint: {appt.chiefComplaint}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {appt.meetingLink && appt.status !== 'cancelled' && (
                    <a href={appt.meetingLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Video className="h-3.5 w-3.5" /> Video/Voice Call
                    </a>
                  )}
                  <Link to={`/consultations/${appt.id}`} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
                    <MessageSquare className="h-3.5 w-3.5" /> Open Consultation
                  </Link>
                  {appt.status === 'booked' && (
                    <button type="button" onClick={() => cancelAppt(appt.id)} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
