import 'reflect-metadata';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shusthobazaar-broadcasts-'));
process.env.DB_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(temporaryDirectory, 'uploads');
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const [
  { AuthController },
  { BroadcastsController },
  { AuthGuard, RolesGuard },
  { HttpErrorFilter },
  { seed },
  { db, closeDatabase },
] = await Promise.all([
  import('../src/controllers/auth.controller.ts'),
  import('../src/controllers/broadcasts.controller.ts'),
  import('../src/security/auth.guards.ts'),
  import('../src/common/http-error.filter.ts'),
  import('../db/seed.js'),
  import('../db/index.js'),
]);

class BroadcastsTestModule {}
Module({
  controllers: [AuthController, BroadcastsController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})(BroadcastsTestModule);

let app;
let baseUrl;
let customerCookie;
let sellerCookie;
let seller2Cookie;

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
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

before(async () => {
  seed();
  app = await NestFactory.create(BroadcastsTestModule, { logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpErrorFilter());
  await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  customerCookie = await login('customer@shusthobazaar.demo', 'Customer123!');
  sellerCookie = await login('seller@shusthobazaar.demo', 'Seller123!');
  seller2Cookie = await login('seller2@shusthobazaar.demo', 'Seller2123!');
});

after(async () => {
  await app.close();
  closeDatabase();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test('broadcasts urgent prescription to nearby pharmacies, handles seller quotes, and accepts one winner', async () => {
  // Seed a prescription owned by the customer in UPLOAD_DIR/prescriptions
  const rxDir = path.join(process.env.UPLOAD_DIR, 'prescriptions');
  fs.mkdirSync(rxDir, { recursive: true });
  const storedName = 'test-urgent-rx.png';
  fs.writeFileSync(path.join(rxDir, storedName), samplePng);
  const customerRow = db.prepare("SELECT id FROM users WHERE email = 'customer@shusthobazaar.demo'").get();
  const rxInsert = db
    .prepare(
      `INSERT INTO prescriptions (customer_id, stored_name, original_name, file_type, file_size)
       VALUES (?, ?, 'urgent-rx.png', 'image/png', ?)`,
    )
    .run(customerRow.id, storedName, samplePng.length);
  const prescriptionId = `RX-${String(rxInsert.lastInsertRowid).padStart(6, '0')}`;

  // 10 km radius reaches both Lazz Pharma Dhanmondi and Tamanna Pharmacy Mirpur
  const createRes = await call('POST', '/broadcasts', customerCookie, {
    medicineNotes: 'Need Monas 10mg x2 and Napa Extra x1 urgently',
    prescriptionId,
    lat: 23.7465,
    lng: 90.3760,
    radiusKm: 10,
    urgencyLevel: 'emergency',
  });
  assert.equal(createRes.status, 201);
  const { broadcast } = await createRes.json();
  assert.equal(broadcast.targetCount, 2);
  assert.equal(broadcast.status, 'open');
  assert.ok(broadcast.prescription.fileUrl);

  // Both targeted sellers see it in inbox and can access the attached Rx file
  const inbox1 = await (await call('GET', '/broadcasts/seller/inbox', sellerCookie)).json();
  assert.equal(inbox1.broadcasts.length, 1);
  assert.equal(inbox1.broadcasts[0].id, broadcast.id);

  const rxFileRes = await fetch(`${baseUrl}${broadcast.prescription.fileUrl}`, {
    headers: { cookie: seller2Cookie },
  });
  assert.equal(rxFileRes.status, 200);

  // Both sellers reply with stock & price quotes
  const q1Res = await call('POST', `/broadcasts/${broadcast.id}/quote`, sellerCookie, {
    availability: 'in_stock',
    quotedTotal: 355,
    deliveryEtaMins: 25,
    notes: 'All items in stock, rider ready.',
  });
  assert.equal(q1Res.status, 201);
  const { quote: q1 } = await q1Res.json();

  const q2Res = await call('POST', `/broadcasts/${broadcast.id}/quote`, seller2Cookie, {
    availability: 'in_stock',
    quotedTotal: 340,
    deliveryEtaMins: 40,
    notes: 'Available now from Mirpur branch.',
  });
  assert.equal(q2Res.status, 201);
  const { quote: q2 } = await q2Res.json();

  // Customer checks incoming quotes and picks q1
  const mineBefore = await (await call('GET', '/broadcasts/mine', customerCookie)).json();
  assert.equal(mineBefore.broadcasts[0].quotes.length, 2);

  const acceptRes = await call('POST', `/broadcasts/${broadcast.id}/quotes/${q1.id}/accept`, customerCookie, {});
  assert.equal(acceptRes.status, 201);
  const { broadcast: accepted } = await acceptRes.json();
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.acceptedQuoteId, q1.id);
  assert.equal(accepted.quotes.find((q) => q.id === q1.id).status, 'accepted');
  assert.equal(accepted.quotes.find((q) => q.id === q2.id).status, 'declined');

  // Late quote fails after acceptance
  const lateQuote = await call('POST', `/broadcasts/${broadcast.id}/quote`, seller2Cookie, {
    availability: 'in_stock',
    quotedTotal: 330,
  });
  assert.equal(lateQuote.status, 409);
});

test('scopes broadcasts by radius and enforces target authorization', async () => {
  // 3 km radius from Dhanmondi excludes Mirpur (seller2)
  const createRes = await call('POST', '/broadcasts', customerCookie, {
    medicineNotes: 'ORS Saline 10 sachets',
    lat: 23.7465,
    lng: 90.3760,
    radiusKm: 3,
    urgencyLevel: 'urgent',
  });
  assert.equal(createRes.status, 201);
  const { broadcast } = await createRes.json();
  assert.equal(broadcast.targetCount, 1);

  const seller2Attempt = await call('POST', `/broadcasts/${broadcast.id}/quote`, seller2Cookie, {
    availability: 'in_stock',
    quotedTotal: 80,
  });
  assert.equal(seller2Attempt.status, 403);

  const cancelRes = await call('PATCH', `/broadcasts/${broadcast.id}/cancel`, customerCookie, {});
  assert.equal(cancelRes.status, 200);
  assert.equal((await cancelRes.json()).broadcast.status, 'cancelled');
});
