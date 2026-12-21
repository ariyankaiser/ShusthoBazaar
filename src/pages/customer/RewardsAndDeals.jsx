import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  CalendarClock,
  Check,
  Copy,
  Gift,
  PackagePlus,
  Sparkles,
  Tag,
} from 'lucide-react';
import { api } from '../../services/api';
import { useCart } from '../../context/cartState';

export default function RewardsAndDeals() {
  const { applyCoupon, addToCart, addBundleToCart, refreshCart, couponCode, totalItems } = useCart();
  const navigate = useNavigate();

  const [promos, setPromos] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [refills, setRefills] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [orders, setOrders] = useState([]);
  const [cartAbandonedAlert, setCartAbandonedAlert] = useState(false);

  const [referralInput, setReferralInput] = useState('');
  const [redeemInput, setRedeemInput] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [intervalDays, setIntervalDays] = useState(30);

  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAll = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [promoRes, bundleRes, reminderRes, loyaltyRes, orderRes] = await Promise.all([
        api.marketing.listPromos(),
        api.marketing.listBundles(),
        api.marketing.getReminders(),
        api.marketing.getLoyalty(),
        api.orders.list(),
      ]);
      setPromos(promoRes.promos || []);
      setBundles(bundleRes.bundles || []);
      setRefills(reminderRes.refills || []);
      setNotifications(reminderRes.notifications || []);
      setLoyalty(loyaltyRes);
      setOrders(orderRes.orders || []);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (totalItems === 0) {
      localStorage.removeItem('sb_cart_abandoned_since');
      setCartAbandonedAlert(false);
      return;
    }

    let since = Number(localStorage.getItem('sb_cart_abandoned_since'));
    if (!since) {
      since = Date.now();
      localStorage.setItem('sb_cart_abandoned_since', String(since));
    }

    const remaining = 5000 - (Date.now() - since);
    if (remaining <= 0) {
      setCartAbandonedAlert(true);
      return;
    }

    const timer = setTimeout(() => {
      setCartAbandonedAlert(true);
    }, remaining);
    return () => clearTimeout(timer);
  }, [totalItems]);

  const flash = (msg, isError = false) => {
    if (isError) {
      setErrorMsg(msg);
      setStatusMsg('');
    } else {
      setStatusMsg(msg);
      setErrorMsg('');
    }
  };

  const handleApplyPromo = async (code) => {
    try {
      await applyCoupon(code);
      flash(`Promo code ${code} applied to your cart!`);
    } catch (err) {
      flash(err.message, true);
    }
  };

  const handleAddBundle = async (bundle) => {
    try {
      await addBundleToCart(bundle.id, 1);
      flash(`Added bundle "${bundle.name}" to your cart!`);
    } catch (err) {
      flash(err.message, true);
    }
  };

  const handleClaimReferral = async (e) => {
    e.preventDefault();
    try {
      const updated = await api.marketing.claimReferral(referralInput);
      setLoyalty(updated);
      setReferralInput('');
      flash('Referral bonus claimed! +50 loyalty points added.');
    } catch (err) {
      flash(err.message, true);
    }
  };

  const handleRedeemPoints = async (e) => {
    e.preventDefault();
    try {
      const res = await api.marketing.redeemPoints(Number(redeemInput));
      await refreshCart();
      flash(`Applied ${res.pointsToRedeem} points (৳${res.discountBdt} discount) to your active cart.`);
    } catch (err) {
      flash(err.message, true);
    }
  };

  const selectedOrder = orders.find((o) => String(o.id) === String(selectedOrderId));

  const handleScheduleRefill = async (e) => {
    e.preventDefault();
    try {
      const numericOrderId = Number(String(selectedOrderId).replace(/\D/g, ''));
      const days = Number(intervalDays);

      if (selectedProductId === 'ALL') {
        const items = selectedOrder?.items || [];
        if (items.length === 0) {
          flash('No medicines found in this order.', true);
          return;
        }
        await Promise.all(
          items.map((item) =>
            api.marketing.scheduleRefill({
              orderId: numericOrderId,
              productId: Number(String(item.productId || item.id).replace(/\D/g, '')),
              intervalDays: days,
            })
          )
        );
        await loadAll({ silent: true });
        flash(`Scheduled refill reminders for all ${items.length} medicines in this order.`);
        return;
      }

      await api.marketing.scheduleRefill({
        orderId: numericOrderId,
        productId: Number(selectedProductId),
        intervalDays: days,
      });
      await loadAll({ silent: true });
      flash('Medicine refill reminder scheduled.');
    } catch (err) {
      flash(err.message, true);
    }
  };

  const handleRefillAction = async (id, action) => {
    try {
      await api.marketing.updateRefill(id, { action, snoozeDays: 7 });
      await loadAll({ silent: true });
      flash(action === 'complete' ? 'Refill cycle reset for next month.' : `Reminder ${action}d.`);
    } catch (err) {
      flash(err.message, true);
    }
  };

  const visibleAlerts = [
    ...(cartAbandonedAlert && totalItems > 0
      ? [
          {
            id: 'live-abandoned-cart',
            reminder_type: 'abandoned_cart',
            subject: 'You left medicines in your ShusthoBazaar cart',
            message: `Hi there, you still have ${totalItems} item(s) waiting in your cart. Complete checkout before stock runs out.`,
            sent_at: new Date().toISOString(),
          },
        ]
      : []),
    ...notifications.filter((n) => n.reminder_type !== 'abandoned_cart'),
  ];

  const handleAlertCardClick = async (n) => {
    if (n.reminder_type === 'abandoned_cart') {
      navigate('/cart');
      return;
    }

    const linkedRefill =
      refills.find((r) => Number(r.id) === Number(n.reference_id)) || refills[0];

    const medName =
      linkedRefill?.product_name ||
      (n.subject ? n.subject.replace(/^Time to refill\s+/i, '').trim() : '');

    try {
      const prodRes = await api.products.list(medName ? { search: medName } : {});
      const list = prodRes.products || prodRes.items || [];
      const match =
        list.find(
          (p) =>
            linkedRefill?.product_id != null &&
            String(p.id).replace(/\D/g, '') === String(linkedRefill.product_id)
        ) || list[0];

      if (match) {
        await addToCart(match, 1);
      } else if (linkedRefill?.product_id != null) {
        await api.cart.add({
          productId: `prod-${linkedRefill.product_id}`,
          quantity: 1,
        });
        await refreshCart();
      }
    } catch {
      // still navigate to cart
    }

    navigate('/cart');
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8 min-h-[65vh] space-y-8" role="status" aria-label="Loading rewards">
        <div className="space-y-2">
          <div className="h-8 w-72 rounded bg-slate-200 animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-slate-100 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="h-4 w-1/3 rounded bg-slate-200 animate-pulse" />
              <div className="h-8 w-1/2 rounded bg-slate-200 animate-pulse" />
              <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Rewards, Promos & Refill Reminders</h1>
        <p className="text-sm text-slate-600 mt-1">
          Redeem loyalty points, claim referral bonuses, apply targeted pharmacy deals, and automate medicine refills.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* FEATURE 18: Loyalty Points & Referral Wallet */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
              <Award className="w-4 h-4" /> Loyalty Balance
            </span>
            <span className="text-xs bg-teal-50 text-teal-800 px-2.5 py-0.5 rounded-full font-semibold">
              1 pt = ৳1
            </span>
          </div>
          <div>
            <p className="text-3xl font-extrabold text-slate-900">{loyalty?.pointsBalance ?? 0} pts</p>
            <p className="text-xs text-slate-500 mt-1">
              Worth <strong>৳{loyalty?.redeemableBdt ?? 0}</strong> off your next checkout (earn 5 pts per ৳100 spent).
            </p>
          </div>
          <form onSubmit={handleRedeemPoints} className="flex gap-2 pt-2">
            <input
              type="number"
              min="0"
              max={loyalty?.pointsBalance ?? 0}
              placeholder="Points to apply"
              value={redeemInput}
              onChange={(e) => setRedeemInput(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Apply to Cart
            </button>
          </form>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
              <Gift className="w-4 h-4" /> Refer & Earn +50 Pts
            </span>
            <span className="text-xs text-slate-500">{loyalty?.referralCount ?? 0} invited</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
            <code className="text-sm font-extrabold text-teal-900">{loyalty?.referralCode}</code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(loyalty?.referralCode || '');
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          {!loyalty?.hasAppliedReferral ? (
            <form onSubmit={handleClaimReferral} className="flex gap-2">
              <input
                type="text"
                placeholder="Friend's referral code"
                value={referralInput}
                onChange={(e) => setReferralInput(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase"
              />
              <button
                type="submit"
                className="rounded-lg border border-teal-700 px-3.5 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50"
              >
                Claim +50
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500">You have already claimed your new-account referral bonus.</p>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Recent Points Ledger</h2>
          {loyalty?.transactions?.length ? (
            <ul className="space-y-2 max-h-40 overflow-y-auto pr-3 text-xs">
              {loyalty.transactions.map((tx) => (
                <li key={tx.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-700 truncate pr-2">{tx.description}</span>
                  <span className={`font-bold ${tx.points_delta >= 0 ? 'text-teal-700' : 'text-rose-600'}`}>
                    {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">Complete an order or claim a referral code to earn points.</p>
          )}
        </div>
      </section>

      {/* FEATURE 16: Targeted Promo Codes & Healthcare Bundles */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Tag className="w-5 h-5 text-teal-700" /> Available Promo Codes
        </h2>
        {promos.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white rounded-xl border border-slate-200 p-5">
            No active targeted promos right now. Check back soon!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {promos.map((p) => (
              <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 font-mono text-xs font-extrabold">
                      {p.code}
                    </span>
                    {p.first_order_only ? (
                      <span className="text-[11px] font-semibold bg-amber-50 text-amber-800 px-2 py-0.5 rounded">
                        First Order Only
                      </span>
                    ) : null}
                  </div>
                  <h3 className="font-bold text-slate-900 mt-3">{p.title || p.code}</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {p.discount_type === 'percent'
                      ? `${p.discount_value}% off${p.max_discount_amt ? ` (up to ৳${p.max_discount_amt / 100})` : ''}`
                      : `৳${p.discount_value / 100} flat off`}
                    {p.min_order_amt > 0 ? ` • Min spend ৳${p.min_order_amt / 100}` : ''}
                  </p>
                  {p.seller_name && (
                    <p className="text-[11px] text-slate-500 mt-1">Valid at: {p.seller_name}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyPromo(p.code)}
                  className="w-full rounded-lg bg-teal-700 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  {couponCode === p.code ? 'Applied in Cart' : 'Apply to Cart'}
                </button>
              </div>
            ))}
          </div>
        )}

        {bundles.length > 0 && (
          <div className="pt-4 space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-700" /> Care & Wellness Bundles
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bundles.map((b) => (
                <div key={b.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-slate-900">{b.name || b.title}</h3>
                        {b.seller_name && <p className="text-[11px] text-slate-500">{b.seller_name}</p>}
                      </div>
                      {b.savings > 0 && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          Save ৳{b.savings}
                        </span>
                      )}
                    </div>
                    {b.description && <p className="text-xs text-slate-600 mt-1">{b.description}</p>}
                    <ul className="mt-3 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-700">
                      {(b.items || []).map((it) => (
                        <li key={it.product_id} className="flex justify-between">
                          <span>{it.name} × {it.quantity}</span>
                          <span className="text-slate-500">৳{it.price * it.quantity}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="flex items-baseline gap-2">
                      {b.savings > 0 && (
                        <span className="text-xs text-slate-400 line-through">৳{b.originalTotal}</span>
                      )}
                      <span className="text-lg font-extrabold text-teal-800">৳{b.bundlePrice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddBundle(b)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      <PackagePlus className="w-4 h-4" /> Add Bundle to Cart
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* FEATURE 17: Medicine Refill Reminders & Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-teal-700" /> Schedule Medicine Refill
          </h2>
          <form onSubmit={handleScheduleRefill} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Past Order</label>
              <select
                value={selectedOrderId}
                onChange={(e) => {
                  setSelectedOrderId(e.target.value);
                  setSelectedProductId('');
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                required
              >
                <option value="">Select an order…</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    Order #{o.id} ({o.sellerName || 'Pharmacy'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine</label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                required
                disabled={!selectedOrder}
              >
                <option value="">Select medicine…</option>
                {(selectedOrder?.items?.length || 0) > 1 && (
                  <option value="ALL">
                    All medicines in this order ({selectedOrder.items.length} items)
                  </option>
                )}
                {(selectedOrder?.items || []).map((item) => (
                  <option key={item.productId || item.id} value={String(item.productId || item.id).replace(/\D/g, '')}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Repeat Every (Days)</label>
              <input
                type="number"
                min="1"
                max="365"
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-teal-700 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Save Refill Reminder
            </button>
          </form>

          {refills.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-500">Active Schedules</h3>
              {refills.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{r.product_name}</p>
                    <p className="text-slate-500">
                      Every {r.interval_days}d • Next: {new Date(r.next_refill_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRefillAction(r.id, 'complete')}
                      className="rounded bg-teal-700 px-2 py-1 text-white font-semibold"
                    >
                      Refilled
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRefillAction(r.id, 'snooze')}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700"
                    >
                      +7d
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRefillAction(r.id, 'dismiss')}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-500"
                    >
                      Stop
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-700" /> Cart & Refill Alerts
          </h2>
          {visibleAlerts.length === 0 ? (
            <p className="text-sm text-slate-500">
              No reminder alerts yet. When a medicine refill is due or a cart is left unfinished for 15 seconds, alerts appear here.
            </p>
          ) : (
            <ul className="space-y-3 max-h-80 overflow-y-auto pr-2">
              {visibleAlerts.map((n) => {
                const isCartAlert = n.reminder_type === 'abandoned_cart';
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => handleAlertCardClick(n)}
                      className="w-full text-left rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-500 hover:bg-teal-50/40 transition-colors p-3.5 text-xs space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{n.subject}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {new Date(n.sent_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-600">{n.message}</p>
                      <p className="text-[11px] font-semibold text-teal-700 pt-1">
                        {isCartAlert
                          ? 'Click to return to your cart →'
                          : 'Click to add medicine & go to cart →'}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}