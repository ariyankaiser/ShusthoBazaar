import fs from 'node:fs';
import path from 'node:path';
import { db } from '../../db/index.js';
import { config } from '../../config/index.js';
import { AppError } from '../middleware/errors.js';
import { AuthUser } from '../security/auth.guards.js';
import { parseAddressId, parsePrescriptionId, publicSellerId } from '../utils/ids.js';
import { haversineKm } from './delivery.js';
import { DEFAULT_CUSTOMER_LAT, DEFAULT_CUSTOMER_LNG } from './pharmacies.js';

function assertBroadcastPrescription(prescriptionId: number, customerId: number) {
  const row = db
    .prepare('SELECT id FROM prescriptions WHERE id = ? AND customer_id = ?')
    .get(prescriptionId, customerId);
  if (!row) throw new AppError(404, 'Prescription not found.');
}

function resolveBroadcastSellerScope(auth: AuthUser, requestedSellerId: number | null) {
  if (auth.role === 'seller') {
    if (!auth.sellerId) throw new AppError(403, 'This account is not linked to a pharmacy.');
    if (requestedSellerId && requestedSellerId !== auth.sellerId) throw new AppError(404, 'Seller not found.');
    return auth.sellerId;
  }
  if (requestedSellerId) {
    const seller = db.prepare('SELECT id FROM sellers WHERE id = ?').get(requestedSellerId);
    if (!seller) throw new AppError(404, 'Seller not found.');
  }
  return requestedSellerId;
}

export function publicBroadcastId(id: number) {
  return `UB-${String(id).padStart(6, '0')}`;
}

export function parseBroadcastId(value: string) {
  const match = /^UB-(\d+)$/i.exec(String(value));
  if (!match) throw new AppError(400, 'Invalid broadcast ID.');
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(400, 'Invalid broadcast ID.');
  return id;
}

export function publicQuoteId(id: number) {
  return `BQ-${String(id).padStart(6, '0')}`;
}

export function parseQuoteId(value: string) {
  const match = /^BQ-(\d+)$/i.exec(String(value));
  if (!match) throw new AppError(400, 'Invalid quote ID.');
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(400, 'Invalid quote ID.');
  return id;
}

function mapQuote(row: any) {
  return {
    id: publicQuoteId(row.id),
    sellerId: publicSellerId(row.seller_id),
    storeName: row.pharmacy_name,
    addressLine: row.address_line,
    city: row.city,
    distanceKm: Number(row.distance_km ?? 0),
    status: row.status,
    quotedTotal: Number((row.quoted_total / 100).toFixed(2)),
    deliveryEtaMins: row.delivery_eta_mins,
    notes: row.notes || '',
    updatedAt: row.updated_at,
  };
}

function mapBroadcast(row: any, includeQuotes = true) {
  const quotes = includeQuotes
    ? db
        .prepare(
          `SELECT bq.*, s.pharmacy_name, s.address_line, s.city, bt.distance_km
           FROM broadcast_quotes bq
           JOIN sellers s ON s.id = bq.seller_id
           LEFT JOIN broadcast_targets bt ON bt.broadcast_id = bq.broadcast_id AND bt.seller_id = bq.seller_id
           WHERE bq.broadcast_id = ?
           ORDER BY CASE bq.status WHEN 'accepted' THEN 0 WHEN 'quoted' THEN 1 ELSE 2 END,
                    bq.quoted_total ASC, bq.delivery_eta_mins ASC`,
        )
        .all(row.id)
        .map(mapQuote)
    : [];

  return {
    id: publicBroadcastId(row.id),
    medicineNotes: row.medicine_notes,
    urgencyLevel: row.urgency_level,
    radiusKm: Number(row.radius_km),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    status: row.status,
    acceptedQuoteId: row.accepted_quote_id ? publicQuoteId(row.accepted_quote_id) : null,
    targetCount: Number(row.target_count ?? 0),
    quoteCount: Number(row.quote_count ?? quotes.length),
    createdAt: row.created_at,
    customerName: row.customer_name || undefined,
    prescription: row.prescription_id
      ? {
          fileName: row.prescription_file_name,
          fileType: row.prescription_file_type,
          fileUrl: `/api/broadcasts/${publicBroadcastId(row.id)}/prescription-file`,
        }
      : null,
    quotes,
  };
}

export type CreateBroadcastInput = {
  medicineNotes: string;
  prescriptionId?: string;
  addressId?: string;
  lat?: number;
  lng?: number;
  radiusKm: number;
  urgencyLevel: 'urgent' | 'emergency';
};

