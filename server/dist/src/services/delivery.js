import { db } from '../../db/index.js';
import { config } from '../../config/index.js';
const EARTH_RADIUS_KM = 6371;
function toRadians(deg) {
    return (deg * Math.PI) / 180;
}
export function haversineKm(lat1, lon1, lat2, lon2) {
    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
    const distance = 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(distance * 100) / 100;
}
export function calculateDistanceDeliveryFee(sellerLat, sellerLon, customerLat, customerLon) {
    const distanceKm = haversineKm(Number(sellerLat), Number(sellerLon), Number(customerLat), Number(customerLon));
    const rule = db
        .prepare(`SELECT id, fee, label
       FROM delivery_fee_rules
       WHERE ? >= min_km AND ? < max_km
       ORDER BY min_km ASC
       LIMIT 1`)
        .get(distanceKm, distanceKm);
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
        .get();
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
export function displayDeliveryStatus(status) {
    const labels = {
        pending: 'Pending Dispatch',
        dispatched: 'Dispatched',
        out_for_delivery: 'Out for Delivery',
        delivered: 'Delivered',
    };
    return status ? labels[status] || status : 'Pending Dispatch';
}
