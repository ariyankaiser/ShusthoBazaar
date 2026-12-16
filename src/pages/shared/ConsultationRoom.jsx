import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Plus,
  Send,
  ShoppingCart,
  Trash2,
  Video,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import { useCart } from '../../context/cartState';
import { useProducts } from '../../context/productState';

const emptyRxItem = () => ({
  productId: '',
  medicineName: '',
  dosage: '1 tablet',
  frequency: '1+0+1',
  durationDays: 7,
  instructions: 'After meals',
  quantity: 1,
});

export default function ConsultationRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { refreshCart } = useCart();
  const { products } = useProducts();

  const [appointment, setAppointment] = useState(null);
  const [digitalRx, setDigitalRx] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Doctor digital prescription builder
  const [rxForm, setRxForm] = useState({
    diagnosis: '',
    advice: '',
    items: [emptyRxItem()],
  });
  const [issuingRx, setIssuingRx] = useState(false);

  const loadAppointment = useCallback(async () => {
    try {
      const { appointment: appt } = await api.appointments.get(id);
      setAppointment(appt);
      setMessages(appt.messages || []);
      setMedicalNotes(appt.consultation?.medicalNotes || '');
      setMeetingLink(appt.meetingLink || '');
      if (appt.digitalPrescriptionId) {
        const { prescription } = await api.digitalPrescriptions.get(appt.digitalPrescriptionId);
        setDigitalRx(prescription);
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    api.appointments.get(id)
      .then(async ({ appointment: appt }) => {
        if (!active) return;
        setAppointment(appt);
        setMessages(appt.messages || []);
        setMedicalNotes(appt.consultation?.medicalNotes || '');
        setMeetingLink(appt.meetingLink || '');
        if (appt.digitalPrescriptionId) {
          const { prescription } = await api.digitalPrescriptions.get(appt.digitalPrescriptionId);
          if (active) setDigitalRx(prescription);
        }
        setError('');
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  // Poll chat messages every 3 seconds while room is open
  useEffect(() => {
    if (!appointment || appointment.status === 'cancelled') return undefined;
    const timer = setInterval(() => {
      api.appointments.messages(id)
        .then(({ messages: latest }) => setMessages(latest))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [id, appointment]);

  const sendChat = async (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    try {
      const { messages: updated } = await api.appointments.sendMessage(id, chatText.trim());
      setMessages(updated);
      setChatText('');
    } catch (err) {
      setError(err.message);
    }
  };

  const saveNotes = async (e) => {
    e.preventDefault();
    try {
      const { appointment: updated } = await api.appointments.updateConsultation(id, {
        medicalNotes,
        meetingLink,
      });
      setAppointment(updated);
      setStatusMsg('Consultation notes & call link saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const markCompleted = async () => {
    try {
      const { appointment: updated } = await api.appointments.updateStatus(id, 'completed');
      setAppointment(updated);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleProductSelect = (index, productId) => {
    const product = products.find((p) => p.id === productId);
    setRxForm((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) =>
        idx === index
          ? {
              ...item,
              productId,
              medicineName: product ? product.name : item.medicineName,
            }
          : item,
      ),
    }));
  };

  const issueRx = async (e) => {
    e.preventDefault();
    setIssuingRx(true);
    setError('');
    try {
      const { prescription } = await api.digitalPrescriptions.issue(id, {
        diagnosis: rxForm.diagnosis,
        advice: rxForm.advice,
        items: rxForm.items.map((item) => ({
          ...item,
          productId: item.productId || null,
        })),
      });
      setDigitalRx(prescription);
      await loadAppointment();
      setStatusMsg('Digital prescription issued & dose reminders created for patient.');
    } catch (err) {
      setError(err.message);
    } finally {
      setIssuingRx(false);
    }
  };

  const orderFromRx = async () => {
    if (!digitalRx) return;
    try {
      const result = await api.digitalPrescriptions.order(digitalRx.id);
      await refreshCart();
      window.sessionStorage.setItem(
        'shusthobazaar_checkout_draft',
        JSON.stringify({ digitalPrescriptionId: digitalRx.id }),
      );
      if (result.skippedItems?.length) {
        setStatusMsg(
          `Added ${result.addedItems.length} medicine(s) to cart. Skipped: ${result.skippedItems.map((s) => s.medicineName).join(', ')}`,
        );
      }
      navigate('/cart');
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <p className="p-10 text-center text-sm text-slate-600">Loading consultation room…</p>;
  if (!appointment) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <p className="text-rose-700 font-semibold">{error || 'Consultation not found.'}</p>
        <Link to="/" className="mt-4 inline-flex rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white">Home</Link>
      </div>
    );
  }

  const isDoctor = user?.role === 'doctor';
  const backPath = isDoctor ? '/doctor/appointments' : '/appointments';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to={backPath} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back to Appointments
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Consultation {appointment.id} · {isDoctor ? appointment.patientName : appointment.doctorName}
          </h1>
          <p className="text-sm text-slate-500">
            {appointment.slotDate} ({appointment.startTime}–{appointment.endTime}) · Status: <strong className="uppercase">{appointment.status}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {appointment.meetingLink && (
            <a href={appointment.meetingLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100">
              <Video className="h-4 w-4" /> Join Voice / Video Call
            </a>
          )}
          {isDoctor && appointment.status !== 'completed' && appointment.status !== 'cancelled' && (
            <button type="button" onClick={markCompleted} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
              <CheckCircle2 className="h-4 w-4" /> Complete Visit
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {statusMsg && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{statusMsg}</p>}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Live Text Chat */}
        <section className="lg:col-span-6 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden h-[560px]">
          <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
            <h2 className="font-bold text-slate-900">Consultation Chat</h2>
            {appointment.chiefComplaint && (
              <p className="text-xs text-slate-500">Chief complaint: {appointment.chiefComplaint}</p>
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <p className="text-center text-sm text-slate-400 mt-8">No messages yet. Start the consultation below.</p>
            ) : (
              messages.map((msg) => {
                const mine = msg.senderRole === user?.role;
                return (
                  <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <span className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                      {msg.senderName} ({msg.senderRole})
                    </span>
                    <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${mine ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-900'}`}>
                      {msg.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {appointment.status !== 'cancelled' && (
            <form onSubmit={sendChat} className="border-t border-slate-100 p-3 flex gap-2">
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Type your message…"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                <Send className="h-4 w-4" /> Send
              </button>
            </form>
          )}
        </section>

        {/* Right Column: Notes + Digital Prescription */}
        <section className="lg:col-span-6 space-y-6">
          {isDoctor && (
            <form onSubmit={saveNotes} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h2 className="font-bold text-slate-900">Clinical Notes & Voice/Video Link</h2>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">Video / Voice Room URL</span>
                <input value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">Medical Notes</span>
                <textarea rows={3} value={medicalNotes} onChange={(e) => setMedicalNotes(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="History, observations, vitals..." />
              </label>
              <button type="submit" className="rounded-xl border border-teal-700 px-4 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50">
                Save Notes & Link
              </button>
            </form>
          )}

          {digitalRx ? (
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    <FileText className="h-3 w-3" /> Digital Prescription · {digitalRx.id}
                  </span>
                  <h2 className="mt-2 text-lg font-bold text-slate-900">Diagnosis: {digitalRx.diagnosis}</h2>
                  <p className="text-xs text-slate-500">Issued by {digitalRx.doctorName} ({digitalRx.bmdcRegNo})</p>
                </div>
                {user?.role === 'customer' && (
                  <button type="button" onClick={orderFromRx} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800">
                    <ShoppingCart className="h-3.5 w-3.5" /> Order Medicines
                  </button>
                )}
              </div>

              {digitalRx.advice && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><strong>Advice:</strong> {digitalRx.advice}</p>}

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {digitalRx.items.map((item) => (
                  <div key={item.id} className="p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{item.medicineName}</span>
                      <span className="text-xs font-semibold text-teal-700">{item.dosage} · {item.frequency}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Duration: {item.durationDays} days · Qty: {item.quantity} {item.instructions ? `· ${item.instructions}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : isDoctor ? (
            <form onSubmit={issueRx} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-5 w-5 text-teal-700" /> Issue Digital Prescription
              </h2>
              <p className="text-xs text-slate-500">Prescribed medicines automatically generate daily dose reminders for the patient.</p>

              <input required placeholder="Diagnosis (e.g. Acute Pharyngitis)" value={rxForm.diagnosis} onChange={(e) => setRxForm({ ...rxForm, diagnosis: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input placeholder="General advice (e.g. Warm saline gargle, rest)" value={rxForm.advice} onChange={(e) => setRxForm({ ...rxForm, advice: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />

              <div className="space-y-3">
                {rxForm.items.map((item, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <select value={item.productId} onChange={(e) => handleProductSelect(idx, e.target.value)} className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                        <option value="">-- Link Catalog Medicine (Optional) --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} (৳{p.price} · {p.sellerName})</option>
                        ))}
                      </select>
                      {rxForm.items.length > 1 && (
                        <button type="button" onClick={() => setRxForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))} className="text-rose-600 p-1">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input required placeholder="Medicine name" value={item.medicineName} onChange={(e) => setRxForm((p) => ({ ...p, items: p.items.map((it, i) => i === idx ? { ...it, medicineName: e.target.value } : it) }))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
                      <input required placeholder="Dosage (e.g. 1 tab)" value={item.dosage} onChange={(e) => setRxForm((p) => ({ ...p, items: p.items.map((it, i) => i === idx ? { ...it, dosage: e.target.value } : it) }))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
                      <input required placeholder="Frequency (e.g. 1+0+1)" value={item.frequency} onChange={(e) => setRxForm((p) => ({ ...p, items: p.items.map((it, i) => i === idx ? { ...it, frequency: e.target.value } : it) }))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
                      <div className="flex gap-2">
                        <input required type="number" min={1} placeholder="Days" value={item.durationDays} onChange={(e) => setRxForm((p) => ({ ...p, items: p.items.map((it, i) => i === idx ? { ...it, durationDays: Number(e.target.value) } : it) }))} className="w-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
                        <input required type="number" min={1} placeholder="Qty" value={item.quantity} onChange={(e) => setRxForm((p) => ({ ...p, items: p.items.map((it, i) => i === idx ? { ...it, quantity: Number(e.target.value) } : it) }))} className="w-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => setRxForm((p) => ({ ...p, items: [...p.items, emptyRxItem()] }))} className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline">
                  <Plus className="h-3.5 w-3.5" /> Add Another Medicine
                </button>
                <button type="submit" disabled={issuingRx} className="rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50">
                  {issuingRx ? 'Issuing…' : 'Issue Digital Prescription'}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
              Your doctor has not issued a digital prescription yet for this consultation.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
