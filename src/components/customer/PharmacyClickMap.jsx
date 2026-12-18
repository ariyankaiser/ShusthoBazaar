import { useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function ClickToSearch({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(Number(event.latlng.lat.toFixed(4)), Number(event.latlng.lng.toFixed(4)));
    },
  });
  return null;
}

function Recenter({ lat, lng }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng]);
  }, [map, lat, lng]);
  return null;
}

export default function PharmacyClickMap({ center, radiusKm, pharmacies, selectedId, onSelect, onPick }) {
  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <h2 className="text-base font-bold text-slate-900">Pick a spot on the map</h2>
      <p className="mb-3 text-xs text-slate-500">Click anywhere on the map to search around that point.</p>
      <div className="relative z-0 overflow-hidden rounded-xl border border-slate-200">
        <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: 320, width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToSearch onPick={onPick} />
          <Recenter lat={center.lat} lng={center.lng} />
          <Circle center={[center.lat, center.lng]} radius={radiusKm * 1000} pathOptions={{ color: '#0d9488', fillOpacity: 0.05 }} />
          <CircleMarker center={[center.lat, center.lng]} radius={7} pathOptions={{ color: '#0f172a', fillOpacity: 1 }} />
          {pharmacies.map((pharmacy) => (
            <CircleMarker
              key={pharmacy.id}
              center={[pharmacy.latitude, pharmacy.longitude]}
              radius={pharmacy.id === selectedId ? 11 : 8}
              pathOptions={{ color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 0.9 }}
              bubblingMouseEvents={false}
              eventHandlers={{ click: () => onSelect(pharmacy.id) }}
            >
              <Popup>{pharmacy.storeName} · {pharmacy.distanceKm} km</Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
    </section>
  );
}
