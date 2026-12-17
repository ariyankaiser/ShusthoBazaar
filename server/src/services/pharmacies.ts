import { db } from '../../db/index.js';
import { AppError } from '../middleware/errors.js';
import { publicProductId, publicSellerId } from '../utils/ids.js';
import { mapProduct } from './catalogue.js';
import { haversineKm } from './delivery.js';

export const DEFAULT_CUSTOMER_LAT = 23.7465;
export const DEFAULT_CUSTOMER_LNG = 90.3760;
const WALKING_SPEED_KMH = 5;

export type NearbyPharmacyQuery = {
  lat?: number;
  lng?: number;
  radiusKm?: number;
  q?: string;
};

function estimateWalkingMinutes(distanceKm: number) {
  return Math.max(1, Math.round((distanceKm / WALKING_SPEED_KMH) * 60));
}

function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, '\\$&');
}

export function listNearbyPharmacies(query: NearbyPharmacyQuery = {}) {
  const lat = query.lat ?? DEFAULT_CUSTOMER_LAT;
  const lng = query.lng ?? DEFAULT_CUSTOMER_LNG;
  const radiusKm = query.radiusKm ?? 3;
  const search = (query.q || '').trim();

  const sellers = db
    .prepare(
      `SELECT s.id, s.pharmacy_name, s.drug_license_no, s.address_line, s.city,
              s.latitude, s.longitude, s.status, u.full_name AS owner_name, u.phone AS contact_phone,
              (SELECT COUNT(*)
               FROM products p
               WHERE p.seller_id = s.id AND p.is_active = 1 AND p.stock_qty > 0) AS active_product_count
       FROM sellers s
       JOIN users u ON u.id = s.user_id
       WHERE s.status = 'approved'`,
    )
    .all() as any[];

  const matchesBySeller = new Map<number, any[]>();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    const matchedRows = db
      .prepare(
        `SELECT p.id, p.seller_id, p.name, p.generic_name, p.price, p.stock_qty, p.requires_prescription
         FROM products p
         WHERE p.is_active = 1 AND p.stock_qty > 0
           AND (p.name LIKE ? ESCAPE '\\' OR p.generic_name LIKE ? ESCAPE '\\')
         ORDER BY p.name ASC`,
      )
      .all(pattern, pattern) as any[];

    for (const row of matchedRows) {
      const list = matchesBySeller.get(row.seller_id) || [];
      list.push({
        id: publicProductId(row.id),
        name: row.name,
        generic: row.generic_name || '',
        price: row.price / 100,
        stock: row.stock_qty,
        requiresPrescription: Boolean(row.requires_prescription),
      });
      matchesBySeller.set(row.seller_id, list);
    }
  }

  const pharmacies = sellers
    .map((seller) => {
      const distanceKm = haversineKm(lat, lng, Number(seller.latitude), Number(seller.longitude));
      const matchingProducts = search ? matchesBySeller.get(seller.id) || [] : [];
      return {
        id: publicSellerId(seller.id),
        storeName: seller.pharmacy_name,
        licenseNo: seller.drug_license_no,
        addressLine: seller.address_line,
        city: seller.city,
        latitude: Number(seller.latitude),
        longitude: Number(seller.longitude),
        ownerName: seller.owner_name,
        contactPhone: seller.contact_phone || '16247',
        isOpen: true,
        hoursLabel: 'Open now • 8:00 AM - 11:30 PM',
        activeProductCount: seller.active_product_count,
        distanceKm,
        walkingMinutes: estimateWalkingMinutes(distanceKm),
        matchingProducts,
      };
    })
    .filter((pharmacy) => pharmacy.distanceKm <= radiusKm)
    .filter((pharmacy) => (!search ? true : pharmacy.matchingProducts.length > 0))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.storeName.localeCompare(b.storeName));

  return {
    origin: {
      latitude: lat,
      longitude: lng,
      radiusKm,
    },
    pharmacies,
  };
}

export function getPharmacyDetail(sellerId: number, coords?: { lat?: number; lng?: number }) {
  const seller = db
    .prepare(
      `SELECT s.id, s.pharmacy_name, s.drug_license_no, s.address_line, s.city,
              s.latitude, s.longitude, s.status, u.full_name AS owner_name, u.phone AS contact_phone
       FROM sellers s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.status = 'approved'`,
    )
    .get(sellerId) as any;

  if (!seller) {
    throw new AppError(404, 'Pharmacy not found.');
  }

  const products = db
    .prepare(
      `SELECT p.id, p.name, p.generic_name, p.description, p.price, p.stock_qty,
              p.requires_prescription, p.is_active, c.name AS category,
              s.id AS seller_id, s.pharmacy_name AS seller_name,
              (SELECT image_url FROM product_images pi
               WHERE pi.product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN sellers s ON s.id = p.seller_id
       WHERE p.seller_id = ? AND p.is_active = 1 AND p.stock_qty > 0
       ORDER BY p.name ASC`,
    )
    .all(sellerId)
    .map(mapProduct);

  const hasCoords = coords?.lat !== undefined && coords?.lng !== undefined;
  const distanceKm = hasCoords
    ? haversineKm(coords.lat!, coords.lng!, Number(seller.latitude), Number(seller.longitude))
    : null;

  return {
    pharmacy: {
      id: publicSellerId(seller.id),
      storeName: seller.pharmacy_name,
      licenseNo: seller.drug_license_no,
      addressLine: seller.address_line,
      city: seller.city,
      latitude: Number(seller.latitude),
      longitude: Number(seller.longitude),
      ownerName: seller.owner_name,
      contactPhone: seller.contact_phone || '16247',
      isOpen: true,
      hoursLabel: 'Open now • 8:00 AM - 11:30 PM',
      activeProductCount: products.length,
      distanceKm,
      walkingMinutes: distanceKm !== null ? estimateWalkingMinutes(distanceKm) : null,
    },
    products,
  };
}
