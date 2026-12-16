import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Navigation,
  Radio,
  Send,
  Store,
  XCircle,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import { useAddresses } from '../../context/addressState';
import PrescriptionUploader from '../../components/prescription/PrescriptionUploader';
import { shortDate, taka } from '../../utils/format';

const AREA_PRESETS = [
  { id: 'dhanmondi', label: 'Dhanmondi 27, Dhaka', lat: 23.7465, lng: 90.3760 },
  { id: 'farmgate', label: 'Farmgate, Dhaka', lat: 23.7561, lng: 90.3872 },
  { id: 'mirpur10', label: 'Mirpur 10, Dhaka', lat: 23.8069, lng: 90.3687 },
  { id: 'gulshan2', label: 'Gulshan 2, Dhaka', lat: 23.7925, lng: 90.4078 },
];

const broadcastBadge = {
  open: 'bg-amber-100 text-amber-800',
  accepted: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
};

const quoteBadge = {
  quoted: 'bg-sky-100 text-sky-800',
  accepted: 'bg-emerald-100 text-emerald-800',
  declined: 'bg-slate-100 text-slate-600',
  unavailable: 'bg-rose-100 text-rose-700',
};

export default function UrgentBroadcast() {
  const { user } = useAuth();
  const { addresses } = useAddresses();

  const [broadcasts, setBroadcasts] = useState([]);
  const [savedPrescriptions, setSavedPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [medicineNotes, setMedicineNotes] = useState('');
  const [urgencyLevel, setUrgencyLevel] = useState('urgent');
  const [radiusKm, setRadiusKm] = useState(10);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [coords, setCoords] = useState({ lat: 23.7465, lng: 90.3760, label: 'Dhanmondi 27, Dhaka' });
  const [prescriptionId, setPrescriptionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actingId, setActingId] = useState('');

  const refresh = useCallback(async () => {
    const [bRes, pRes] = await Promise.all([api.broadcasts.mine(), api.prescriptions.list()]);
    setBroadcasts(bRes.broadcasts || []);
    setSavedPrescriptions(pRes.prescriptions || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.broadcasts.mine(), api.prescriptions.list()])
      .then(([bRes, pRes]) => {
        if (!active) return;
        setBroadcasts(bRes.broadcasts || []);
        setSavedPrescriptions(pRes.prescriptions || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError('GPS is unavailable in this browser. Pick a Dhaka area or saved address.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setSelectedAddressId('');
        setCoords({ lat, lng, label: `GPS (${lat}, ${lng})` });
        setError('');
      },
      () => setError('Location permission denied. Using Dhaka area preset.'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (medicineNotes.trim().length < 3) {
      setError('Enter the urgent medicine names or instructions (at least 3 characters).');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const payload = {
        medicineNotes: medicineNotes.trim(),
        urgencyLevel,
        radiusKm,
        ...(prescriptionId ? { prescriptionId } : {}),
        ...(selectedAddressId
          ? { addressId: selectedAddressId }
          : { lat: coords.lat, lng: coords.lng }),
      };
      const { broadcast } = await api.broadcasts.create(payload);
      setMedicineNotes('');
      setPrescriptionId('');
      setSuccessMsg(
        `Broadcast ${broadcast.id} sent to ${broadcast.targetCount} nearby verified ${
          broadcast.targetCount === 1 ? 'pharmacy' : 'pharmacies'
        }.`,
      );
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptQuote = async (broadcastId, quoteId) => {
    setActingId(quoteId);
    setError('');
    setSuccessMsg('');
    try {
      const { broadcast } = await api.broadcasts.acceptQuote(broadcastId, quoteId);
      setSuccessMsg(`Quote accepted for ${broadcast.id}. The selected pharmacy has been confirmed.`);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingId('');
    }
  };

  const handleCancel = async (broadcastId) => {
    setActingId(broadcastId);
    setError('');
    try {
      await api.broadcasts.cancel(broadcastId);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingId('');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 rounded-2xl bg-gradient-to-r from-teal-800 to-teal-900 p-7 text-white shadow-md">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-teal-200">
          <Radio className="h-4 w-4 text-teal-300" /> Fast Pharmacy Quote Matching
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Urgent Prescription Broadcast</h1>
        <p className="mt-2 max-w-2xl text-sm text-teal-100">
          Broadcast an urgent medicine list or prescription to nearby verified pharmacies as {user?.name}. Pharmacies reply with stock availability, total price, and delivery ETA so you can pick the best offer.
        </p>
      </div>

      {error && (
        <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </p>
      )}
      {successMsg && (
        <p role="status" className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          {successMsg}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Broadcast Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <h2 className="text-lg font-bold text-slate-900">Send Urgent Request</h2>
          <p className="mt-1 text-xs text-slate-500">
            Nearby pharmacies within your chosen radius will receive this request immediately.
          </p>

          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Urgent Medicine List / Notes *
              </label>
              <textarea
                rows={3}
                required
                value={medicineNotes}
                onChange={(e) => setMedicineNotes(e.target.value)}
                placeholder="e.g. Monas 10mg (2 strips), Salbutamol Inhaler (1 pc), Napa Extra (1 box) — needed tonight"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Urgency Level</label>
                <select
                  value={urgencyLevel}
                  onChange={(e) => setUrgencyLevel(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-600"
                >
                  <option value="urgent">Urgent (within hours)</option>
                  <option value="emergency">Emergency (ASAP)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Broadcast Radius</label>
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-600"
                >
                  {[3, 5, 10, 20].map((km) => (
                    <option key={km} value={km}>Within {km} km</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Your Location</label>
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  <Navigation className="h-3 w-3" /> Use GPS
                </button>
              </div>
              {addresses?.length > 0 && (
                <select
                  value={selectedAddressId}
                  onChange={(e) => setSelectedAddressId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-600"
                >
                  <option value="">Use area preset / GPS ({coords.label})</option>
                  {addresses.map((addr) => (
                    <option key={addr.id} value={addr.id}>
                      Saved: {addr.label || 'Address'} — {addr.street}, {addr.city}
                    </option>
                  ))}
                </select>
              )}
              {!selectedAddressId && (
                <select
                  value={AREA_PRESETS.find((p) => p.lat === coords.lat && p.lng === coords.lng)?.id || ''}
                  onChange={(e) => {
                    const preset = AREA_PRESETS.find((p) => p.id === e.target.value);
                    if (preset) setCoords({ lat: preset.lat, lng: preset.lng, label: preset.label });
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 outline-none focus:border-teal-600"
                >
                  <option value="">{coords.label}</option>
                  {AREA_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <label className="block text-xs font-semibold text-slate-700">
                Attach Prescription (Optional)
              </label>
              {savedPrescriptions.length > 0 && (
                <select
                  value={prescriptionId}
                  onChange={(e) => setPrescriptionId(e.target.value)}
                  className="mt-1.5 mb-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-teal-600"
                >
                  <option value="">No previous prescription selected</option>
                  {savedPrescriptions.map((rx) => (
                    <option key={rx.id} value={rx.id}>
                      {rx.id} — {rx.fileName}
                    </option>
                  ))}
                </select>
              )}
              <PrescriptionUploader
                compact
                onUploaded={(rx) => {
                  setSavedPrescriptions((prev) => [rx, ...prev]);
                  setPrescriptionId(rx.id);
                }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Broadcasting…' : 'Broadcast to Nearby Pharmacies'}
            </button>
          </form>
        </section>

        {/* Customer Broadcasts & Quotes */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Your Broadcasts &amp; Pharmacy Quotes</h2>
            <span className="text-xs font-medium text-slate-500">{broadcasts.length} total</span>
          </div>

          {loading ? (
            <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading your urgent broadcasts…
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Radio className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-base font-bold text-slate-900">No urgent broadcasts yet</h3>
              <p className="mt-1 text-sm text-slate-500">
                Submit a medicine list or prescription on the left to get fast quotes from nearby open pharmacies.
              </p>
            </div>
          ) : (
            broadcasts.map((b) => (
              <article key={b.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">{b.id}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${broadcastBadge[b.status] || 'bg-slate-100 text-slate-700'}`}>
                        {b.status}
                      </span>
                      {b.urgencyLevel === 'emergency' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3" /> Emergency
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-medium text-slate-900">{b.medicineNotes}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-teal-700" /> Radius {b.radiusKm} km • {b.targetCount} pharmacies notified
                      </span>
                      <span>{shortDate(b.createdAt)}</span>
                    </p>
                  </div>

                  {b.status === 'open' && (
                    <button
                      type="button"
                      disabled={actingId === b.id}
                      onClick={() => handleCancel(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                </div>

                {b.prescription && (
                  <div className="mt-3">
                    <a
                      href={b.prescription.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                    >
                      <FileText className="h-3.5 w-3.5" /> View attached Rx ({b.prescription.fileName})
                    </a>
                  </div>
                )}

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Pharmacy Replies ({b.quotes.length})
                  </p>
                  {b.quotes.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      Waiting for nearby pharmacies to reply with stock and price quotes…
                    </p>
                  ) : (
                    <div className="mt-2.5 space-y-2.5">
                      {b.quotes.map((q) => (
                        <div
                          key={q.id}
                          className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                            q.status === 'accepted' ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-slate-50/60'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                                <Store className="h-4 w-4 text-teal-700" /> {q.storeName}
                              </span>
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${quoteBadge[q.status] || 'bg-slate-100 text-slate-700'}`}>
                                {q.status}
                              </span>
                              <span className="text-xs text-slate-500">{q.distanceKm} km away</span>
                            </div>
                            {q.status !== 'unavailable' ? (
                              <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                                <strong className="text-sm text-teal-800">{taka(q.quotedTotal)}</strong>
                                <span className="inline-flex items-center gap-1 text-slate-500">
                                  <Clock className="h-3.5 w-3.5" /> Est. {q.deliveryEtaMins} mins
                                </span>
                                {q.notes && <span>• {q.notes}</span>}
                              </p>
                            ) : (
                              <p className="mt-1 text-xs text-rose-700">
                                Marked out of stock{q.notes ? `: ${q.notes}` : '.'}
                              </p>
                            )}
                          </div>

                          {b.status === 'open' && q.status === 'quoted' && (
                            <button
                              type="button"
                              disabled={actingId === q.id}
                              onClick={() => handleAcceptQuote(b.id, q.id)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {actingId === q.id ? 'Confirming…' : 'Choose This Pharmacy'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
