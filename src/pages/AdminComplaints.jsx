import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MessageSquareWarning, Star } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/authState';
import { useNavigate } from 'react-router-dom';

const statusOptions = [
  ['open', 'Submitted'],
  ['in_review', 'Under review'],
  ['resolved', 'Resolved'],
  ['rejected', 'Rejected / Closed'],
];

export default function AdminComplaints() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('complaints');
  const [complaints, setComplaints] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');

  const refresh = async () => {
    const [complaintResult, reviewResult] = await Promise.all([api.complaints.list(), api.reviews.all()]);
    setComplaints(complaintResult.complaints);
    setReviews(reviewResult.reviews);
    setDrafts((current) => {
      const next = { ...current };
      for (const item of complaintResult.complaints) {
        next[item.id] ||= { status: item.status, adminResolution: item.adminResolution || '' };
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.complaints.list(), api.reviews.all()])
      .then(([complaintResult, reviewResult]) => {
        if (!active) return;
        setComplaints(complaintResult.complaints);
        setReviews(reviewResult.reviews);
        setDrafts((current) => {
          const next = { ...current };
          for (const item of complaintResult.complaints) {
            next[item.id] ||= { status: item.status, adminResolution: item.adminResolution || '' };
          }
          return next;
        });
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateComplaint = async (item) => {
    const draft = drafts[item.id];
    setSavingId(item.id);
    setError('');
    try {
      await api.complaints.update(item.id, draft);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId('');
    }
  };

  const toggleReview = async (review) => {
    setSavingId(review.id);
    setError('');
    try {
      await api.reviews.moderate(review.id, !review.visible);
      const result = await api.reviews.all();
      setReviews(result.reviews);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId('');
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><Link to="/admin" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"><ArrowLeft className="h-4 w-4" /> Admin workspace</Link><p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-teal-700">F6 · Marketplace core</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Reviews & complaints</h1><p className="mt-1 text-sm text-slate-500">Signed in as {user?.name} · Admin moderation and resolution</p></div>
          <button onClick={() => { logout(); navigate('/login', { replace: true }); }} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Sign out</button>
        </div>

        <div className="mt-7 flex flex-wrap gap-2">
          <button onClick={() => setTab('complaints')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === 'complaints' ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}><MessageSquareWarning className="mr-2 inline h-4 w-4" />Complaints ({complaints.length})</button>
          <button onClick={() => setTab('reviews')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === 'reviews' ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}><Star className="mr-2 inline h-4 w-4" />Review moderation ({reviews.length})</button>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        {loading ? <p role="status" className="mt-8 rounded-xl bg-white p-8 text-center text-sm text-slate-500">Loading administration data…</p> : (
          <>
            {tab === 'complaints' && <section className="mt-5 space-y-4">
              {complaints.length ? complaints.map((item) => {
                const draft = drafts[item.id] || { status: item.status, adminResolution: item.adminResolution || '' };
                return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">{item.subject}</h2><p className="mt-1 text-xs text-slate-500">{item.id} · {item.category} · {item.customer.name} ({item.customer.email})</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold capitalize text-amber-800">{item.status.replace('_', ' ')}</span></div>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.description}</p>
                  {(item.related.orderId || item.related.productId || item.related.sellerId || item.related.doctorId) && (
                    <p className="mt-2 text-xs text-slate-500">
                      Related: {[item.related.orderId, item.related.productId, item.related.sellerId, item.related.doctorId].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="mt-5 grid gap-3 md:grid-cols-[220px_1fr]">
                    <label className="text-xs font-semibold text-slate-600">Status<select value={draft.status} onChange={(e) => setDrafts({ ...drafts, [item.id]: { ...draft, status: e.target.value } })} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                    <label className="text-xs font-semibold text-slate-600">Admin resolution / response<textarea rows={2} value={draft.adminResolution} onChange={(e) => setDrafts({ ...drafts, [item.id]: { ...draft, adminResolution: e.target.value } })} placeholder="Write the action taken or explain the resolution…" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800" /></label>
                  </div>
                  <div className="mt-3 flex justify-end"><button disabled={savingId === item.id || draft.adminResolution.trim().length < 3} onClick={() => updateComplaint(item)} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{savingId === item.id ? 'Saving…' : 'Save resolution'}</button></div>
                </article>;
              }) : <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">There are no complaints to review.</p>}
            </section>}

            {tab === 'reviews' && <section className="mt-5 space-y-3">
              {reviews.length ? reviews.map((review) => <article key={review.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-slate-900">{review.target.name}</p><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">{review.target.type}</span><span className="text-xs text-amber-600">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>{review.verified && <span className="text-[11px] text-emerald-700">Verified purchase</span>}</div><p className="mt-1 text-sm text-slate-600">{review.comment}</p><p className="mt-1 text-xs text-slate-400">By {review.customer.name} · {new Date(review.createdAt).toLocaleDateString()}</p></div>
                <button disabled={savingId === review.id} onClick={() => toggleReview(review)} className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold ${review.visible ? 'border border-rose-200 text-rose-700 hover:bg-rose-50' : 'bg-teal-700 text-white hover:bg-teal-800'}`}>{review.visible ? 'Hide review' : 'Restore review'}</button>
              </article>) : <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No reviews have been submitted.</p>}
            </section>}

          </>
        )}
      </div>
    </main>
  );
}
