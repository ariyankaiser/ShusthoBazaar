import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, PackagePlus, Search, ShoppingBag, Sparkles, Store } from 'lucide-react';
import { api } from '../../services/api';
import { useCart } from '../../context/cartState';
import { useAuth } from '../../context/authState';

export default function Bundles() {
  const { addBundleToCart, totalItems } = useCart();
  const { user } = useAuth();

  const [bundles, setBundles] = useState([]);
  const [selectedPharmacy, setSelectedPharmacy] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    api.marketing.listBundles()
      .then((res) => {
        if (active) {
          setBundles(res.bundles || []);
          setErrorMsg('');
        }
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const pharmacies = useMemo(() => {
    const names = new Set(bundles.map((b) => b.seller_name).filter(Boolean));
    return [...names];
  }, [bundles]);

  const filteredBundles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bundles.filter((b) => {
      if (selectedPharmacy !== 'all' && b.seller_name !== selectedPharmacy) return false;
      if (!q) return true;
      const inTitle = (b.name || b.title || '').toLowerCase().includes(q);
      const inDesc = (b.description || '').toLowerCase().includes(q);
      const inPharmacy = (b.seller_name || '').toLowerCase().includes(q);
      const inItems = (b.items || []).some((it) => (it.name || '').toLowerCase().includes(q));
      return inTitle || inDesc || inPharmacy || inItems;
    });
  }, [bundles, selectedPharmacy, query]);

  const handleAddBundle = async (bundle) => {
    if (!user) {
      setErrorMsg('Please sign in with a customer account to add bundles to your cart.');
      setStatusMsg('');
      return;
    }
    try {
      await addBundleToCart(bundle.id, 1);
      setStatusMsg(`Added "${bundle.name || bundle.title}" to your cart!`);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.message);
      setStatusMsg('');
    }
  };

    if (loading) {
        return (
        <div className="max-w-7xl mx-auto px-4 py-8 min-h-[65vh] space-y-6" role="status" aria-label="Loading healthcare bundles">
            <div className="space-y-2">
            <div className="h-4 w-36 rounded bg-slate-200 animate-pulse" />
            <div className="h-8 w-64 rounded bg-slate-200 animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-slate-100 animate-pulse" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
                <div key={n} className="h-64 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="h-5 w-2/3 rounded bg-slate-200 animate-pulse" />
                <div className="h-4 w-1/3 rounded bg-slate-100 animate-pulse" />
                <div className="h-24 rounded-xl bg-slate-50 animate-pulse" />
                </div>
            ))}
            </div>
        </div>
        );
    }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
            <Sparkles className="w-4 h-4" /> Curated Pharmacy Packs
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-1">Care & Wellness Bundles</h1>
          <p className="text-sm text-slate-600 mt-1">
            Save on curated multi-medicine packs from Lazz Pharma and partner pharmacies. Promo codes can still stack at checkout.
          </p>
        </div>

        {totalItems > 0 && (
          <Link
            to="/cart"
            className="inline-flex items-center gap-2 self-start rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 shadow-xs"
          >
            <ShoppingBag className="w-4 h-4" /> View Cart ({totalItems})
          </Link>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-800 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <Link to="/cart" className="font-bold underline shrink-0">Go to Cart →</Link>
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Search & Pharmacy Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bundles by name, medicine, or pharmacy…"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => setSelectedPharmacy('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              selectedPharmacy === 'all'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Pharmacies ({bundles.length})
          </button>
          {pharmacies.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSelectedPharmacy(name)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedPharmacy === name
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      {/* Bundles Grid */}
      {filteredBundles.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">No matching bundles found</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Try clearing your search filter or browse individual medicines in the Product Catalog.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredBundles.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-teal-300 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-slate-900 text-base">{b.name || b.title}</h2>
                    {b.seller_name && (
                      <p className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 mt-1">
                        <Store className="w-3.5 h-3.5" /> {b.seller_name}
                      </p>
                    )}
                  </div>
                  {b.savings > 0 && (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      Save ৳{b.savings}
                    </span>
                  )}
                </div>

                {b.description && (
                  <p className="text-xs text-slate-600 leading-relaxed">{b.description}</p>
                )}

                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Included Medicines ({(b.items || []).length})
                  </p>
                  <ul className="space-y-1 text-xs text-slate-700">
                    {(b.items || []).map((it) => (
                      <li key={it.product_id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{it.name} × {it.quantity}</span>
                        <span className="text-slate-500 shrink-0">৳{it.price * it.quantity}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Bundle Price</p>
                  <div className="flex items-baseline gap-2">
                    {b.savings > 0 && (
                      <span className="text-xs text-slate-400 line-through">৳{b.originalTotal}</span>
                    )}
                    <span className="text-xl font-extrabold text-teal-800">৳{b.bundlePrice}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddBundle(b)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 shadow-xs transition-colors"
                >
                  <PackagePlus className="w-4 h-4" /> Add Bundle
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}