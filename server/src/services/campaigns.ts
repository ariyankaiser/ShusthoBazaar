import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../../db/index.js';
import { config } from '../../config/index.js';
import { AppError } from '../middleware/errors.js';
import { AuthUser } from '../security/auth.guards.js';
import { publicCampaignDocId, publicCampaignId } from '../utils/ids.js';
import { detectFileType } from './prescriptions.js';

const campaignDirectory = () => path.join(config.uploadDir, 'campaigns');

const fileTypes: Record<string, { extension: string }> = {
  'image/jpeg': { extension: 'jpg' },
  'image/png': { extension: 'png' },
  'application/pdf': { extension: 'pdf' },
};

const DOC_TYPE_LABELS: Record<string, string> = {
  hospital_paper: 'Hospital Paper',
  prescription: 'Prescription',
  medical_bill: 'Medical Bill',
};

function cleanFileName(name: string, extension: string) {
  const base = path.basename(String(name || ''))
    .replace(/[^\p{L}\p{N} ._()-]/gu, '')
    .trim()
    .slice(0, 120);
  return base || `document.${extension}`;
}

function mapDoc(row: any) {
  return {
    id: publicCampaignDocId(row.id),
    docType: row.doc_type,
    docTypeLabel: DOC_TYPE_LABELS[row.doc_type] || row.doc_type,
    fileName: row.file_name,
    fileType: row.file_type,
    uploadedAt: row.uploaded_at,
    fileUrl: `/api/campaigns/documents/${publicCampaignDocId(row.id)}/file`,
  };
}

function mapCampaign(row: any) {
  const docs = db
    .prepare('SELECT * FROM campaign_documents WHERE campaign_id = ? ORDER BY id ASC')
    .all(row.id)
    .map(mapDoc);

  return {
    id: publicCampaignId(row.id),
    title: row.title,
    patientName: row.patient_name,
    conditionSummary: row.condition_summary,
    hospitalName: row.hospital_name,
    story: row.story,
    targetAmount: Number((row.target_amount / 100).toFixed(2)),
    raisedAmount: Number((row.raised_amount / 100).toFixed(2)),
    status: row.status,
    adminRemarks: row.admin_remarks || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    creatorName: row.creator_name || 'Customer',
    creatorEmail: row.creator_email || '',
    documents: docs,
  };
}

export type CampaignUploadedFile = { buffer?: Buffer; originalname?: string; size?: number };

