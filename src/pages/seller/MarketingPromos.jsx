import { useEffect, useState } from 'react';
import {
  Tag,
  Plus,
  Package,
  Bell,
  ToggleLeft,
  ToggleRight,
  Pencil,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';

function parseInternalProductId(id) {
  return Number(String(id).replace(/^p/i, ''));
}

export default function MarketingPromos() {
  const { user } = useAuth();
  const [promos, setPromos] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [products, setProducts] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Promo create/edit state
  const [editingPromoId, setEditingPromoId] = useState(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState(15);
  const [minOrderAmt, setMinOrderAmt] = useState(200);
  const [maxDiscountAmt, setMaxDiscountAmt] = useState(500);
  const [usageLimit, setUsageLimit] = useState('');
  const [firstOrderOnly, setFirstOrderOnly] = useState(false);

  // Bundle create/edit state (no coupon linking; direct bundle price)
  const [editingBundleId, setEditingBundleId] = useState(null);
  const [bundleTitle, setBundleTitle] = useState('');
  const [bundleDesc, setBundleDesc] = useState('');
  const [selectedBundleItems, setSelectedBundleItems] = useState({}); // { internalProductId: quantity }
  const [bundlePrice, setBundlePrice] = useState('');

  const loadAll = async () => {
    try {
      const [pRes, bRes, prodRes] = await Promise.all([
        api.marketing.listPromos(),
        api.marketing.listManagedBundles(),
        api.seller.products(),
      ]);
      setPromos(pRes.promos || []);
      setBundles(bRes.bundles || []);
      setProducts(prodRes.products || []);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Calculate live subtotal of selected bundle medicines
  const bundleItemsSubtotal = Object.entries(selectedBundleItems).reduce((sum, [idStr, qty]) => {
    const prod = products.find((p) => parseInternalProductId(p.id) === Number(idStr));
    return sum + (prod ? prod.price * Number(qty || 1) : 0);
  }, 0);

  const numericBundlePrice = Number(bundlePrice);
  const liveBundleSavings =
    Number.isFinite(numericBundlePrice) && numericBundlePrice > 0 && bundleItemsSubtotal >= numericBundlePrice
      ? bundleItemsSubtotal - numericBundlePrice
      : 0;

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setCode('');
    setTitle('');
    setDiscountType('percent');
    setDiscountValue(15);
    setMinOrderAmt(200);
    setMaxDiscountAmt(500);
    setUsageLimit('');
    setFirstOrderOnly(false);
  };

  const startEditPromo = (promo) => {
    setEditingPromoId(promo.id);
    setCode(promo.code);
    setTitle(promo.title || '');
    setDiscountType(promo.discount_type);
    setDiscountValue(
      promo.discount_type === 'percent' ? promo.discount_value : promo.discount_value / 100,
    );
    setMinOrderAmt((promo.min_order_amt || 0) / 100);
    setMaxDiscountAmt(promo.max_discount_amt != null ? promo.max_discount_amt / 100 : '');
    setUsageLimit(promo.usage_limit != null ? promo.usage_limit : '');
    setFirstOrderOnly(Boolean(promo.first_order_only));
    setErrorMsg('');
    setStatusMsg('');
  };

  const handleSavePromo = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const payload = {
      code,
      title,
      discountType,
      discountValue: Number(discountValue),
      minOrderAmt: Number(minOrderAmt),
      maxDiscountAmt: maxDiscountAmt === '' ? null : Number(maxDiscountAmt),
      usageLimit: usageLimit === '' ? null : Number(usageLimit),
      firstOrderOnly,
    };

    try {
      if (editingPromoId) {
        await api.marketing.updatePromo(editingPromoId, payload);
        setStatusMsg(`Promo code "${code.toUpperCase()}" updated.`);
      } else {
        await api.marketing.createPromo(payload);
        setStatusMsg('Targeted promo code created!');
      }
      resetPromoForm();
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeletePromo = async (promo) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api.marketing.deletePromo(promo.id);
      if (editingPromoId === promo.id) resetPromoForm();
      setStatusMsg(`Deleted promo code "${promo.code}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const toggleStatus = async (promo) => {
    try {
      await api.marketing.togglePromoStatus(promo.id, !promo.is_active);
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const toggleBundleProduct = (rawId) => {
    const id = parseInternalProductId(rawId);
    setSelectedBundleItems((prev) => {
      const copy = { ...prev };
      if (copy[id]) delete copy[id];
      else copy[id] = 1;
      return copy;
    });
  };

  const changeBundleItemQty = (id, qty) => {
    const nextQty = Math.max(1, Math.min(20, Number(qty || 1)));
    setSelectedBundleItems((prev) => ({ ...prev, [id]: nextQty }));
  };

  const resetBundleForm = () => {
    setEditingBundleId(null);
    setBundleTitle('');
    setBundleDesc('');
    setSelectedBundleItems({});
    setBundlePrice('');
  };

  const startEditBundle = (bundle) => {
    setEditingBundleId(bundle.id);
    setBundleTitle(bundle.name || '');
    setBundleDesc(bundle.description || '');
    const map = {};
    for (const item of bundle.items || []) {
      map[item.product_id] = item.quantity;
    }
    setSelectedBundleItems(map);
    setBundlePrice(bundle.bundlePrice);
    setErrorMsg('');
    setStatusMsg('');
  };

  const handleSaveBundle = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const items = Object.entries(selectedBundleItems).map(([productId, quantity]) => ({
      productId: Number(productId),
      quantity: Number(quantity),
    }));

    const payload = {
      name: bundleTitle,
      description: bundleDesc,
      bundlePrice: Number(bundlePrice),
      items,
    };

    try {
      if (editingBundleId) {
        await api.marketing.updateBundle(editingBundleId, payload);
        setStatusMsg(`Bundle "${bundleTitle}" updated.`);
      } else {
        await api.marketing.createBundle(payload);
        setStatusMsg('Product bundle published!');
      }
      resetBundleForm();
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteBundle = async (bundle) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api.marketing.deleteBundle(bundle.id);
      if (editingBundleId === bundle.id) resetBundleForm();
      setStatusMsg(`Deleted bundle "${bundle.name}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleRunReminderBatch = async () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.marketing.dispatchReminders(2);
      setStatusMsg(
        `Reminder batch complete: ${res.abandonedCartRemindersSent} cart alert(s) and ${res.refillRemindersSent} refill alert(s) dispatched.`,
      );
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const selectedCount = Object.keys(selectedBundleItems).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Promotions, Bundles & Reminders</h1>
          <p className="text-sm text-slate-600">
            Create, edit, or remove targeted promo codes and custom-priced medicine bundles.
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={handleRunReminderBatch}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Bell className="h-4 w-4" /> Run Cart & Refill Reminder Batch
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create / Edit Promo Form */}
        <form onSubmit={handleSavePromo} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Plus className="h-4 w-4 text-teal-700" />
              {editingPromoId ? `Edit Promo Code (${code})` : 'Create Targeted Promo Code'}
            </h2>
            {editingPromoId && (
              <button
                type="button"
                onClick={resetPromoForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" /> Cancel Edit
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-600">Promo Code</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CARE15"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Campaign Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="First Order 15% Off"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Type</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (৳)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Value</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Min Order (৳)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={minOrderAmt}
                onChange={(e) => setMinOrderAmt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-600">Max Discount Cap (৳)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={maxDiscountAmt}
                onChange={(e) => setMaxDiscountAmt(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Usage Limit</label>
              <input
                type="number"
                min="1"
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="Unlimited"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={firstOrderOnly}
              onChange={(e) => setFirstOrderOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-700"
            />
            Restrict to first-time customers only
          </label>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            {editingPromoId ? (
              <>
                <Check className="h-4 w-4" /> Save Promo Changes
              </>
            ) : (
              'Publish Promo Code'
            )}
          </button>
        </form>

        {/* Create / Edit Bundle Form (Direct Pricing — No Coupon Link) */}
        <form onSubmit={handleSaveBundle} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Package className="h-4 w-4 text-teal-700" />
              {editingBundleId ? `Edit Bundle (${bundleTitle})` : 'Create Product Bundle'}
            </h2>
            {editingBundleId && (
              <button
                type="button"
                onClick={resetBundleForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" /> Cancel Edit
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-600">Bundle Title</label>
              <input
                required
                value={bundleTitle}
                onChange={(e) => setBundleTitle(e.target.value)}
                placeholder="Fever & Pain Relief Pack"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">
                Custom Bundle Price (৳)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={bundlePrice}
                onChange={(e) => setBundlePrice(e.target.value)}
                placeholder={bundleItemsSubtotal > 0 ? `e.g. ${Math.max(1, bundleItemsSubtotal - 5)}` : '40'}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">Description</label>
            <input
              value={bundleDesc}
              onChange={(e) => setBundleDesc(e.target.value)}
              placeholder="Monthly essentials bundled at a discounted pack price"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">
                Select Medicines in Bundle (min 2)
              </label>
              <span className="text-xs font-semibold text-slate-700">
                Items Sum: <span className="text-teal-700">৳{bundleItemsSubtotal.toFixed(2)}</span>
              </span>
            </div>

            <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {products.map((prod) => {
                const internalId = parseInternalProductId(prod.id);
                const isChecked = Boolean(selectedBundleItems[internalId]);
                return (
                  <div
                    key={prod.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${isChecked ? 'bg-teal-50/60' : 'hover:bg-slate-50'}`}
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleBundleProduct(prod.id)}
                      />
                      <span className="font-medium text-slate-800">{prod.name}</span>
                      <span className="text-slate-500">(৳{prod.price})</span>
                    </label>

                    {isChecked && (
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-500">Qty:</span>
                        <input
                          type="number"
                          min="1"
                          max="20"
                          value={selectedBundleItems[internalId]}
                          onChange={(e) => changeBundleItemQty(internalId, e.target.value)}
                          className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center text-xs font-semibold"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Price Comparison Preview */}
          {selectedCount >= 2 && (
            <div className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-teal-900">Customer Price Preview:</span>
              <div className="flex items-center gap-2">
                {numericBundlePrice > 0 && numericBundlePrice < bundleItemsSubtotal && (
                  <span className="text-slate-400 line-through">৳{bundleItemsSubtotal.toFixed(2)}</span>
                )}
                <span className="text-sm font-extrabold text-teal-800">
                  ৳{numericBundlePrice > 0 ? numericBundlePrice.toFixed(2) : bundleItemsSubtotal.toFixed(2)}
                </span>
                {liveBundleSavings > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                    Save ৳{liveBundleSavings.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={selectedCount < 2}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-300"
          >
            {editingBundleId ? (
              <>
                <Check className="h-4 w-4" /> Save Bundle Changes ({selectedCount} medicines)
              </>
            ) : (
              `Publish Bundle (${selectedCount} selected)`
            )}
          </button>
        </form>
      </div>

      {/* Existing Bundles List */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
          <Package className="h-4 w-4 text-teal-700" /> Published Product Bundles ({bundles.length})
        </h2>
        {bundles.length === 0 ? (
          <p className="text-sm text-slate-500">No bundles published yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {bundles.map((b) => (
              <div key={b.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{b.name}</h3>
                      {b.description && <p className="mt-0.5 text-xs text-slate-500">{b.description}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditBundle(b)}
                        title="Edit bundle"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-teal-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBundle(b)}
                        title="Delete bundle"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <ul className="mt-3 space-y-1 border-t border-slate-200/80 pt-2 text-xs text-slate-700">
                    {(b.items || []).map((item) => (
                      <li key={item.product_id} className="flex justify-between">
                        <span>{item.name} × {item.quantity}</span>
                        <span className="text-slate-500">৳{(item.price * item.quantity).toFixed(2)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
                  <div className="flex items-baseline gap-2">
                    {b.savings > 0 && (
                      <span className="text-xs text-slate-400 line-through">৳{b.originalTotal.toFixed(2)}</span>
                    )}
                    <span className="text-base font-extrabold text-teal-800">৳{b.bundlePrice.toFixed(2)}</span>
                  </div>
                  {b.savings > 0 && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Saves ৳{b.savings.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Existing Promos Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
          <Tag className="h-4 w-4 text-teal-700" /> Active & Scheduled Promo Codes ({promos.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">Code</th>
                <th className="py-2">Discount</th>
                <th className="py-2">Rules</th>
                <th className="py-2">Usage</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {promos.map((p) => (
                <tr key={p.id}>
                  <td className="py-3">
                    <div className="font-mono font-bold text-teal-800">{p.code}</div>
                    {p.title && p.title !== p.code && (
                      <div className="text-xs text-slate-500">{p.title}</div>
                    )}
                  </td>
                  <td className="py-3">
                    {p.discount_type === 'percent' ? `${p.discount_value}%` : `৳${p.discount_value / 100}`}
                  </td>
                  <td className="py-3 text-xs text-slate-600">
                    Min ৳{p.min_order_amt / 100}
                    {p.max_discount_amt ? ` · Cap ৳${p.max_discount_amt / 100}` : ''}
                    {p.first_order_only ? ' · First Order Only' : ''}
                  </td>
                  <td className="py-3 text-xs">
                    {p.used_count} / {p.usage_limit ?? '∞'}
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      onClick={() => toggleStatus(p)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700"
                    >
                      {p.is_active ? (
                        <ToggleRight className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <ToggleLeft className="h-5 w-5 text-slate-400" />
                      )}
                      {p.is_active ? 'Active' : 'Paused'}
                    </button>
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditPromo(p)}
                        title="Edit promo"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePromo(p)}
                        title="Delete promo"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {promos.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No promo codes created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}