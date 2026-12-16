import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  HeartHandshake,
  Hospital,
  Printer,
  Receipt,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import { shortDate, taka } from '../../utils/format';

const QUICK_AMOUNTS = [500, 1000, 2500, 5000];

export default function CampaignDonatePage() {
  const { id } = useParams();
  const { user } = useAuth();

  const [campaign, setCampaign] = useState(null);
  const [donations, setDonations] = useState([]);
  const [proofs, setProofs] = useState([]);
  const [myDonations, setMyDonations] = useState([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');

  // Donation form state
  const [amount, setAmount] = useState(1000);
  const [paymentMethod, setPaymentMethod] = useState('bkash');
  const [donorNote, setDonorNote] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [donating, setDonating] = useState(false);
  const [receipt, setReceipt] = useState(null);

  // Proof upload form state (for campaign creator)
  const [proofTitle, setProofTitle] = useState('');
  const [proofText, setProofText] = useState('');
  const [spentAmount, setSpentAmount] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [postingProof, setPostingProof] = useState(false);
  const [proofMsg, setProofMsg] = useState('');

  const requestKey = `${id}:${user?.id || 'guest'}`;
  const loading = loadedKey !== requestKey;

  const refreshDetail = useCallback(async () => {
    const [detailRes, mineRes] = await Promise.all([
      api.donations.campaignDetail(id),
      user ? api.donations.mine() : Promise.resolve({ donations: [] }),
    ]);
    setCampaign(detailRes.campaign);
    setDonations(detailRes.donations || []);
    setProofs(detailRes.proofs || []);
    setMyDonations(mineRes.donations || []);
  }, [id, user]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.donations.campaignDetail(id),
      user ? api.donations.mine() : Promise.resolve({ donations: [] }),
    ])
      .then(([detailRes, mineRes]) => {
        if (!active) return;
        setCampaign(detailRes.campaign);
        setDonations(detailRes.donations || []);
        setProofs(detailRes.proofs || []);
        setMyDonations(mineRes.donations || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [id, user, requestKey]);

  const handleDonate = async (event) => {
    event.preventDefault();
    setDonating(true);
    setError('');
    try {
      const res = await api.donations.donate(id, {
        amount: Number(amount),
        paymentMethod,
        donorNote,
        isAnonymous,
      });
      setReceipt(res.donation);
      setDonorNote('');
      await refreshDetail();
    } catch (err) {
      setError(err.message);
    } finally {
      setDonating(false);
    }
  };

  const handlePostProof = async (event) => {
    event.preventDefault();
    setPostingProof(true);
    setError('');
    setProofMsg('');
    try {
      await api.donations.addProof(id, {
        title: proofTitle,
        updateText: proofText,
        spentAmount: Number(spentAmount || 0),
        file: proofFile,
      });
      setProofTitle('');
      setProofText('');
      setSpentAmount('');
      setProofFile(null);
      setProofMsg('Post-treatment update and proof published.');
      await refreshDetail();
    } catch (err) {
      setError(err.message);
    } finally {
      setPostingProof(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link
        to="/campaigns"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Verified Medical Campaigns
      </Link>

      {error && (
        <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading campaign details &amp; fund-use proof…
        </p>
      ) : campaign ? (
        <div className="space-y-6">
          {/* Campaign Header & Live Progress */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {campaign.status === 'approved' ? 'Admin Verified' : campaign.status} · {campaign.id}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    <Hospital className="h-3.5 w-3.5 text-teal-700" /> {campaign.hospitalName}
                  </span>
                </div>
                <h1 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{campaign.title}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Patient: <strong>{campaign.patientName}</strong> · Condition: {campaign.conditionSummary} · Organizer: {campaign.creatorName}
                </p>
              </div>
              <div className="rounded-xl bg-teal-50 px-4 py-3 text-right">
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Progress</p>
                <p className="text-2xl font-extrabold text-teal-900">{campaign.progressPercent}%</p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-700">{campaign.story}</p>

            {/* Live Progress Bar */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <p className="font-bold text-slate-900">
                  {taka(campaign.raisedAmount)}{' '}
                  <span className="font-normal text-slate-500">raised of {taka(campaign.targetAmount)} goal</span>
                </p>
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                  <Users className="h-3.5 w-3.5" /> {campaign.donorCount} donations
                </p>
              </div>
              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all"
                  style={{ width: `${campaign.progressPercent}%` }}
                />
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Donate Panel + Instant Receipt */}
            <section className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <HeartHandshake className="h-5 w-5 text-teal-700" /> Contribute to This Campaign
                </h2>

                {campaign.status !== 'approved' ? (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    Donations open once an administrator verifies and approves this campaign.
                  </p>
                ) : !user ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-sm text-slate-600">Sign in to donate and receive a verified receipt.</p>
                    <Link
                      to="/login"
                      className="inline-flex rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      Sign in to Donate
                    </Link>
                  </div>
                ) : (
                  <form onSubmit={handleDonate} className="mt-4 space-y-4">
                    <div>
                      <span className="block text-xs font-semibold text-slate-600">Select Amount (BDT)</span>
                      <div className="mt-1.5 grid grid-cols-4 gap-2">
                        {QUICK_AMOUNTS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setAmount(preset)}
                            className={`rounded-lg py-2 text-xs font-bold transition ${
                              Number(amount) === preset
                                ? 'bg-teal-700 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            ৳{preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min={10}
                        step="1"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Payment Method</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-600"
                      >
                        <option value="bkash">bKash Mobile Banking</option>
                        <option value="nagad">Nagad Mobile Banking</option>
                        <option value="card">Debit / Credit Card</option>
                        <option value="mock">Local Demo Sandbox</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Message (Optional)</label>
                      <input
                        type="text"
                        value={donorNote}
                        onChange={(e) => setDonorNote(e.target.value)}
                        placeholder="Wishing a speedy recovery..."
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:bg-white"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                      />
                      Donate anonymously (hide my name from public donor list)
                    </label>

                    <button
                      type="submit"
                      disabled={donating}
                      className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                    >
                      {donating ? 'Processing Donation…' : `Donate ${taka(Number(amount || 0))}`}
                    </button>
                  </form>
                )}
              </div>

              {receipt && (
                <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                      <Receipt className="h-4 w-4" /> Donation Receipt ({receipt.receiptNo})
                    </h3>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </button>
                  </div>
                  <dl className="mt-3 space-y-1 text-xs text-slate-700">
                    <div className="flex justify-between">
                      <dt>Campaign:</dt>
                      <dd className="font-semibold text-slate-900">{receipt.campaignTitle || campaign.title}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Amount:</dt>
                      <dd className="font-bold text-emerald-800">{taka(receipt.amount)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Method:</dt>
                      <dd className="uppercase">{receipt.paymentMethod}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Date:</dt>
                      <dd>{shortDate(receipt.createdAt)}</dd>
                    </div>
                  </dl>
                </div>
              )}

              {myDonations.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">My Donation Receipts ({myDonations.length})</h3>
                  <div className="mt-3 space-y-2">
                    {myDonations.slice(0, 5).map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{d.receiptNo} · {d.campaignTitle}</p>
                          <p className="text-slate-500">{shortDate(d.createdAt)} · <span className="uppercase">{d.paymentMethod}</span></p>
                        </div>
                        <span className="font-bold text-teal-800">{taka(d.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Fund-Use Proof Updates & Donor Feed */}
            <section className="space-y-5 lg:col-span-7">
              {campaign.isCreator && campaign.status === 'approved' && (
                <form onSubmit={handlePostProof} className="rounded-2xl border border-teal-200 bg-teal-50/40 p-6 space-y-4">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                      <ShieldCheck className="h-5 w-5 text-teal-700" /> Post Treatment Update &amp; Fund-Use Proof
                    </h2>
                    <p className="text-xs text-slate-600">
                      Upload hospital receipts, bills, or treatment milestones so donors can verify how funds were spent.
                    </p>
                  </div>
                  {proofMsg && (
                    <p role="status" className="rounded-xl bg-emerald-100 p-2.5 text-xs font-semibold text-emerald-900">
                      {proofMsg}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700">Update Title *</label>
                      <input
                        required
                        minLength={3}
                        value={proofTitle}
                        onChange={(e) => setProofTitle(e.target.value)}
                        placeholder="e.g. Paid Hospital Admission & Medicine Bill"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Amount Spent (৳)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={spentAmount}
                        onChange={(e) => setSpentAmount(e.target.value)}
                        placeholder="e.g. 3500"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Treatment / Fund-Use Details *</label>
                    <textarea
                      required
                      minLength={5}
                      rows={3}
                      value={proofText}
                      onChange={(e) => setProofText(e.target.value)}
                      placeholder="Explain treatment progress and bills settled..."
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-4 w-4 text-teal-700" />
                      {proofFile ? proofFile.name : 'Attach Bill / Receipt (JPEG, PNG, PDF)'}
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                        className="sr-only"
                        onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={postingProof}
                      className="rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                    >
                      {postingProof ? 'Publishing…' : 'Publish Fund-Use Proof'}
                    </button>
                  </div>
                </form>
              )}

              {/* Proof Timeline */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-lg font-bold text-slate-900">
                  Post-Treatment Updates &amp; Proof of Fund Use ({proofs.length})
                </h2>
                {proofs.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    No post-treatment bills or updates have been posted yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {proofs.map((proof) => (
                      <article key={proof.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{proof.title}</h3>
                          <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                            Spent: {taka(proof.spentAmount)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">{shortDate(proof.createdAt)}</p>
                        <p className="mt-2 text-sm text-slate-700">{proof.updateText}</p>
                        {proof.fileUrl && (
                          <a
                            href={proof.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                          >
                            <FileText className="h-3.5 w-3.5" /> View Proof Bill ({proof.fileName})
                          </a>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Donors */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-lg font-bold text-slate-900">Recent Supporters ({donations.length})</h2>
                {donations.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">Be the first to support this patient.</p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {donations.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">{d.donorName}</p>
                          {d.donorNote && <p className="mt-0.5 text-slate-600">“{d.donorNote}”</p>}
                          <p className="mt-0.5 text-slate-400">{shortDate(d.createdAt)} · {d.receiptNo}</p>
                        </div>
                        <span className="text-sm font-extrabold text-teal-800">{taka(d.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </main>
  );
}
