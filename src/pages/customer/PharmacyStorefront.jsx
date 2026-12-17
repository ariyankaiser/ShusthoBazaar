import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, ExternalLink, Footprints, MapPin, Search, ShieldCheck, Store } from 'lucide-react';
import { api } from '../../services/api';
import ProductCard from '../../components/customer/ProductCard';

export default function PharmacyStorefront() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const lat = searchParams.get('lat');
  const lng = searchParams.get('lng');

  const [pharmacy, setPharmacy] = useState(null);
  const [products, setProducts] = useState([]);
  const [filter, setFilter] = useState('');
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');

  const requestKey = `${id}:${lat || ''}:${lng || ''}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const params = lat && lng ? { lat, lng } : {};
    api.pharmacies
      .get(id, params)
      .then((res) => {
        if (!active) return;
        setPharmacy(res.pharmacy);
        setProducts(res.products || []);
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
  }, [id, lat, lng, requestKey]);

  const visibleProducts = products.filter((p) => {
    if (!filter.trim()) return true;
    const term = filter.trim().toLowerCase();
    return p.name.toLowerCase().includes(term) || p.generic.toLowerCase().includes(term);
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <Link
        to="/pharmacies"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Nearby Pharmacies
      </Link>

      {loading ? (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading pharmacy storefront…
        </p>
      ) : error ? (
        <div role="alert" className="rounded-2xl bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : pharmacy ? (
        <>
          <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <Store className="h-5 w-5" />
                  </span>
                  <h1 className="text-2xl font-bold text-slate-900">{pharmacy.storeName}</h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    <Clock className="h-3.5 w-3.5" /> Open Now
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                    <ShieldCheck className="h-3.5 w-3.5" /> {pharmacy.licenseNo}
                  </span>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-teal-700" />
                  {pharmacy.addressLine}, {pharmacy.city} • {pharmacy.hoursLabel}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {pharmacy.distanceKm !== null && (
                  <div className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">
                    {pharmacy.distanceKm} km away
                    <span className="ml-2 inline-flex items-center gap-1 font-normal text-teal-200">
                      <Footprints className="h-3.5 w-3.5" /> ~{pharmacy.walkingMinutes} min walk
                    </span>
                  </div>
                )}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${pharmacy.latitude},${pharmacy.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </section>

          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Available Medicines ({visibleProducts.length})
            </h2>
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter this pharmacy's medicines..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {visibleProducts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No matching in-stock medicines found at this pharmacy.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
