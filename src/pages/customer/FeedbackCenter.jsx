import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock3, MessageSquareText } from 'lucide-react';
import { api } from '../../services/api';
import ReviewPanel from '../../components/customer/ReviewPanel';

const categories = [
  ['general', 'General'],
  ['order', 'Order'],
  ['product', 'Product'],
  ['seller', 'Pharmacy / Seller'],
  ['doctor', 'Doctor'],
  ['payment', 'Payment'],
  ['delivery', 'Delivery'],
];

function statusLabel(status) {
  return ({ open: 'Submitted', in_review: 'Under review', resolved: 'Resolved', rejected: 'Closed' })[status] || status;
}

export default function FeedbackCenter() {
  const [complaints, setComplaints] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [form, setForm] = useState({ category: 'general', subject: '', description: '', relatedOrderId: '', relatedTargetId: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    const [{ complaints: rows }, { doctors: doctorRows }] = await Promise.all([
      api.complaints.list(),
      api.doctors.list(),
    ]);
    setComplaints(rows);
    setDoctors(doctorRows);
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.complaints.list(), api.doctors.list()])
      .then(([complaintResult, doctorResult]) => {
        if (!active) return;
        setComplaints(complaintResult.complaints);
        setDoctors(doctorResult.doctors);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const targetField = form.category === 'product' ? 'productId'
        : form.category === 'seller' ? 'sellerId'
          : form.category === 'doctor' ? 'doctorId' : null;
      await api.complaints.create({
        category: form.category,
        subject: form.subject,
        description: form.description,
        relatedOrderId: form.relatedOrderId.trim() || undefined,
        ...(targetField && form.relatedTargetId.trim() ? { [targetField]: form.relatedTargetId.trim() } : {}),
      });
      setForm({ category: 'general', subject: '', description: '', relatedOrderId: '', relatedTargetId: '' });
      setNotice('Your complaint has been submitted. You can track its status below.');
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Customer support</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Reviews & complaints</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Share feedback about medicines, pharmacies and doctors, or send a complaint directly to our administration team.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2"><MessageSquareText className="h-5 w-5 text-teal-700" /><h2 className="text-xl font-bold text-slate-900">Submit a complaint</h2></div>
          <form onSubmit={submit} className="mt-5 space-y-4">
            <label className="block text-sm font-medium text-slate-700">Complaint category
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600">
                {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Subject
              <input required minLength={5} maxLength={160} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Briefly describe the issue" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Related order ID <span className="font-normal text-slate-400">(optional)</span>
              <input value={form.relatedOrderId} onChange={(e) => setForm({ ...form, relatedOrderId: e.target.value })} placeholder="e.g. SB-000001" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" />
            </label>
            {['product', 'seller', 'doctor'].includes(form.category) && (
              <label className="block text-sm font-medium text-slate-700">Related {form.category} ID <span className="font-normal text-slate-400">(optional)</span>
                <input value={form.relatedTargetId} onChange={(e) => setForm({ ...form, relatedTargetId: e.target.value })} placeholder={form.category === 'product' ? 'e.g. p001' : form.category === 'seller' ? 'e.g. s001' : 'e.g. d001'} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" />
              </label>
            )}
            <label className="block text-sm font-medium text-slate-700">Details
              <textarea required minLength={10} maxLength={4000} rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Tell us what happened and how we can help…" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" />
            </label>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
            <button disabled={saving} className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">{saving ? 'Submitting…' : 'Submit complaint'}</button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-teal-700" /><h2 className="text-xl font-bold text-slate-900">Your complaints</h2></div>
          {loading ? <p role="status" className="mt-5 text-sm text-slate-500">Loading complaints…</p> : complaints.length ? (
            <div className="mt-5 space-y-3">
              {complaints.map((complaint) => (
                <article key={complaint.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="font-semibold text-slate-900">{complaint.subject}</p><p className="mt-1 text-xs capitalize text-slate-500">{complaint.category} · {complaint.id}</p></div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${complaint.status === 'resolved' ? 'bg-emerald-50 text-emerald-700' : complaint.status === 'rejected' ? 'bg-rose-50 text-rose-700' : complaint.status === 'in_review' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>{statusLabel(complaint.status)}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{complaint.description}</p>
                  <p className="mt-2 text-xs text-slate-400">Submitted {new Date(complaint.createdAt).toLocaleString()}</p>
                  {complaint.adminResolution && <div className="mt-3 rounded-lg bg-teal-50 p-3"><p className="text-xs font-bold text-teal-800">Admin response</p><p className="mt-1 text-sm text-teal-900">{complaint.adminResolution}</p></div>}
                </article>
              ))}
            </div>
          ) : <div className="mt-5 rounded-xl bg-slate-50 p-8 text-center"><Clock3 className="mx-auto h-8 w-8 text-slate-400" /><p className="mt-2 text-sm text-slate-600">You haven't submitted any complaints.</p></div>}
        </section>
      </div>

      <section className="mt-10">
        <div className="mb-4"><h2 className="text-2xl font-bold text-slate-900">Rate our doctors</h2><p className="mt-1 text-sm text-slate-600">Ratings are available for verified doctor profiles.</p></div>
        {doctors.length ? <div className="grid gap-5 lg:grid-cols-2">{doctors.map((doctor) => (
          <div key={doctor.id} className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="font-bold text-slate-900">{doctor.name}</p><p className="mt-1 text-sm text-slate-600">{doctor.specialty}{doctor.degree ? ` · ${doctor.degree}` : ''} · {doctor.experienceYears} years experience</p></div>
            <ReviewPanel targetType="doctor" targetId={doctor.id} title={`Reviews for ${doctor.name}`} />
          </div>
        ))}</div> : <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No approved doctor profiles are currently available.</p>}
      </section>
      <p className="mt-8 text-sm text-slate-500"><CheckCircle2 className="mr-1 inline h-4 w-4 text-teal-700" /> Complaints are visible only to you and authorised administrators. <Link to="/orders" className="font-semibold text-teal-700 hover:underline">View your orders</Link>.</p>
    </main>
  );
}