export function createUrgentBroadcast(customerId: number, input: CreateBroadcastInput) {
  let lat = input.lat ?? DEFAULT_CUSTOMER_LAT;
  let lng = input.lng ?? DEFAULT_CUSTOMER_LNG;
  let dbAddressId: number | null = null;

  if (input.addressId) {
    const addrId = parseAddressId(input.addressId);
    const addr = db
      .prepare('SELECT id, latitude, longitude FROM addresses WHERE id = ? AND user_id = ?')
      .get(addrId, customerId) as { id: number; latitude: number; longitude: number } | undefined;
    if (!addr) throw new AppError(404, 'Delivery address not found.');
    dbAddressId = addr.id;
    lat = Number(addr.latitude);
    lng = Number(addr.longitude);
  }

  let dbPrescriptionId: number | null = null;
  if (input.prescriptionId) {
    dbPrescriptionId = parsePrescriptionId(input.prescriptionId);
    assertBroadcastPrescription(dbPrescriptionId, customerId);
  }

  const approvedSellers = db
    .prepare("SELECT id, latitude, longitude FROM sellers WHERE status = 'approved'")
    .all() as Array<{ id: number; latitude: number; longitude: number }>;

  const targets = approvedSellers
    .map((s) => ({
      sellerId: s.id,
      distanceKm: haversineKm(lat, lng, Number(s.latitude), Number(s.longitude)),
    }))
    .filter((entry) => entry.distanceKm <= input.radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (targets.length === 0) {
    throw new AppError(
      422,
      `No open verified pharmacies found within ${input.radiusKm} km. Try expanding your broadcast radius.`,
    );
  }

  const broadcastId = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO urgent_broadcasts
          (customer_id, address_id, latitude, longitude, radius_km, medicine_notes, prescription_id, urgency_level, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
      )
      .run(
        customerId,
        dbAddressId,
        lat,
        lng,
        input.radiusKm,
        input.medicineNotes,
        dbPrescriptionId,
        input.urgencyLevel,
      );
    const id = Number(res.lastInsertRowid);
    const insertTarget = db.prepare(
      'INSERT INTO broadcast_targets (broadcast_id, seller_id, distance_km) VALUES (?, ?, ?)',
    );
    for (const target of targets) {
      insertTarget.run(id, target.sellerId, target.distanceKm);
    }
    return id;
  })();

  return getCustomerBroadcastById(broadcastId, customerId);
}

function getCustomerBroadcastById(broadcastId: number, customerId: number) {
  const row = db
    .prepare(
      `SELECT ub.*,
              p.original_name AS prescription_file_name,
              p.file_type AS prescription_file_type,
              (SELECT COUNT(*) FROM broadcast_targets bt WHERE bt.broadcast_id = ub.id) AS target_count,
              (SELECT COUNT(*) FROM broadcast_quotes bq WHERE bq.broadcast_id = ub.id AND bq.status != 'unavailable') AS quote_count
       FROM urgent_broadcasts ub
       LEFT JOIN prescriptions p ON p.id = ub.prescription_id
       WHERE ub.id = ? AND ub.customer_id = ?`,
    )
    .get(broadcastId, customerId);

  if (!row) throw new AppError(404, 'Urgent broadcast not found.');
  return mapBroadcast(row, true);
}

export function listCustomerBroadcasts(customerId: number) {
  const rows = db
    .prepare(
      `SELECT ub.*,
              p.original_name AS prescription_file_name,
              p.file_type AS prescription_file_type,
              (SELECT COUNT(*) FROM broadcast_targets bt WHERE bt.broadcast_id = ub.id) AS target_count,
              (SELECT COUNT(*) FROM broadcast_quotes bq WHERE bq.broadcast_id = ub.id AND bq.status != 'unavailable') AS quote_count
       FROM urgent_broadcasts ub
       LEFT JOIN prescriptions p ON p.id = ub.prescription_id
       WHERE ub.customer_id = ?
       ORDER BY ub.id DESC`,
    )
    .all(customerId);

  return rows.map((row) => mapBroadcast(row, true));
}

