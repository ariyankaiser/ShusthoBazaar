import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MessageSquare, Video } from 'lucide-react';
import { api } from '../../services/api';

const statusStyles = {
  booked: 'bg-amber-100 text-amber-800',
  in_progress: 'bg-sky-100 text-sky-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
};

export default function DoctorAppointments() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.appointments.list()
      .then(({ appointments: rows }) => setAppointments(rows))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Teleconsultation Queue</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Patient Appointments</h1>
        <p className="mt-1 text-sm text-slate-500">Join consultation chat/video rooms, write medical notes, and issue digital prescriptions.</p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading && <p className="text-sm text-slate-600">Loading appointments…</p>}

      {!loading && appointments.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No patient appointments booked yet.
        </div>
      )}

      <div className="space-y-4">
        {appointments.map((appt) => (
          <article key={appt.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-slate-900">{appt.patientName}</h2>
                  <span className="text-xs text-slate-400">{appt.id}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusStyles[appt.status] || 'bg-slate-100'}`}>
                    {appt.status.replace('_', ' ')}
                  </span>
                  {appt.digitalPrescriptionId && (
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[10px] font-bold text-teal-800">
                      Rx Issued ({appt.digitalPrescriptionId})
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-600 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-teal-700" />
                  {appt.slotDate} · {appt.startTime}–{appt.endTime} ({appt.period.replace('_', ' ')})
                </p>
                {appt.chiefComplaint && (
                  <p className="mt-2 text-xs text-slate-600"><strong>Complaint:</strong> {appt.chiefComplaint}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {appt.meetingLink && (
                  <a href={appt.meetingLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Video className="h-3.5 w-3.5" /> Video Link
                  </a>
                )}
                <Link to={`/consultations/${appt.id}`} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
                  <MessageSquare className="h-3.5 w-3.5" /> Open Consultation Room
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
