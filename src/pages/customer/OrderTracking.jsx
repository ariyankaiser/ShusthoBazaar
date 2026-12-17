import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock3, FileText, MapPin, PackageCheck, Truck, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import PrescriptionUploader from '../../components/prescription/PrescriptionUploader';
import { shortDate } from '../../utils/format';

const prescriptionStyles = {
  pending: 'border-amber-200 bg-amber-50 text-amber-900',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  rejected: 'border-rose-200 bg-rose-50 text-rose-900',
};

function PrescriptionPanel({ order, onOrderChange }) {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const prescription = order.prescription;

  if (!order.requiresPrescription) return null;
  if (!prescription) {
    return (
      <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        This order contains prescription-only medicine but has no prescription attached.
      </div>
    );
  }

  const canResubmit = user?.role === 'customer' && prescription.status === 'rejected' && order.status === 'Placed';
  const resubmit = async (uploaded) => {
    try {
      const { order: updatedOrder } = await api.orders.resubmitPrescription(order.id, uploaded.id);
      onOrderChange(updatedOrder);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <div className={`mt-6 rounded-2xl border p-5 ${prescriptionStyles[prescription.status]}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <FileText className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="text-sm font-bold">Prescription: {prescription.statusLabel}</p>
            <p className="mt-1 text-xs opacity-80">{prescription.fileName} · sent {shortDate(prescription.submittedAt)}</p>
          </div>
        </div>
        <a href={`/api/prescriptions/${prescription.id}/file`} target="_blank" rel="noreferrer" className="text-xs font-semibold underline">View file</a>
      </div>
      <p className="mt-3 text-sm">
        {prescription.status === 'pending' && `${order.sellerName} will check your prescription before confirming the order.`}
        {prescription.status === 'approved' && `${order.sellerName} verified your prescription.`}
        {prescription.status === 'rejected' && `${order.sellerName} could not accept this prescription: ${prescription.rejectionReason}`}
      </p>
      {canResubmit && (
        <div className="mt-4 rounded-xl bg-white p-3 text-slate-900">
          <p className="mb-2 text-sm font-semibold">Send a new prescription</p>
          <PrescriptionUploader compact onUploaded={resubmit} />
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
    </div>
  );
}
import { formatDateTime } from '../../utils/dates';
import ReorderButton from '../../components/customer/ReorderButton';

const steps = [
  { key: 'Placed', label: 'Placed', icon: Clock3 },
  { key: 'Confirmed', label: 'Confirmed', icon: CheckCircle2 },
  { key: 'Out for Delivery', label: 'Out for Delivery', icon: Truck },
  { key: 'Delivered', label: 'Delivered', icon: PackageCheck },
];

const TERMINAL_STATUSES = new Set(['Delivered', 'Rejected', 'Cancelled']);
const REFRESH_MS = 15000;

export default function OrderTracking() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.orders.get(id)
      .then(setOrder)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [id]);

  // Live tracking: keep refreshing until the order reaches a final state.
  const currentStatus = order?.status;
  useEffect(() => {
    if (!currentStatus || TERMINAL_STATUSES.has(currentStatus)) return undefined;
    const timer = setInterval(() => {
      api.orders.get(id).then(setOrder).catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [id, currentStatus]);

  if (loading) {
    return <p role="status" className="p-12 text-center text-sm text-slate-600">Loading order…</p>;
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Order not found</h1>
        <p className="mt-2 text-slate-600">{error || 'This order is not available in your account.'}</p>
        <Link to="/products" className="mt-5 inline-flex rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white">Browse medicines</Link>
      </div>
    );
  }

  const address = typeof order.address === 'string'
    ? order.address
    : [order.address?.street, order.address?.city, order.address?.postalCode].filter(Boolean).join(', ');

  const completedStatuses = new Set(order.statusHistory.map((entry) => entry.status));
  const isRejected = order.status === 'Rejected' || order.status === 'Cancelled';
  const stepTimes = Object.fromEntries(order.statusHistory.map((entry) => [entry.status, entry.changedAt]));
  const finalEntry = order.statusHistory[order.statusHistory.length - 1];
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Order tracking</p>
          <h1 className="text-3xl font-bold text-slate-900">Order {order.id}</h1>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <ReorderButton orderId={order.id} variant="primary" />
          <Link to={`/orders/${order.id}/invoice`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-slate-300">
            Download invoice
          </Link>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="grid gap-4 md:grid-cols-4">
            {steps.map((step, index) => {
              const Icon = step.icon;
              const active = !isRejected && completedStatuses.has(step.key);

              return (
                <div key={step.key} className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full ${active ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-slate-400">Step {index + 1}</p>
                    <p className={`text-sm font-semibold ${active ? 'text-slate-900' : 'text-slate-500'}`}>{step.label}</p>
                    {active && stepTimes[step.key] && (
                      <p className="text-[11px] text-slate-400">{formatDateTime(stepTimes[step.key], '')}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="text-sm text-slate-500">Current status</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{order.status}</p>
              </div>
              <div className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                {order.paymentStatus}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span>Delivery progress: <strong className="text-slate-900">{order.deliveryStatusLabel || order.status}</strong></span>
              {order.distanceKm != null && (
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  Pharmacy distance: {order.distanceKm} km
                </span>
              )}
              {order.digitalPrescriptionId && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  Digital Rx: {order.digitalPrescriptionId}
                </span>
              )}
            </div>
              {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
            {isRejected ? (
              <p role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                This order was {order.status.toLowerCase()} by the pharmacy
                {finalEntry ? ` on ${formatDateTime(finalEntry.changedAt, '')}` : ''}. You can reorder the items if you still need them.
              </p>
            ) : order.status === 'Delivered' ? (
              <p className="mt-4 text-sm text-slate-600">
                Delivered{finalEntry ? ` on ${formatDateTime(finalEntry.changedAt, '')}` : ''}.
              </p>
            ) : (
              <p className="mt-4 text-sm text-slate-600">
                Status updates automatically while you keep this page open.
              </p>
            )}
            {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
            {order.payment.status === 'failed' && order.payment.method === 'mock' && (
              <Link to={`/payment?checkoutReference=${encodeURIComponent(order.payment.checkoutReference)}`} className="mt-4 inline-flex rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
                Retry mock payment
              </Link>
            )}
            {isRejected && order.rejectionReason && (
              <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{order.sellerName} rejected this order: {order.rejectionReason}</p>
            )}
          </div>

          <PrescriptionPanel order={order} onOrderChange={setOrder} />

          <div className="mt-8">
            <h2 className="text-lg font-bold text-slate-900">Items in this order</h2>
            <div className="mt-4 space-y-3">
              {order.items.map((item, idx) => (
                <div key={`${item.name}-${idx}`} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {item.name}
                      {item.requiresPrescription && <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Rx</span>}
                    </p>
                    <p className="text-sm text-slate-500">Quantity: {item.quantity} · {item.sellerName}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-slate-900">৳{item.quantity * (item.price || item.unitPrice)}</p>
                    <p className="text-xs text-slate-500">৳{item.price || item.unitPrice} each</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">Delivery details</h2>
            <div className="mt-4 space-y-4 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 text-teal-700" />
                <div>
                  <p className="font-semibold text-slate-900">Delivery address</p>
                  <p>{address}</p>
                </div>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Payment method</p>
                <p>{order.paymentMethod}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Placed on</p>
                <p>{formatDateTime(order.createdAt)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">Payment summary</h2>
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <div className="flex items-center justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-900">৳{order.subtotal ?? order.total}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Delivery</span>
                <span className="font-semibold text-slate-900">৳{order.shippingFee || 0}</span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-3 font-bold text-slate-900">
                <span>Total</span>
                <span>৳{order.total}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Payment</span>
                <span className="font-semibold text-slate-900">{order.paymentStatus}</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