export function acceptBroadcastQuote(broadcastId: number, quoteId: number, customerId: number) {
  db.transaction(() => {
    const broadcast = db
      .prepare('SELECT id, customer_id, status FROM urgent_broadcasts WHERE id = ?')
      .get(broadcastId) as { id: number; customer_id: number; status: string } | undefined;

    if (!broadcast || broadcast.customer_id !== customerId) {
      throw new AppError(404, 'Urgent broadcast not found.');
    }
    if (broadcast.status !== 'open') {
      throw new AppError(409, `This broadcast is already ${broadcast.status}.`);
    }

    const quote = db
      .prepare('SELECT id, status FROM broadcast_quotes WHERE id = ? AND broadcast_id = ?')
      .get(quoteId, broadcastId) as { id: number; status: string } | undefined;

    if (!quote) throw new AppError(404, 'Pharmacy quote not found.');
    if (quote.status !== 'quoted') {
      throw new AppError(409, 'Only active stock/price quotes can be accepted.');
    }

    db.prepare("UPDATE broadcast_quotes SET status = 'accepted', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(quoteId);
    db.prepare(
      "UPDATE broadcast_quotes SET status = 'declined', updated_at = CURRENT_TIMESTAMP WHERE broadcast_id = ? AND id != ? AND status = 'quoted'",
    ).run(broadcastId, quoteId);
    db.prepare("UPDATE urgent_broadcasts SET status = 'accepted', accepted_quote_id = ? WHERE id = ?").run(
      quoteId,
      broadcastId,
    );
  })();

  return getCustomerBroadcastById(broadcastId, customerId);
}

export function cancelUrgentBroadcast(broadcastId: number, customerId: number) {
  const res = db
    .prepare("UPDATE urgent_broadcasts SET status = 'cancelled' WHERE id = ? AND customer_id = ? AND status = 'open'")
    .run(broadcastId, customerId);

  if (!res.changes) {
    const exists = db
      .prepare('SELECT id, status FROM urgent_broadcasts WHERE id = ? AND customer_id = ?')
      .get(broadcastId, customerId) as { id: number; status: string } | undefined;
    if (!exists) throw new AppError(404, 'Urgent broadcast not found.');
    throw new AppError(409, `Broadcast is already ${exists.status}.`);
  }

  return getCustomerBroadcastById(broadcastId, customerId);
}

export function listSellerBroadcastInbox(auth: AuthUser, requestedSellerId: number | null, statusFilter?: string) {
  const scopedSellerId = resolveBroadcastSellerScope(auth, requestedSellerId);
  if (!scopedSellerId && auth.role !== 'admin') {
    throw new AppError(403, 'Seller pharmacy profile is required.');
  }

  if (scopedSellerId) {
    const clauses = ['bt.seller_id = ?'];
    const params: any[] = [scopedSellerId];
    if (statusFilter) {
      clauses.push('ub.status = ?');
      params.push(statusFilter);
    }
    const rows = db
      .prepare(
        `SELECT ub.*, bt.distance_km, u.full_name AS customer_name,
                p.original_name AS prescription_file_name, p.file_type AS prescription_file_type,
                bq.id AS my_quote_id, bq.status AS my_quote_status, bq.quoted_total AS my_quoted_total,
                bq.delivery_eta_mins AS my_eta_mins, bq.notes AS my_quote_notes, bq.updated_at AS my_quote_updated_at,
                (SELECT COUNT(*) FROM broadcast_targets t2 WHERE t2.broadcast_id = ub.id) AS target_count
         FROM broadcast_targets bt
         JOIN urgent_broadcasts ub ON ub.id = bt.broadcast_id
         JOIN users u ON u.id = ub.customer_id
         LEFT JOIN prescriptions p ON p.id = ub.prescription_id
         LEFT JOIN broadcast_quotes bq ON bq.broadcast_id = ub.id AND bq.seller_id = bt.seller_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY CASE ub.status WHEN 'open' THEN 0 ELSE 1 END, ub.id DESC`,
      )
      .all(...params);

    return rows.map((row: any) => ({
      ...mapBroadcast(row, false),
      distanceKm: Number(row.distance_km),
      myQuote: row.my_quote_id
        ? {
            id: publicQuoteId(row.my_quote_id),
            status: row.my_quote_status,
            quotedTotal: Number((row.my_quoted_total / 100).toFixed(2)),
            deliveryEtaMins: row.my_eta_mins,
            notes: row.my_quote_notes || '',
            updatedAt: row.my_quote_updated_at,
          }
        : null,
    }));
  }

  // Admin viewing across all pharmacies
  const clauses: string[] = [];
  const params: any[] = [];
  if (statusFilter) {
    clauses.push('ub.status = ?');
    params.push(statusFilter);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT ub.*, u.full_name AS customer_name,
              p.original_name AS prescription_file_name, p.file_type AS prescription_file_type,
              (SELECT COUNT(*) FROM broadcast_targets t2 WHERE t2.broadcast_id = ub.id) AS target_count
       FROM urgent_broadcasts ub
       JOIN users u ON u.id = ub.customer_id
       LEFT JOIN prescriptions p ON p.id = ub.prescription_id
       ${where}
       ORDER BY ub.id DESC`,
    )
    .all(...params);

  return rows.map((row: any) => ({ ...mapBroadcast(row, true), distanceKm: null, myQuote: null }));
}

export function submitBroadcastQuote(
  broadcastId: number,
  auth: AuthUser,
  input: {
    sellerId?: number | null;
    availability: 'in_stock' | 'unavailable';
    quotedTotal?: number;
    deliveryEtaMins?: number;
    notes?: string;
  },
) {
  const sellerId = resolveBroadcastSellerScope(auth, input.sellerId ?? null);
  if (!sellerId) throw new AppError(400, 'Select a pharmacy to submit a quote.');

  const broadcast = db
    .prepare('SELECT id, status FROM urgent_broadcasts WHERE id = ?')
    .get(broadcastId) as { id: number; status: string } | undefined;
  if (!broadcast) throw new AppError(404, 'Urgent broadcast not found.');
  if (broadcast.status !== 'open') {
    throw new AppError(409, `Cannot quote because broadcast is already ${broadcast.status}.`);
  }

  const target = db
    .prepare('SELECT 1 FROM broadcast_targets WHERE broadcast_id = ? AND seller_id = ?')
    .get(broadcastId, sellerId);
  if (!target) {
    throw new AppError(403, 'This urgent broadcast was not sent to your pharmacy.');
  }

  const quoteStatus = input.availability === 'unavailable' ? 'unavailable' : 'quoted';
  const totalPaisa = quoteStatus === 'quoted' ? Math.round((input.quotedTotal ?? 0) * 100) : 0;
  if (quoteStatus === 'quoted' && totalPaisa <= 0) {
    throw new AppError(422, 'Enter a valid quoted total price in Taka.');
  }
  const etaMins = input.deliveryEtaMins ?? 45;

  db.prepare(
    `INSERT INTO broadcast_quotes (broadcast_id, seller_id, status, quoted_total, delivery_eta_mins, notes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (broadcast_id, seller_id)
     DO UPDATE SET status = excluded.status,
                   quoted_total = excluded.quoted_total,
                   delivery_eta_mins = excluded.delivery_eta_mins,
                   notes = excluded.notes,
                   updated_at = CURRENT_TIMESTAMP`,
  ).run(broadcastId, sellerId, quoteStatus, totalPaisa, etaMins, input.notes?.trim() || null);

  const saved = db
    .prepare(
      `SELECT bq.*, s.pharmacy_name, s.address_line, s.city, bt.distance_km
       FROM broadcast_quotes bq
       JOIN sellers s ON s.id = bq.seller_id
       LEFT JOIN broadcast_targets bt ON bt.broadcast_id = bq.broadcast_id AND bt.seller_id = bq.seller_id
       WHERE bq.broadcast_id = ? AND bq.seller_id = ?`,
    )
    .get(broadcastId, sellerId);

  return mapQuote(saved);
}

export function getBroadcastPrescriptionFile(broadcastId: number, auth: AuthUser) {
  const row = db
    .prepare(
      `SELECT ub.customer_id, p.stored_name, p.original_name, p.file_type
       FROM urgent_broadcasts ub
       JOIN prescriptions p ON p.id = ub.prescription_id
       WHERE ub.id = ?`,
    )
    .get(broadcastId) as
    | { customer_id: number; stored_name: string; original_name: string; file_type: string }
    | undefined;

  if (!row) throw new AppError(404, 'Attached prescription not found.');

  let allowed = auth.role === 'admin' || (auth.role === 'customer' && row.customer_id === auth.id);
  if (!allowed && auth.role === 'seller' && auth.sellerId) {
    const targeted = db
      .prepare('SELECT 1 FROM broadcast_targets WHERE broadcast_id = ? AND seller_id = ?')
      .get(broadcastId, auth.sellerId);
    allowed = Boolean(targeted);
  }
  if (!allowed) throw new AppError(403, 'You are not authorized to view this broadcast prescription.');

  const filePath = path.resolve(config.uploadDir, 'prescriptions', row.stored_name);
  if (!fs.existsSync(filePath)) throw new AppError(404, 'Prescription file is missing from storage.');

  return {
    filePath,
    fileName: row.original_name,
    fileType: row.file_type,
  };
}
