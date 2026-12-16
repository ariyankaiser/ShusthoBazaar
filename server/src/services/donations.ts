import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../../db/index.js';
import { config } from '../../config/index.js';
import { AppError } from '../middleware/errors.js';
import { AuthUser } from '../security/auth.guards.js';

const proofDirectory = () => path.join(config.uploadDir, 'campaign-proofs');

const fileTypes: Record<string, { extension: string }> = {
  'image/jpeg': { extension: 'jpg' },
  'image/png': { extension: 'png' },
  'application/pdf': { extension: 'pdf' },
};

function detectProofFileType(buffer: Buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

function cleanFileName(name: string, extension: string) {
  const base = path.basename(String(name || ''))
    .replace(/[^\p{L}\p{N} ._()-]/gu, '')
    .trim()
    .slice(0, 120);
  return base || `proof.${extension}`;
}

export function publicCampaignIdLocal(id: number) {
  return `CMP-${String(id).padStart(6, '0')}`;
}

export function parseCampaignIdLocal(value: string) {
  const match = /^CMP-(\d+)$/i.exec(String(value));
  if (!match) throw new AppError(400, 'Invalid campaign ID.');
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(400, 'Invalid campaign ID.');
  return id;
}

export function publicDonationId(id: number) {
  return `DON-${String(id).padStart(6, '0')}`;
}

export function publicProofId(id: number) {
  return `PRF-${String(id).padStart(6, '0')}`;
}

export function parseProofId(value: string) {
  const match = /^PRF-(\d+)$/i.exec(String(value));
  if (!match) throw new AppError(400, 'Invalid proof ID.');
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(400, 'Invalid proof ID.');
  return id;
}

function mapDonation(row: any) {
  return {
    id: publicDonationId(row.id),
    campaignId: publicCampaignIdLocal(row.campaign_id),
    campaignTitle: row.campaign_title || undefined,
    patientName: row.patient_name || undefined,
    hospitalName: row.hospital_name || undefined,
    amount: Number((row.amount / 100).toFixed(2)),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    receiptNo: row.receipt_no,
    donorName: row.is_anonymous ? 'Anonymous Donor' : row.donor_name || 'Supporter',
    donorNote: row.donor_note || '',
    isAnonymous: Boolean(row.is_anonymous),
    createdAt: row.created_at,
  };
}

function mapProof(row: any) {
  const id = publicProofId(row.id);
  return {
    id,
    campaignId: publicCampaignIdLocal(row.campaign_id),
    title: row.title,
    updateText: row.update_text,
    spentAmount: Number((row.spent_amount / 100).toFixed(2)),
    fileName: row.file_name || null,
    fileType: row.file_type || null,
    fileUrl: row.storage_key ? `/api/donations/proofs/${id}/file` : null,
    createdAt: row.created_at,
  };
}

export function getCampaignDonationDetail(campaignId: number, auth?: AuthUser) {
  const campaign = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name
       FROM campaigns c
       JOIN users u ON u.id = c.creator_id
       WHERE c.id = ?`,
    )
    .get(campaignId) as any;

  if (!campaign) throw new AppError(404, 'Campaign not found.');

  const isOwnerOrAdmin = Boolean(auth && (auth.role === 'admin' || auth.id === campaign.creator_id));
  if (campaign.status !== 'approved' && !isOwnerOrAdmin) {
    throw new AppError(404, 'Campaign not found.');
  }

  const donations = db
    .prepare(
      `SELECT d.*, u.full_name AS donor_name
       FROM campaign_donations d
       JOIN users u ON u.id = d.donor_id
       WHERE d.campaign_id = ? AND d.payment_status = 'success'
       ORDER BY d.id DESC`,
    )
    .all(campaignId)
    .map(mapDonation);

  const proofs = db
    .prepare(
      `SELECT * FROM campaign_proof_updates
       WHERE campaign_id = ?
       ORDER BY id DESC`,
    )
    .all(campaignId)
    .map(mapProof);

  const targetAmount = Number((campaign.target_amount / 100).toFixed(2));
  const raisedAmount = Number((campaign.raised_amount / 100).toFixed(2));
  const progressPercent = targetAmount > 0 ? Math.min(100, Math.round((raisedAmount / targetAmount) * 100)) : 0;

  return {
    campaign: {
      id: publicCampaignIdLocal(campaign.id),
      title: campaign.title,
      patientName: campaign.patient_name,
      conditionSummary: campaign.condition_summary,
      hospitalName: campaign.hospital_name,
      story: campaign.story,
      targetAmount,
      raisedAmount,
      progressPercent,
      donorCount: donations.length,
      status: campaign.status,
      creatorName: campaign.creator_name,
      isCreator: Boolean(auth && auth.id === campaign.creator_id),
      adminRemarks: campaign.admin_remarks || null,
      createdAt: campaign.created_at,
    },
    donations,
    proofs,
  };
}

export function makeCampaignDonation(
  campaignId: number,
  donorId: number,
  input: {
    amount: number;
    paymentMethod: 'bkash' | 'nagad' | 'card' | 'mock';
    donorNote?: string;
    isAnonymous?: boolean;
  },
) {
  const amountPaisa = Math.round(input.amount * 100);
  if (amountPaisa < 1000) {
    throw new AppError(422, 'Minimum donation amount is ৳10.');
  }

  const donationId = db.transaction(() => {
    const campaign = db
      .prepare('SELECT id, status FROM campaigns WHERE id = ?')
      .get(campaignId) as { id: number; status: string } | undefined;

    if (!campaign) throw new AppError(404, 'Campaign not found.');
    if (campaign.status !== 'approved') {
      throw new AppError(409, 'Donations are only accepted for admin-verified campaigns.');
    }

    const tempReceipt = `TMP-${randomUUID()}`;
    const insertRes = db
      .prepare(
        `INSERT INTO campaign_donations
          (campaign_id, donor_id, amount, payment_method, payment_status, receipt_no, donor_note, is_anonymous)
         VALUES (?, ?, ?, ?, 'success', ?, ?, ?)`,
      )
      .run(
        campaignId,
        donorId,
        amountPaisa,
        input.paymentMethod,
        tempReceipt,
        input.donorNote?.trim() || null,
        input.isAnonymous ? 1 : 0,
      );

    const id = Number(insertRes.lastInsertRowid);
    const receiptNo = `RCPT-${String(id).padStart(6, '0')}`;
    db.prepare('UPDATE campaign_donations SET receipt_no = ? WHERE id = ?').run(receiptNo, id);
    db.prepare('UPDATE campaigns SET raised_amount = raised_amount + ? WHERE id = ?').run(amountPaisa, campaignId);
    return id;
  })();

  const donationRow = db
    .prepare(
      `SELECT d.*, u.full_name AS donor_name, c.title AS campaign_title, c.patient_name, c.hospital_name
       FROM campaign_donations d
       JOIN users u ON u.id = d.donor_id
       JOIN campaigns c ON c.id = d.campaign_id
       WHERE d.id = ?`,
    )
    .get(donationId);

  const detail = getCampaignDonationDetail(campaignId);
  return {
    donation: mapDonation(donationRow),
    campaign: detail.campaign,
  };
}

export function listMyDonations(donorId: number) {
  return db
    .prepare(
      `SELECT d.*, u.full_name AS donor_name, c.title AS campaign_title, c.patient_name, c.hospital_name
       FROM campaign_donations d
       JOIN users u ON u.id = d.donor_id
       JOIN campaigns c ON c.id = d.campaign_id
       WHERE d.donor_id = ?
       ORDER BY d.id DESC`,
    )
    .all(donorId)
    .map(mapDonation);
}

export type ProofUploadedFile = { buffer?: Buffer; originalname?: string; size?: number };

export function addCampaignProofUpdate(
  campaignId: number,
  creatorId: number,
  input: {
    title: string;
    updateText: string;
    spentAmount: number;
  },
  file?: ProofUploadedFile,
) {
  const campaign = db
    .prepare('SELECT id, creator_id, status FROM campaigns WHERE id = ?')
    .get(campaignId) as { id: number; creator_id: number; status: string } | undefined;

  if (!campaign) throw new AppError(404, 'Campaign not found.');
  if (campaign.creator_id !== creatorId) {
    throw new AppError(403, 'Only the campaign creator can post post-treatment updates and bills.');
  }
  if (campaign.status !== 'approved') {
    throw new AppError(409, 'Fund-use proof can only be posted on approved campaigns.');
  }

  let storedName: string | null = null;
  let storedPath: string | null = null;
  let originalName: string | null = null;
  let fileType: string | null = null;

  if (file?.buffer?.length) {
    if (file.buffer.length > config.maxPrescriptionBytes) {
      throw new AppError(413, 'Proof document must be 5 MB or smaller.');
    }
    fileType = detectProofFileType(file.buffer);
    if (!fileType) {
      throw new AppError(415, 'Upload a JPEG, PNG or PDF proof bill.');
    }
    const { extension } = fileTypes[fileType];
    storedName = `${randomUUID()}.${extension}`;
    originalName = cleanFileName(file.originalname || '', extension);
    fs.mkdirSync(proofDirectory(), { recursive: true });
    storedPath = path.join(proofDirectory(), storedName);
    fs.writeFileSync(storedPath, file.buffer, { flag: 'wx' });
  }

  try {
    const spentPaisa = Math.round(input.spentAmount * 100);
    const res = db
      .prepare(
        `INSERT INTO campaign_proof_updates
          (campaign_id, creator_id, title, update_text, spent_amount, file_name, file_type, storage_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(campaignId, creatorId, input.title, input.updateText, spentPaisa, originalName, fileType, storedName);

    const row = db.prepare('SELECT * FROM campaign_proof_updates WHERE id = ?').get(Number(res.lastInsertRowid));
    return mapProof(row);
  } catch (err) {
    if (storedPath) fs.rmSync(storedPath, { force: true });
    throw err;
  }
}

export function getCampaignProofFile(proofId: number) {
  const row = db
    .prepare(
      `SELECT p.file_name, p.file_type, p.storage_key, c.status
       FROM campaign_proof_updates p
       JOIN campaigns c ON c.id = p.campaign_id
       WHERE p.id = ?`,
    )
    .get(proofId) as { file_name: string; file_type: string; storage_key: string | null; status: string } | undefined;

  if (!row || !row.storage_key || row.status !== 'approved') {
    throw new AppError(404, 'Proof document not found.');
  }

  const filePath = path.resolve(proofDirectory(), row.storage_key);
  if (!fs.existsSync(filePath)) throw new AppError(404, 'Proof file is missing from storage.');

  return {
    filePath,
    fileName: row.file_name || 'proof-bill',
    fileType: row.file_type,
  };
}
