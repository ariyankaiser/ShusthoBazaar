import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, FileText, MapPin, Radio, Send } from 'lucide-react';
import { useAuth } from '../../context/authState';
import { api } from '../../services/api';
import StorePicker from '../../components/seller/StorePicker';
import { shortDate, taka } from '../../utils/format';

const statusStyles = {
  open: 'bg-amber-100 text-amber-800',
  accepted: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
};

export default function SellerBroadcasts() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const [sellerId, setSellerId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [broadcasts, setBroadcasts] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadInbox = useCallback(async () => {
    const params = {};
    if (isAdmin && sellerId) params.sellerId = sellerId;
    if (statusFilter) params.status = statusFilter;
    const res = await api.broadcasts.sellerInbox(params);
    setBroadcasts(res.broadcasts || []);
  }, [isAdmin, sellerId, statusFilter]);

  useEffect(() => {
    let active = true;
    const params = {};
    if (isAdmin && sellerId) params.sellerId = sellerId;
    if (statusFilter) params.status = statusFilter;
    api.broadcasts
      .sellerInbox(params)
      .then((res) => {
        if (!active) return;
        setBroadcasts(res.broadcasts || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, sellerId, statusFilter]);

  const getDraft = (b) =>
    drafts[b.id] || {
      availability: b.myQuote?.status === 'unavailable' ? 'unavailable' : 'in_stock',
      quotedTotal: b.myQuote?.quotedTotal ? String(b.myQuote.quotedTotal) : '',
      deliveryEtaMins: b.myQuote?.deliveryEtaMins ? String(b.myQuote.deliveryEtaMins) : '35',
      notes: b.myQuote?.notes || '',
    };

  const setDraftField = (b, field, value) => {
    const current = getDraft(b);
    setDrafts((prev) => ({
      ...prev,
      [b.id]: { ...current, [field]: value },
    }));
  };

  const handleSubmitQuote = async (event, b) => {
    event.preventDefault();
    if (isAdmin && !sellerId) {
      setError('Pick a specific pharmacy in the store dropdown before submitting a quote.');
      return;
    }
    const draft = getDraft(b);
    setSavingId(b.id);
    setError('');
    setSuccessMsg('');
    try {
      await api.broadcasts.submitQuote(b.id, {
        ...(isAdmin && sellerId ? { sellerId } : {}),
        availability: draft.availability,
        quotedTotal: draft.availability === 'in_stock' ? Number(draft.quotedTotal) : 0,
        deliveryEtaMins: Number(draft.deliveryEtaMins || 45),
        notes: draft.notes,
      });
      setSuccessMsg(`Quote sent for ${b.id}.`);
      await loadInbox();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-teal-700">Nearby Requests</p>
          <h1 className="text-3xl font-bold text-slate-900">Urgent Prescription Broadcasts</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin ? 'Respond on behalf of a selected pharmacy or monitor all urgent broadcasts.' : user.storeName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && <StorePicker value={sellerId} onChange={setSellerId} />}
          <select
            aria-label="Filter broadcasts by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:border-teal-600"
          >
            <option value="">All broadcasts</option>
            <option value="open">Open</option>
            <option value="accepted">Accepted</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {successMsg && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{successMsg}</p>}

      {broadcasts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <Radio className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">No urgent broadcasts in range</h2>
          <p className="mt-1 text-sm text-slate-500">
            When nearby customers broadcast an urgent medicine list or prescription, it appears here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {broadcasts.map((b) => {
            const draft = getDraft(b);
            const canQuote = b.status === 'open' && (!isAdmin || Boolean(sellerId));
            return (
              <article key={b.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">{b.id}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusStyles[b.status] || 'bg-slate-100 text-slate-700'}`}>
                        {b.status}
                      </span>
                      {b.urgencyLevel === 'emergency' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3" /> Emergency
                        </span>
                      )}
                      {b.distanceKm !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                          <MapPin className="h-3 w-3" /> {b.distanceKm} km from store
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-base font-semibold text-slate-900">{b.medicineNotes}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Customer: {b.customerName || 'Customer'} • {shortDate(b.createdAt)} • {b.targetCount} pharmacies notified
                    </p>
                  </div>

                  {b.prescription && (
                    <a
                      href={b.prescription.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      <FileText className="h-4 w-4" /> Inspect Prescription ({b.prescription.fileName})
                    </a>
                  )}
                </div>

                {b.myQuote && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <span className="font-bold">Your response ({b.myQuote.status}):</span>{' '}
                    {b.myQuote.status !== 'unavailable'
                      ? `${taka(b.myQuote.quotedTotal)} • ETA ${b.myQuote.deliveryEtaMins} mins${b.myQuote.notes ? ` • ${b.myQuote.notes}` : ''}`
                      : `Unavailable${b.myQuote.notes ? ` • ${b.myQuote.notes}` : ''}`}
                  </div>
                )}

                {canQuote ? (
                  <form onSubmit={(e) => handleSubmitQuote(e, b)} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-12 md:items-end">
                    <div className="md:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600">Stock Availability</label>
                      <select
                        value={draft.availability}
                        onChange={(e) => setDraftField(b, 'availability', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
                      >
                        <option value="in_stock">In Stock — Send Price Quote</option>
                        <option value="unavailable">Out of Stock / Unavailable</option>
                      </select>
                    </div>

                    {draft.availability === 'in_stock' && (
                      <>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600">Total Price (৳)</label>
                          <input
                            type="number"
                            min="1"
                            step="0.01"
                            required
                            value={draft.quotedTotal}
                            onChange={(e) => setDraftField(b, 'quotedTotal', e.target.value)}
                            placeholder="e.g. 350"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="flex items-center gap-1 text-xs font-semibold text-slate-600">
                            <Clock className="h-3 w-3" /> ETA (mins)
                          </label>
                          <input
                            type="number"
                            min="5"
                            max="360"
                            required
                            value={draft.deliveryEtaMins}
                            onChange={(e) => setDraftField(b, 'deliveryEtaMins', e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600"
                          />
                        </div>
                      </>
                    )}

                    <div className={draft.availability === 'in_stock' ? 'md:col-span-3' : 'md:col-span-7'}>
                      <label className="block text-xs font-semibold text-slate-600">Notes for Customer</label>
                      <input
                        type="text"
                        value={draft.notes}
                        onChange={(e) => setDraftField(b, 'notes', e.target.value)}
                        placeholder="e.g. All tablets sealed, rider ready"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <button
                        type="submit"
                        disabled={savingId === b.id}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {savingId === b.id ? 'Sending…' : b.myQuote ? 'Update Quote' : 'Send Quote'}
                      </button>
                    </div>
                  </form>
                ) : isAdmin && !sellerId && b.status === 'open' ? (
                  <p className="mt-3 text-xs text-slate-500">
                    Select a pharmacy in the store dropdown above to reply with a quote ({b.quotes?.length || 0} quotes submitted so far).
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
