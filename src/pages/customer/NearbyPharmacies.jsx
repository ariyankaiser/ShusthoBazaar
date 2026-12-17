
import { useCallback, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './NearbyPharmacies.css';

const DHAKA_CENTER = [23.8103, 90.4125];

const pharmacyIcon = new L.Icon({
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function MapClickHandler({ onChooseLocation }) {
  useMapEvents({
    click(event) {
      onChooseLocation({
        latitude: event.latlng.lat,
        longitude: event.latlng.lng,
      });
    },
  });

  return null;
}

export default function NearbyPharmacies() {
  const [location, setLocation] = useState(null);
  const [mapCenter, setMapCenter] = useState(DHAKA_CENTER);
  const [radiusKm, setRadiusKm] = useState(5);
  const [pharmacies, setPharmacies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [locationMessage, setLocationMessage] = useState(
    'Allow location access or click on the map to choose a search location.',
  );

  const searchPharmacies = useCallback(async (latitude, longitude, radius) => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        radiusKm: String(radius),
      });

      const response = await fetch(`/api/pharmacies/nearby?${params.toString()}`, {
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Could not load nearby pharmacies.');
      }

      setPharmacies(data.pharmacies || []);
    } catch (requestError) {
      setPharmacies([]);
      setError(requestError.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  const chooseLocation = useCallback((nextLocation) => {
    setLocation(nextLocation);
    setMapCenter([nextLocation.latitude, nextLocation.longitude]);
    setLocationMessage('Search location selected.');
    searchPharmacies(nextLocation.latitude, nextLocation.longitude, radiusKm);
  }, [radiusKm, searchPharmacies]);

  const findMyLocation = () => {
    setError('');

    if (!navigator.geolocation) {
      setLocationMessage('Your browser does not support location services. Click on the map to choose a location.');
      return;
    }

    setLocationMessage('Getting your current location...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        chooseLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationMessage('Your current location is being used.');
      },
      (geoError) => {
        if (geoError.code === 1) {
          setLocationMessage('Location permission was denied. Click on the map to choose your location.');
        } else if (geoError.code === 2) {
          setLocationMessage('Your location is unavailable. Click on the map to choose a location.');
        } else {
          setLocationMessage('Location request timed out. You can choose a location on the map.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000,
      },
    );
  };

  const changeRadius = (event) => {
    const nextRadius = Number(event.target.value);
    setRadiusKm(nextRadius);

    if (location) {
      searchPharmacies(location.latitude, location.longitude, nextRadius);
    }
  };

  return (
    <div className="nearby-page">
      <div className="nearby-heading">
        <div>
          <p className="nearby-eyebrow">SHUSTHOBAZAAR LOCATION SERVICES</p>
          <h1>Nearby Pharmacies</h1>
          <p className="nearby-description">
            Find registered and approved ShusthoBazaar pharmacies near your location.
          </p>
        </div>

        <button
          type="button"
          className="locate-button"
          onClick={findMyLocation}
          disabled={loading}
        >
          <span aria-hidden="true">⌖</span>
          Use my location
        </button>
      </div>

      <div className="nearby-controls">
        <label htmlFor="pharmacy-radius">Search radius</label>
        <select
          id="pharmacy-radius"
          value={radiusKm}
          onChange={changeRadius}
        >
          <option value={1}>1 km</option>
          <option value={2}>2 km</option>
          <option value={5}>5 km</option>
          <option value={10}>10 km</option>
          <option value={20}>20 km</option>
          <option value={50}>50 km</option>
        </select>
        <span className="nearby-hint">
          You can also click anywhere on the map to search around that point.
        </span>
      </div>

      <p className="location-message" aria-live="polite">
        {locationMessage}
      </p>

      {error && (
        <div className="nearby-error" role="alert">
          {error}
        </div>
      )}

      <div className="nearby-content">
        <section className="nearby-map-section" aria-label="Pharmacy map">
          <MapContainer
            key={`${mapCenter[0]}-${mapCenter[1]}`}
            center={mapCenter}
            zoom={13}
            scrollWheelZoom
            className="nearby-map"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <MapClickHandler onChooseLocation={chooseLocation} />

            {location && (
              <Marker position={[location.latitude, location.longitude]}>
                <Popup>Your selected search location</Popup>
              </Marker>
            )}

            {pharmacies.map((pharmacy) => (
              <Marker
                key={pharmacy.id}
                position={[pharmacy.latitude, pharmacy.longitude]}
                icon={pharmacyIcon}
              >
                <Popup>
                  <strong>{pharmacy.name}</strong>
                  <br />
                  {pharmacy.address}, {pharmacy.city}
                  <br />
                  {pharmacy.distanceKm} km away
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </section>

        <section className="nearby-results" aria-label="Nearby pharmacy results">
          <div className="results-heading">
            <div>
              <h2>Pharmacies near you</h2>
              <p>
                {location
                  ? `${pharmacies.length} approved pharmacy result${pharmacies.length === 1 ? '' : 's'}`
                  : 'Choose a search location to see results.'}
              </p>
            </div>
            {loading && <span className="loading-label">Searching...</span>}
          </div>

          {!location && (
            <div className="nearby-empty">
              Select <strong>Use my location</strong> or click on the map to begin.
            </div>
          )}

          {location && !loading && !error && pharmacies.length === 0 && (
            <div className="nearby-empty">
              No approved ShusthoBazaar pharmacies were found within {radiusKm} km.
              Try increasing the search radius or choosing another location.
            </div>
          )}

          {pharmacies.map((pharmacy) => (
            <article className="pharmacy-card" key={pharmacy.id}>
              <div className="pharmacy-card-top">
                <div className="pharmacy-symbol" aria-hidden="true">+</div>
                <div className="pharmacy-details">
                  <h3>{pharmacy.name}</h3>
                  <p>{pharmacy.address}, {pharmacy.city}</p>
                </div>
              </div>
              <div className="pharmacy-card-bottom">
                <span className="approved-label">Approved pharmacy</span>
                <strong>{pharmacy.distanceKm} km away</strong>
              </div>
            </article>
          ))}

          <p className="distance-disclaimer">
            Distances are straight-line estimates, not walking-route distances.
          </p>
        </section>
      </div>
    </div>
  );
}