export function uploadCampaignDocument(
  userId: number,
  docType: 'hospital_paper' | 'prescription' | 'medical_bill',
  file: CampaignUploadedFile | undefined,
) {
  if (!file?.buffer?.length) throw new AppError(400, 'Choose a document file to upload.');
  if (file.buffer.length > config.maxPrescriptionBytes) {
    throw new AppError(413, 'Campaign documents must be 5 MB or smaller.');
  }
  const fileType = detectFileType(file.buffer);
  if (!fileType) throw new AppError(415, 'Upload a JPEG, PNG or PDF document.');

  const { extension } = fileTypes[fileType];
  const storedName = `${randomUUID()}.${extension}`;
  fs.mkdirSync(campaignDirectory(), { recursive: true });
  const storedPath = path.join(campaignDirectory(), storedName);
  fs.writeFileSync(storedPath, file.buffer, { flag: 'wx' });

  try {
    const res = db
      .prepare(
        `INSERT INTO campaign_documents (uploaded_by, doc_type, file_name, file_type, storage_key)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(userId, docType, cleanFileName(file.originalname || '', extension), fileType, storedName);
    const row = db.prepare('SELECT * FROM campaign_documents WHERE id = ?').get(Number(res.lastInsertRowid));
    return mapDoc(row);
  } catch (err) {
    fs.rmSync(storedPath, { force: true });
    throw err;
  }
}

export function createCampaign(
  userId: number,
  input: {
    title: string;
    patientName: string;
    conditionSummary: string;
    hospitalName: string;
    story: string;
    targetAmount: number;
    documentIds: number[];
  },
) {
  const uniqueDocIds = [...new Set(input.documentIds)];
  const docs = uniqueDocIds.map((docId) => {
    const doc = db
      .prepare('SELECT * FROM campaign_documents WHERE id = ? AND uploaded_by = ? AND campaign_id IS NULL')
      .get(docId, userId) as any;
    if (!doc) throw new AppError(404, 'One or more uploaded documents were not found or are already attached.');
    return doc;
  });

  const typesPresent = new Set(docs.map((d) => d.doc_type));
  for (const required of ['hospital_paper', 'prescription', 'medical_bill']) {
    if (!typesPresent.has(required)) {
      throw new AppError(
        422,
        'Attach at least one hospital paper, one prescription, and one medical bill before submitting.',
      );
    }
  }

  const campaignId = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO campaigns
           (creator_id, title, patient_name, condition_summary, hospital_name, story, target_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(
        userId,
        input.title,
        input.patientName,
        input.conditionSummary,
        input.hospitalName,
        input.story,
        Math.round(input.targetAmount * 100),
      );
    const id = Number(res.lastInsertRowid);
    const link = db.prepare('UPDATE campaign_documents SET campaign_id = ? WHERE id = ?');
    for (const doc of docs) link.run(id, doc.id);
    return id;
  })();

  const created = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name, u.email AS creator_email
       FROM campaigns c JOIN users u ON u.id = c.creator_id
       WHERE c.id = ?`,
    )
    .get(campaignId);
  return mapCampaign(created);
}

export function listApprovedCampaigns() {
  const rows = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name, u.email AS creator_email
       FROM campaigns c
       JOIN users u ON u.id = c.creator_id
       WHERE c.status = 'approved'
       ORDER BY c.reviewed_at DESC, c.id DESC`,
    )
    .all();
  return rows.map(mapCampaign);
}

export function listMyCampaigns(userId: number) {
  const rows = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name, u.email AS creator_email
       FROM campaigns c
       JOIN users u ON u.id = c.creator_id
       WHERE c.creator_id = ?
       ORDER BY c.created_at DESC, c.id DESC`,
    )
    .all(userId);
  return rows.map(mapCampaign);
}

export function listAllCampaignsAdmin() {
  const rows = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name, u.email AS creator_email
       FROM campaigns c
       JOIN users u ON u.id = c.creator_id
       ORDER BY CASE WHEN c.status = 'pending' THEN 0 ELSE 1 END, c.id DESC`,
    )
    .all();
  return rows.map(mapCampaign);
}

export function verifyCampaignAdmin(
  campaignId: number,
  adminUserId: number,
  status: 'approved' | 'rejected',
  remarks?: string,
) {
  const existing = db.prepare('SELECT id FROM campaigns WHERE id = ?').get(campaignId);
  if (!existing) throw new AppError(404, 'Campaign not found.');

  if (status === 'rejected' && (!remarks || remarks.trim().length < 3)) {
    throw new AppError(422, 'Provide rejection remarks for the campaign creator.');
  }

  db.prepare(
    `UPDATE campaigns
     SET status = ?, admin_remarks = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(status, remarks?.trim() || (status === 'approved' ? 'Verified by admin' : 'Rejected by admin'), adminUserId, campaignId);

  const row = db
    .prepare(
      `SELECT c.*, u.full_name AS creator_name, u.email AS creator_email
       FROM campaigns c JOIN users u ON u.id = c.creator_id WHERE c.id = ?`,
    )
    .get(campaignId);
  return mapCampaign(row);
}

export function getCampaignDocumentFile(docId: number, auth: AuthUser) {
  const doc = db
    .prepare(
      `SELECT cd.*, c.status AS campaign_status, c.creator_id
       FROM campaign_documents cd
       LEFT JOIN campaigns c ON c.id = cd.campaign_id
       WHERE cd.id = ?`,
    )
    .get(docId) as any;
  if (!doc) throw new AppError(404, 'Campaign document not found.');

  const allowed =
    auth.role === 'admin' ||
    doc.uploaded_by === auth.id ||
    doc.creator_id === auth.id ||
    doc.campaign_status === 'approved';
  if (!allowed) throw new AppError(404, 'Campaign document not found.');

  const filePath = path.resolve(campaignDirectory(), path.basename(doc.storage_key));
  if (!fs.existsSync(filePath)) throw new AppError(404, 'Document file is missing from storage.');

  return {
    filePath,
    fileName: doc.file_name,
    fileType: doc.file_type,
  };
}
