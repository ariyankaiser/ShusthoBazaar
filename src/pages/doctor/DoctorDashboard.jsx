import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock3, ShieldCheck } from 'lucide-react';
import { api } from '../../services/api';

const statusBadge = {
  approved: { label: 'Verified (BMDC Approved)', style: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: CheckCircle2 },
  pending: { label: 'Pending Admin BMDC Verification', style: 'bg-amber-50 border-amber-200 text-amber-900', icon: Clock3 },
  rejected: { label: 'Verification Rejected', style: 'bg-rose-50 border-rose-200 text-rose-900', icon: AlertCircle },
};

export default function DoctorDashboard() {
  const [doctor, setDoctor] = useState(null);
  const [form, setForm] = useState({ specialty: '', degree: '', bmdcRegNo: '', consultationFee: 500, phone: '', bio: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.doctors.me()
      .then(({ doctor: profile }) => {
        setDoctor(profile);
        setForm({
          specialty: profile.specialty || '',
          degree: profile.degree || '',
          bmdcRegNo: profile.bmdcRegNo || '',
          consultationFee: profile.consultationFee ?? 500,
          phone: profile.phone || '',
          bio: profile.bio || '',
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const { doctor: updated } = await api.doctors.updateMe(form);
      setDoctor(updated);
      setMessage('Doctor profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-sm text-slate-600">Loading doctor profile…</p>;
  if (!doctor) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error || 'Doctor profile unavailable.'}</p>;

  const badge = statusBadge[doctor.status] || statusBadge.pending;
  const BadgeIcon = badge.icon;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Credentials & Profile</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">{doctor.name}</h1>
        <p className="mt-1 text-sm text-slate-500">Manage your BMDC credentials, degree, consultation fee, and telehealth bio.</p>
      </div>

      <div className={`rounded-2xl border p-5 ${badge.style}`}>
        <div className="flex items-start gap-3">
          <BadgeIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">{badge.label}</p>
            <p className="mt-1 text-sm">
              BMDC Reg No: <strong>{doctor.bmdcRegNo}</strong> · Degree: <strong>{doctor.degree}</strong>
            </p>
            {doctor.status === 'rejected' && doctor.rejectionReason && (
              <p className="mt-2 text-sm font-medium">Reason: {doctor.rejectionReason} — update your credentials below to resubmit.</p>
            )}
            {doctor.status === 'pending' && (
              <p className="mt-1 text-xs opacity-90">Once an administrator verifies your BMDC registration, patients can search and book your slots.</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link to="/doctor/availability" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-teal-300">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Schedule</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{doctor.availability?.length || 0} active slots</p>
          <p className="mt-1 text-xs text-slate-500">Set morning, afternoon, and after-hours slots →</p>
        </Link>
        <Link to="/doctor/appointments" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-teal-300">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Consultations</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">৳{doctor.consultationFee} / visit</p>
          <p className="mt-1 text-xs text-slate-500">Open booked consultations & issue digital Rx →</p>
        </Link>
      </div>

      <form onSubmit={saveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <ShieldCheck className="h-5 w-5 text-teal-700" />
          <h2 className="text-lg font-bold text-slate-900">Doctor Credentials & Details</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Specialty</span>
            <input required value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Degree / Qualifications</span>
            <input required value={form.degree} onChange={(e) => setForm({ ...form, degree: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">BMDC Registration Number</span>
            <input required value={form.bmdcRegNo} onChange={(e) => setForm({ ...form, bmdcRegNo: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Consultation Fee (BDT)</span>
            <input required type="number" min={0} value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Phone</span>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Clinical Bio</span>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
        </div>
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {message && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
        <button type="submit" disabled={saving} className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
}
