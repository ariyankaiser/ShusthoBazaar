import { db } from '../../db/index.js';
import { config } from '../../config/index.js';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number) {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  const distance = 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(distance * 100) / 100;
}

export type DeliveryFeeCalculation = {
  distanceKm: number;
  feePaisa: number;
  feeRuleId: number | null;
  ruleLabel: string;
};

export function calculateDistanceDeliveryFee(
  sellerLat: number,
  sellerLon: number,
  customerLat: number,
  customerLon: number,
): DeliveryFeeCalculation {
  const distanceKm = haversineKm(Number(sellerLat), Number(sellerLon), Number(customerLat), Number(customerLon));
  const rule = db
    .prepare(
      `SELECT id, fee, label
       FROM delivery_fee_rules
       WHERE ? >= min_km AND ? < max_km
       ORDER BY min_km ASC
       LIMIT 1`,
    )
    .get(distanceKm, distanceKm) as { id: number; fee: number; label: string } | undefined;

  if (rule) {
    return {
      distanceKm,
      feePaisa: rule.fee,
      feeRuleId: rule.id,
      ruleLabel: rule.label,
    };
  }

  const maxRule = db
    .prepare('SELECT id, fee, label FROM delivery_fee_rules ORDER BY max_km DESC LIMIT 1')
    .get() as { id: number; fee: number; label: string } | undefined;
  if (maxRule) {
    return {
      distanceKm,
      feePaisa: maxRule.fee,
      feeRuleId: maxRule.id,
      ruleLabel: maxRule.label,
    };
  }

  return {
    distanceKm,
    feePaisa: config.deliveryFee * 100,
    feeRuleId: null,
    ruleLabel: 'Standard delivery',
  };
}

export function displayDeliveryStatus(status: string | null | undefined) {
  const labels: Record<string, string> = {
    pending: 'Pending Dispatch',
    dispatched: 'Dispatched',
    out_for_delivery: 'Out for Delivery',
    delivered: 'Delivered',
  };
  return status ? labels[status] || status : 'Pending Dispatch';
}
