import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Compass,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react';
import PharmacyClickMap from '../../components/customer/PharmacyClickMap';
import { api } from '../../services/api';
import { useAuth } from '../../context/authState';
import { useAddresses } from '../../context/addressState';
import { taka } from '../../utils/format';

const AREA_PRESETS = [
  { id: 'dhanmondi', label: 'Dhanmondi 27, Dhaka', lat: 23.7465, lng: 90.3760 },
  { id: 'farmgate', label: 'Farmgate, Dhaka', lat: 23.7561, lng: 90.3872 },
  { id: 'mirpur10', label: 'Mirpur 10, Dhaka', lat: 23.8069, lng: 90.3687 },
  { id: 'gulshan2', label: 'Gulshan 2, Dhaka', lat: 23.7925, lng: 90.4078 },
];

const RADIUS_OPTIONS = [1, 2, 3, 5, 10, 20, 50];

function projectPin(originLat, originLng, targetLat, targetLng, radiusKm) {
  const maxR = Math.max(radiusKm, 1);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos((originLat * Math.PI) / 180);
  const dxKm = (targetLng - originLng) * kmPerDegLng;
  const dyKm = (targetLat - originLat) * kmPerDegLat;
  const normX = Math.max(-1, Math.min(1, dxKm / maxR));
  const normY = Math.max(-1, Math.min(1, dyKm / maxR));
  return {
    x: 160 + normX * 115,
    y: 130 - normY * 95,
  };
}

