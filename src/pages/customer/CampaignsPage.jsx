import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, HeartHandshake, Hospital, Plus, Upload } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import { shortDate } from '../../utils/format';

const statusBadge = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
};

const DOC_SLOTS = [
  { docType: 'hospital_paper', label: 'Hospital Paper (Admission / Discharge)' },
  { docType: 'prescription', label: 'Doctor Prescription' },
  { docType: 'medical_bill', label: 'Hospital / Medical Bill' },
];

export default function CampaignsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('browse');
  const [approved, setApproved] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [form, setForm] = useState({
    title: '',
    patientName: '',
    conditionSummary: '',
    hospitalName: '',
    story: '',
    targetAmount: 50000,
  });
  const [uploadedDocs, setUploadedDocs] = useState({
    hospital_paper: null,
    prescription: null,
    medical_bill: null,
  });
  const [uploadingSlot, setUploadingSlot] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCampaigns = async () => {
    try {
      const { campaigns } = await api.campaigns.listApproved();
      setApproved(campaigns || []);
      if (user?.role === 'customer') {
        const { campaigns: myRows } = await api.campaigns.listMine();
        setMine(myRows || []);
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.campaigns.listApproved(),
      user?.role === 'customer' ? api.campaigns.listMine() : Promise.resolve({ campaigns: [] }),
    ])
      .then(([approvedRes, mineRes]) => {
        if (!active) return;
        setApproved(approvedRes.campaigns || []);
        setMine(mineRes.campaigns || []);
        setError('');
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.role]);

  const handleUpload = async (docType, file) => {
    if (!file) return;
    setUploadingSlot(docType);
    setError('');
    try {
      const { document } = await api.campaigns.uploadDocument(docType, file);
      setUploadedDocs((prev) => ({ ...prev, [docType]: document }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingSlot('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const documentIds = Object.values(uploadedDocs).filter(Boolean).map((d) => d.id);
    if (documentIds.length < 3) {
      setError('Upload all three required documents: hospital paper, prescription, and medical bill.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.campaigns.create({
        ...form,
        documentIds,
      });
      setForm({ title: '', patientName: '', conditionSummary: '', hospitalName: '', story: '', targetAmount: 50000 });
      setUploadedDocs({ hospital_paper: null, prescription: null, medical_bill: null });
      await loadCampaigns();
      setSuccessMsg('Medical campaign submitted for admin verification.');
      setTab('mine');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="rounded-3xl bg-gradient-to-r from-teal-900 to-emerald-800 p-8 text-white shadow-md mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-teal-100 mb-3">
          <HeartHandshake className="h-4 w-4 text-teal-300" /> Admin-Verified Medical Fundraising
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Verified Medical Campaigns</h1>
        <p className="mt-2 max-w-2xl text-sm text-teal-100">
          Every medical campaign requires supporting hospital papers, prescriptions, and bills verified by ShusthoBazaar administrators.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button type="button" onClick={() => setTab('browse')} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'browse' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
          Verified Campaigns ({approved.length})
        </button>
        {user?.role === 'customer' && (
          <>
            <button type="button" onClick={() => setTab('create')} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'create' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              <Plus className="h-4 w-4" /> Create Campaign
            </button>
            <button type="button" onClick={() => setTab('mine')} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'mine' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              My Campaigns ({mine.length})
            </button>
          </>
        )}
        {!user && (
          <Link to="/login" className="ml-auto rounded-xl border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50">
            Sign in to Create a Campaign
          </Link>
        )}
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {successMsg && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{successMsg}</p>}

      {tab === 'browse' && (
        loading ? (
          <p className="text-sm text-slate-600">Loading verified campaigns…</p>
        ) : approved.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-slate-500">
            No admin-verified campaigns are published yet.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {approved.map((c) => (
              <article key={c.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" /> Verified · {c.id}
                    </span>
                    <h2 className="mt-2 text-xl font-bold text-slate-900">{c.title}</h2>
                    <p className="text-xs text-slate-500">Patient: {c.patientName} · Condition: {c.conditionSummary}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Target</p>
                    <p className="text-lg font-extrabold text-teal-800">৳{c.targetAmount.toLocaleString()}</p>
                  </div>
                </div>

                <p className="text-sm text-slate-600 leading-relaxed">{c.story}</p>

                {c.adminRemarks && (
                  <p className="text-xs font-medium text-emerald-700">Admin note: {c.adminRemarks}</p>
                )}
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>৳{c.raisedAmount.toLocaleString()} raised</span>
                    <span>{c.targetAmount > 0 ? Math.min(100, Math.round((c.raisedAmount / c.targetAmount) * 100)) : 0}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-teal-600"
                      style={{ width: `${c.targetAmount > 0 ? Math.min(100, Math.round((c.raisedAmount / c.targetAmount) * 100)) : 0}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Hospital className="h-4 w-4 text-teal-700" />
                    <strong>{c.hospitalName}</strong>
                  </span>
                  <Link
                    to={`/campaigns/${c.id}`}
                    className="inline-flex items-center rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Donate &amp; View Proof →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {tab === 'create' && user?.role === 'customer' && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5 max-w-3xl">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Create Medical Fundraising Campaign</h2>
            <p className="text-sm text-slate-500">Provide patient details and attach hospital papers, a prescription, and medical bills for admin review.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Campaign Title</span>
              <input required minLength={5} placeholder="e.g. Urgent Cardiac Surgery Support for Rahim" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Patient Name</span>
              <input required minLength={2} value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Target Amount (BDT)</span>
              <input required type="number" min={100} value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Medical Condition</span>
              <input required minLength={3} placeholder="e.g. Mitral Valve Replacement" value={form.conditionSummary} onChange={(e) => setForm({ ...form, conditionSummary: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Hospital / Clinic Name</span>
              <input required minLength={3} placeholder="e.g. National Heart Foundation, Dhaka" value={form.hospitalName} onChange={(e) => setForm({ ...form, hospitalName: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Campaign Story (min 20 characters)</span>
              <textarea required minLength={20} rows={4} value={form.story} onChange={(e) => setForm({ ...form, story: e.target.value })} placeholder="Explain the medical situation, treatment timeline, and fund usage..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-bold text-slate-900">Required Supporting Documents (JPEG, PNG or PDF, max 5 MB)</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {DOC_SLOTS.map(({ docType, label }) => {
                const uploaded = uploadedDocs[docType];
                return (
                  <div key={docType} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs font-bold text-slate-800">{label}</p>
                    {uploaded ? (
                      <div className="mt-2 space-y-1 text-xs text-emerald-700">
                        <p className="font-semibold truncate">✓ {uploaded.fileName}</p>
                        <a href={uploaded.fileUrl} target="_blank" rel="noreferrer" className="underline text-teal-700">Preview</a>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">
                        {uploadingSlot === docType ? 'Uploading…' : 'Not uploaded yet'}
                      </p>
                    )}
                    <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5" /> {uploaded ? 'Replace' : 'Upload File'}
                      <input type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="sr-only" onChange={(e) => handleUpload(docType, e.target.files?.[0])} />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          <button type="submit" disabled={submitting} className="rounded-xl bg-teal-700 px-6 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60">
            {submitting ? 'Submitting Campaign…' : 'Submit Campaign for Verification'}
          </button>
        </form>
      )}

      {tab === 'mine' && user?.role === 'customer' && (
        mine.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            You have not created any medical campaigns yet.
          </div>
        ) : (
          <div className="space-y-4">
            {mine.map((c) => (
              <article key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-slate-900">{c.title}</h2>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge[c.status] || 'bg-slate-100'}`}>
                        {c.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {c.id} · Submitted {shortDate(c.createdAt)} · {c.hospitalName} · Target: ৳{c.targetAmount.toLocaleString()}
                    </p>
                  </div>
                </div>

                {c.adminRemarks && (
                  <p className={`rounded-xl p-3 text-sm ${c.status === 'rejected' ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
                    <strong>Admin Remarks:</strong> {c.adminRemarks}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {c.documents.map((doc) => (
                    <a key={doc.id} href={doc.fileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-teal-700 hover:underline">
                      <FileText className="h-3.5 w-3.5" /> {doc.docTypeLabel}: {doc.fileName}
                    </a>
                  ))}
                  {c.status === 'approved' && (
                    <Link
                      to={`/campaigns/${c.id}`}
                      className="ml-auto inline-flex items-center rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Post Fund-Use Proof →
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      )}
    </main>
  );
}
