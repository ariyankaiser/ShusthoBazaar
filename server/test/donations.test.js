import 'reflect-metadata';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shusthobazaar-donations-'));
process.env.DB_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(temporaryDirectory, 'uploads');
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const [
  { AuthController },
  { DonationsController },
  { AuthGuard, RolesGuard },
  { HttpErrorFilter },
  { seed },
  { db, closeDatabase },
] = await Promise.all([
  import('../src/controllers/auth.controller.ts'),
  import('../src/controllers/donations.controller.ts'),
  import('../src/security/auth.guards.ts'),
  import('../src/common/http-error.filter.ts'),
  import('../db/seed.js'),
  import('../db/index.js'),
]);

class DonationsTestModule {}
Module({
  controllers: [AuthController, DonationsController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})(DonationsTestModule);

let app;
let baseUrl;
let creatorCookie;
let donorCookie;

const samplePng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
]);

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';', 1)[0];
}

function call(method, url, cookie, body) {
  return fetch(`${baseUrl}/api${url}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

before(async () => {
  seed();
  app = await NestFactory.create(DonationsTestModule, { logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpErrorFilter());
  await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  creatorCookie = await login('customer@shusthobazaar.demo', 'Customer123!');
  donorCookie = await login('seller@shusthobazaar.demo', 'Seller123!');
});

after(async () => {
  await app.close();
  closeDatabase();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test('supports donations, live progress tracking, receipts, and creator fund-use proof uploads', async () => {
  const creatorRow = db.prepare("SELECT id FROM users WHERE email = 'customer@shusthobazaar.demo'").get();
  const pendingInsert = db
    .prepare(
      `INSERT INTO campaigns (creator_id, title, patient_name, condition_summary, hospital_name, story, target_amount, status)
       VALUES (?, 'Pending Care Campaign', 'Rahim', 'Surgery', 'DMCH', 'Medical support needed urgently for surgery.', 1000000, 'pending')`,
    )
    .run(creatorRow.id);
  const pendingCampaignId = `CMP-${String(pendingInsert.lastInsertRowid).padStart(6, '0')}`;

  // Cannot donate to an unverified campaign
  const blockedDonate = await call('POST', `/donations/campaigns/${pendingCampaignId}`, donorCookie, {
    amount: 500,
    paymentMethod: 'bkash',
  });
  assert.equal(blockedDonate.status, 409);

  // Create an approved campaign (target: ৳10,000 -> 1,000,000 paisa)
  const approvedInsert = db
    .prepare(
      `INSERT INTO campaigns (creator_id, title, patient_name, condition_summary, hospital_name, story, target_amount, status)
       VALUES (?, 'Heart Surgery Support', 'Karim Mia', 'Cardiac Valve', 'National Heart Foundation', 'Verified patient requiring valve surgery.', 1000000, 'approved')`,
    )
    .run(creatorRow.id);
  const campaignId = `CMP-${String(approvedInsert.lastInsertRowid).padStart(6, '0')}`;

  // Donate ৳2,500 via bKash anonymously and ৳1,500 via Nagad publicly
  const d1Res = await call('POST', `/donations/campaigns/${campaignId}`, donorCookie, {
    amount: 2500,
    paymentMethod: 'bkash',
    donorNote: 'Praying for speedy recovery',
    isAnonymous: true,
  });
  assert.equal(d1Res.status, 201);
  const d1 = await d1Res.json();
  assert.equal(d1.donation.amount, 2500);
  assert.ok(d1.donation.receiptNo.startsWith('RCPT-'));
  assert.equal(d1.campaign.raisedAmount, 2500);
  assert.equal(d1.campaign.progressPercent, 25);

  const d2Res = await call('POST', `/donations/campaigns/${campaignId}`, creatorCookie, {
    amount: 1500,
    paymentMethod: 'nagad',
    isAnonymous: false,
  });
  assert.equal(d2Res.status, 201);
  assert.equal((await d2Res.json()).campaign.raisedAmount, 4000);

  // Donor history shows receipt
  const mineRes = await call('GET', '/donations/mine', donorCookie);
  assert.equal(mineRes.status, 200);
  const mine = await mineRes.json();
  assert.equal(mine.donations.length, 1);
  assert.equal(mine.donations[0].receiptNo, d1.donation.receiptNo);

  // Non-creator cannot upload fund-use proof
  const formBlocked = new FormData();
  formBlocked.append('title', 'Fake Bill');
  formBlocked.append('updateText', 'Trying unauthorized proof post.');
  formBlocked.append('spentAmount', '1000');
  const blockedProof = await fetch(`${baseUrl}/api/donations/campaigns/${campaignId}/proofs`, {
    method: 'POST',
    headers: { cookie: donorCookie },
    body: formBlocked,
  });
  assert.equal(blockedProof.status, 403);

  // Creator posts treatment update + hospital bill image
  const form = new FormData();
  form.append('title', 'Surgery Admission Deposit Paid');
  form.append('updateText', 'Paid hospital admission and pre-op lab test bill.');
  form.append('spentAmount', '3200');
  form.append('file', new Blob([samplePng], { type: 'image/png' }), 'hospital-bill.png');
  const proofRes = await fetch(`${baseUrl}/api/donations/campaigns/${campaignId}/proofs`, {
    method: 'POST',
    headers: { cookie: creatorCookie },
    body: form,
  });
  assert.equal(proofRes.status, 201);
  const { proof } = await proofRes.json();
  assert.equal(proof.spentAmount, 3200);
  assert.ok(proof.fileUrl);

  // Public detail endpoint returns progress, masked anonymous donor, and downloadable proof bill
  const detailRes = await call('GET', `/donations/campaigns/${campaignId}`);
  assert.equal(detailRes.status, 200);
  const detail = await detailRes.json();
  assert.equal(detail.campaign.raisedAmount, 4000);
  assert.equal(detail.campaign.progressPercent, 40);
  assert.equal(detail.campaign.donorCount, 2);
  assert.equal(detail.donations.find((d) => d.receiptNo === d1.donation.receiptNo).donorName, 'Anonymous Donor');
  assert.equal(detail.proofs.length, 1);

  const billRes = await fetch(`${baseUrl}${detail.proofs[0].fileUrl}`);
  assert.equal(billRes.status, 200);
});