export default function NearbyPharmacies() {
  const { user } = useAuth();
  const { addresses } = useAddresses();

  const [coords, setCoords] = useState({ lat: 23.7465, lng: 90.3760, label: 'Dhanmondi 27, Dhaka' });
  const [radiusKm, setRadiusKm] = useState(5);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [pharmacies, setPharmacies] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loadedKey, setLoadedKey] = useState('');
  const [geoStatus, setGeoStatus] = useState('');
  const [error, setError] = useState('');

  const requestKey = `${coords.lat}:${coords.lng}:${radiusKm}:${debouncedQuery}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    api.pharmacies
      .nearby({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        q: debouncedQuery,
      })
      .then((res) => {
        if (!active) return;
        const rows = res.pharmacies || [];
        setPharmacies(rows);
        setSelectedId((prev) => (rows.some((p) => p.id === prev) ? prev : rows[0]?.id || ''));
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
  }, [coords.lat, coords.lng, radiusKm, debouncedQuery, requestKey]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser GPS is unavailable. Pick a saved address or Dhaka preset instead.');
      return;
    }
    setGeoStatus('Detecting your current location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setCoords({ lat, lng, label: `GPS (${lat}, ${lng})` });
        setGeoStatus('Location updated from GPS.');
      },
      () => {
        setGeoStatus('Location permission denied. Using Dhaka area preset.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const selectedPharmacy = useMemo(
    () => pharmacies.find((p) => p.id === selectedId) || pharmacies[0] || null,
    [pharmacies, selectedId],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      {/* Hero Banner */}
      <div className="mb-6 rounded-2xl bg-gradient-to-r from-teal-800 to-teal-900 p-7 text-white shadow-md">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-teal-200">
          <Compass className="h-4 w-4 text-teal-300" /> Hyper-Local Pharmacy Radar
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Nearby Pharmacy Discovery</h1>
        <p className="mt-2 max-w-2xl text-sm text-teal-100">
          Find verified open pharmacies within walking distance, check real-time distance and walking time, and filter by medicine availability.
        </p>
      </div>

      {/* Location & Filter Controls */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Your Location ({coords.label})
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleUseGps}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Navigation className="h-3.5 w-3.5" /> Use GPS
              </button>
              <select
                aria-label="Dhaka area preset"
                value={AREA_PRESETS.find((p) => p.lat === coords.lat && p.lng === coords.lng)?.id || ''}
                onChange={(e) => {
                  const preset = AREA_PRESETS.find((p) => p.id === e.target.value);
                  if (preset) {
                    setCoords({ lat: preset.lat, lng: preset.lng, label: preset.label });
                    setGeoStatus('');
                  }
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
              >
                <option value="">Choose Dhaka area…</option>
                {AREA_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.label}</option>
                ))}
              </select>
            </div>
            {user?.role === 'customer' && addresses?.length > 0 && (
              <div className="mt-2">
                <select
                  aria-label="Use saved address"
                  defaultValue=""
                  onChange={(e) => {
                    const addr = addresses.find((a) => a.id === e.target.value);
                    if (addr) {
                      setCoords({
                        lat: Number(addr.latitude ?? 23.7465),
                        lng: Number(addr.longitude ?? 90.3760),
                        label: `${addr.label || addr.area || addr.city}`,
                      });
                      setGeoStatus('');
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-teal-600"
                >
                  <option value="">Or pick a saved delivery address…</option>
                  {addresses.map((addr) => (
                    <option key={addr.id} value={addr.id}>
                      {addr.label || 'Address'} — {addr.street}, {addr.city}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {geoStatus && <p className="mt-1.5 text-xs text-teal-700">{geoStatus}</p>}
          </div>

          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Filter by Medicine in Stock
            </label>
            <div className="relative mt-1.5">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="e.g. Napa, Seclo, Ceevit..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:bg-white"
              />
            </div>
          </div>

          <div className="lg:col-span-4">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Walking Radius: <strong className="text-teal-800">{radiusKm} km</strong>
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {RADIUS_OPTIONS.map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => setRadiusKm(km)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    radiusKm === km
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </p>
      )}

      <PharmacyClickMap
        center={coords}
        radiusKm={radiusKm}
        pharmacies={pharmacies}
        selectedId={selectedPharmacy?.id}
        onSelect={setSelectedId}
        onPick={(lat, lng) => setCoords({ lat, lng, label: `Map point (${lat}, ${lng})` })}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Interactive Walking-Radius Map View */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Walking-Distance Map</h2>
              <p className="text-xs text-slate-500">
                Center: {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)} • Radius {radiusKm} km
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              {pharmacies.length} found
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <svg viewBox="0 0 320 260" className="h-64 w-full" role="img" aria-label="Nearby pharmacy radar map">
              {/* Background grid */}
              <defs>
                <pattern id="radar-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#e2e8f0" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="320" height="260" fill="url(#radar-grid)" />

              {/* Walking radius circles */}
              <circle cx="160" cy="130" r="95" fill="rgba(13, 148, 136, 0.06)" stroke="#0d9488" strokeDasharray="4 4" strokeWidth="1.5" />
              <circle cx="160" cy="130" r="48" fill="rgba(13, 148, 136, 0.05)" stroke="#99f6e4" strokeDasharray="3 3" strokeWidth="1" />
              <text x="160" y="29" textAnchor="middle" fontSize="9" fill="#0f766e" fontWeight="600">
                {radiusKm} km boundary
              </text>

              {/* Origin Pin (Customer) */}
              <circle cx="160" cy="130" r="7" fill="#0f172a" stroke="#ffffff" strokeWidth="2" />
              <text x="160" y="147" textAnchor="middle" fontSize="9" fill="#0f172a" fontWeight="700">
                You
              </text>

              {/* Pharmacy Pins */}
              {pharmacies.map((pharmacy) => {
                const { x, y } = projectPin(coords.lat, coords.lng, pharmacy.latitude, pharmacy.longitude, radiusKm);
                const isSelected = selectedPharmacy?.id === pharmacy.id;
                return (
                  <g
                    key={pharmacy.id}
                    onClick={() => setSelectedId(pharmacy.id)}
                    className="cursor-pointer"
                  >
                    <line x1="160" y1="130" x2={x} y2={y} stroke={isSelected ? '#0f766e' : '#cbd5e1'} strokeWidth={isSelected ? 1.5 : 1} strokeDasharray="2 2" />
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 9 : 7}
                      fill={isSelected ? '#0f766e' : '#14b8a6'}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={x}
                      y={y - 12}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#0f172a"
                      fontWeight={isSelected ? '700' : '600'}
                    >
                      {pharmacy.storeName.split(' ').slice(0, 2).join(' ')} ({pharmacy.distanceKm} km)
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {selectedPharmacy ? (
            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/60 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Selected Pharmacy</p>
                  <h3 className="mt-0.5 text-sm font-bold text-slate-900">{selectedPharmacy.storeName}</h3>
                  <p className="text-xs text-slate-600">{selectedPharmacy.addressLine}, {selectedPharmacy.city}</p>
                </div>
                <span className="rounded-full bg-teal-700 px-2.5 py-1 text-xs font-bold text-white">
                  {selectedPharmacy.distanceKm} km
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Footprints className="h-3.5 w-3.5 text-teal-700" /> ~{selectedPharmacy.walkingMinutes} min walk
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedPharmacy.latitude},${selectedPharmacy.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                >
                  Open in Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              Select a wider radius or clear the medicine filter to see pharmacies on the map.
            </p>
          )}
        </section>

        {/* Pharmacy Result List */}
        <section className="space-y-4 lg:col-span-7">
          {loading ? (
            <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              Scanning verified pharmacies near {coords.label}…
            </div>
          ) : pharmacies.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Store className="mx-auto h-10 w-10 text-slate-400" />
              <h2 className="mt-3 text-lg font-bold text-slate-900">No open pharmacies within {radiusKm} km</h2>
              <p className="mt-1 text-sm text-slate-600">
                Try increasing the walking radius (e.g. 10 km) or clearing the medicine search filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRadiusKm(10);
                  setSearchInput('');
                }}
                className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Expand to 10 km
              </button>
            </div>
          ) : (
            pharmacies.map((pharmacy) => {
              const isSelected = selectedPharmacy?.id === pharmacy.id;
              return (
                <article
                  key={pharmacy.id}
                  onClick={() => setSelectedId(pharmacy.id)}
                  className={`cursor-pointer rounded-2xl border bg-white p-5 shadow-xs transition ${
                    isSelected ? 'border-teal-500 ring-2 ring-teal-500/15' : 'border-slate-200 hover:border-teal-300'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900">{pharmacy.storeName}</h3>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <Clock className="h-3 w-3" /> Open Now
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                          <ShieldCheck className="h-3 w-3" /> {pharmacy.licenseNo}
                        </span>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-600">
                        <MapPin className="h-4 w-4 text-teal-700" />
                        {pharmacy.addressLine}, {pharmacy.city}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {pharmacy.hoursLabel} • {pharmacy.activeProductCount} medicines in stock
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-row gap-2 sm:flex-col sm:items-end">
                      <span className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
                        {pharmacy.distanceKm} km away
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                        <Footprints className="h-3.5 w-3.5" /> ~{pharmacy.walkingMinutes} min walk
                      </span>
                    </div>
                  </div>

                  {pharmacy.matchingProducts?.length > 0 && (
                    <div className="mt-4 rounded-xl bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Matching Medicines Available
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {pharmacy.matchingProducts.map((item) => (
                          <Link
                            key={item.id}
                            to={`/products/${item.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-teal-400"
                          >
                            <span>{item.name}</span>
                            <span className="font-bold text-teal-700">{taka(item.price)}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${pharmacy.latitude},${pharmacy.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-teal-700"
                    >
                      Directions <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <Link
                      to={`/pharmacies/${pharmacy.id}?lat=${coords.lat}&lng=${coords.lng}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Browse Pharmacy Medicines →
                    </Link>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
