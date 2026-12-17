import { useEffect, useState } from 'react';
import { Star, BadgeCheck, Pencil, Trash2, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';

function Stars({ value, interactive = false, onChange }) {
  return (
    <div className="flex items-center gap-1" role={interactive ? 'radiogroup' : 'img'} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={!interactive}
          onClick={() => onChange?.(star)}
          aria-label={`${star} star${star === 1 ? '' : 's'}`}
          aria-checked={interactive ? value === star : undefined}
          role={interactive ? 'radio' : undefined}
          className={`${interactive ? 'cursor-pointer' : 'cursor-default'} ${star <= value ? 'text-amber-400' : 'text-slate-200'}`}
        >
          <Star className="h-5 w-5" fill={star <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}

export default function ReviewPanel({ targetType, targetId, title }) {
  const { user } = useAuth();
  const [data, setData] = useState({ reviews: [], summary: { average: 0, count: 0, distribution: {} } });
  const [myReview, setMyReview] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const [result, mine] = await Promise.all([
        api.reviews.list(targetType, targetId),
        user?.role === 'customer' ? api.reviews.mine().catch(() => ({ reviews: [] })) : Promise.resolve({ reviews: [] }),
      ]);
      setData(result);
      const own = mine.reviews.find((review) => review.target.type === targetType && review.target.id === targetId);
      setMyReview(own || null);
      if (own && !editing) {
        setRating(own.rating);
        setComment(own.comment);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.reviews.list(targetType, targetId),
      user?.role === 'customer' ? api.reviews.mine().catch(() => ({ reviews: [] })) : Promise.resolve({ reviews: [] }),
    ]).then(([result, mine]) => {
      if (!active) return;
      setData(result);
      const own = mine.reviews.find((review) => review.target.type === targetType && review.target.id === targetId);
      setMyReview(own || null);
      if (own) {
        setRating(own.rating);
        setComment(own.comment);
      }
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [targetType, targetId, user?.role]);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editing && myReview) {
        await api.reviews.update(myReview.id, { rating, comment });
        setNotice('Your review has been updated.');
      } else {
        await api.reviews.create({ targetType, targetId, rating, comment });
        setNotice('Thank you. Your review has been submitted.');
      }
      setEditing(false);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!myReview || !window.confirm('Delete your review?')) return;
    setSaving(true);
    setError('');
    try {
      await api.reviews.remove(myReview.id);
      setMyReview(null);
      setRating(5);
      setComment('');
      setNotice('Your review has been deleted.');
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-700">Community feedback</p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">{title || 'Reviews & ratings'}</h2>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-2">
            <span className="text-2xl font-bold text-slate-900">{Number(data.summary.average || 0).toFixed(1)}</span>
            <Stars value={Math.round(data.summary.average || 0)} />
          </div>
          <p className="text-xs text-slate-500">{data.summary.count} review{data.summary.count === 1 ? '' : 's'}</p>
        </div>
      </div>

      {user?.role === 'customer' ? (
        <form onSubmit={submit} className="mt-5 rounded-xl bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-900">{editing ? 'Edit your review' : myReview ? 'Your review' : 'Share your experience'}</h3>
            <Stars value={rating} interactive={!myReview || editing} onChange={setRating} />
          </div>
          <textarea
            value={comment}
            readOnly={Boolean(myReview) && !editing}
            onChange={(event) => setComment(event.target.value)}
            rows={3}
            minLength={3}
            maxLength={2000}
            placeholder="What did you think? Share helpful details…"
            className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            required
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Your rating must be between 1 and 5 stars.</p>
            <div className="flex gap-2">
              {editing && <button type="button" onClick={() => { setEditing(false); setRating(myReview.rating); setComment(myReview.comment); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>}
              {myReview && !editing && (
                <>
                  <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                  <button type="button" disabled={saving} onClick={remove} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                </>
              )}
              {(!myReview || editing) && <button disabled={saving} type="submit" className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"><Send className="h-3.5 w-3.5" /> {saving ? 'Saving…' : editing ? 'Save changes' : 'Submit review'}</button>}
            </div>
          </div>
        </form>
      ) : !user ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600"> <Link to="/login" className="font-semibold text-teal-700 hover:underline">Sign in</Link> as a customer to leave a review.</p>
      ) : (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Only customer accounts can submit reviews.</p>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}

      <div className="mt-5 space-y-4">
        {loading ? <p role="status" className="text-sm text-slate-500">Loading reviews…</p> : data.reviews.length ? data.reviews.map((review) => (
          <article key={review.id} className="border-t border-slate-100 pt-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{review.customer.name}</p>
                <div className="mt-1 flex items-center gap-2"><Stars value={review.rating} /> {review.verified && <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" /> Verified purchase</span>}</div>
              </div>
              <time className="text-xs text-slate-400">{new Date(review.createdAt).toLocaleDateString()}</time>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{review.comment}</p>
          </article>
        )) : <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">No reviews yet. Be the first to share your experience.</p>}
      </div>
    </section>
  );
}
