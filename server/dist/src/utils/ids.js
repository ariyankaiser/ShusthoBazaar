import { AppError } from '../middleware/errors.js';
function parsePrefixedId(value, prefix, field) {
    const match = new RegExp(`^${prefix}(\\d+)$`, 'i').exec(String(value));
    if (!match)
        throw new AppError(400, `Invalid ${field}.`);
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || id < 1)
        throw new AppError(400, `Invalid ${field}.`);
    return id;
}
export const parseProductId = (value) => parsePrefixedId(value, 'p', 'product ID');
export const parseAddressId = (value) => parsePrefixedId(value, 'addr-', 'address ID');
export function orderPublicId(id) {
    return `SB-${String(id).padStart(6, '0')}`;
}
export function parseOrderId(value) {
    const match = /^SB-(\d+)$/i.exec(String(value));
    if (!match)
        throw new AppError(400, 'Invalid order ID.');
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || id < 1)
        throw new AppError(400, 'Invalid order ID.');
    return id;
}
export function publicProductId(id) {
    return `p${String(id).padStart(3, '0')}`;
}
export function publicAddressId(id) {
    return `addr-${id}`;
}
export const parseSellerId = (value) => parsePrefixedId(value, 's', 'seller ID');
export const parseCategoryId = (value) => parsePrefixedId(value, 'c', 'category ID');
export function publicSellerId(id) {
    return `s${String(id).padStart(3, '0')}`;
}
export function publicPrescriptionId(id) {
    return `RX-${String(id).padStart(6, '0')}`;
}
export function parsePrescriptionId(value) {
    const match = /^RX-(\d+)$/i.exec(String(value));
    if (!match)
        throw new AppError(400, 'Invalid prescription ID.');
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || id < 1)
        throw new AppError(400, 'Invalid prescription ID.');
    return id;
}
export function publicDoctorId(id) {
    return `d${String(id).padStart(3, '0')}`;
}
export const parseDoctorId = (value) => parsePrefixedId(value, 'd', 'doctor ID');
export function publicAppointmentId(id) {
    return `APT-${String(id).padStart(6, '0')}`;
}
export const parseAppointmentId = (value) => parsePrefixedId(value, 'APT-', 'appointment ID');
export function publicDigitalRxId(id) {
    return `DRX-${String(id).padStart(6, '0')}`;
}
export const parseDigitalRxId = (value) => parsePrefixedId(value, 'DRX-', 'digital prescription ID');
export function publicCampaignId(id) {
    return `CMP-${String(id).padStart(6, '0')}`;
}
export const parseCampaignId = (value) => parsePrefixedId(value, 'CMP-', 'campaign ID');
export function publicCampaignDocId(id) {
    return `CDOC-${String(id).padStart(6, '0')}`;
}
export const parseCampaignDocId = (value) => parsePrefixedId(value, 'CDOC-', 'campaign document ID');
