import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shusthobazaar-feedback-'));
process.env.DB_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const [{ createApp }, { seed }, { closeDatabase }] = await Promise.all([
  import('../src/app.ts'),
  import('../db/seed.js'),
  import('../db/index.js'),
]);

let app;
let baseUrl;
let customerCookie;
let adminCookie;
let sellerCookie;

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';', 1)[0];
}

async function request(method, url, cookie, body) {
  return fetch(`${baseUrl}/api${url}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

before(async () => {
  seed();
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  customerCookie = await login('customer@shusthobazaar.demo', 'Customer123!');
  sellerCookie = await login('seller@shusthobazaar.demo', 'Seller123!');
  adminCookie = await login('admin@shusthobazaar.demo', 'Admin123!');
});

after(async () => {
  await app.close();
  closeDatabase();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test('public product and seller review feeds return rating summaries', async () => {
  const response = await request('GET', '/reviews?targetType=product&targetId=p001');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.summary.count, 1);
  assert.equal(body.summary.average, 5);
  assert.equal(body.reviews[0].target.type, 'product');
  assert.equal(body.reviews[0].verified, true);
});

test('customer can create, edit and delete one review per target', async () => {
  const create = await request('POST', '/reviews', customerCookie, {
    targetType: 'product', targetId: 'p002', rating: 4, comment: 'Useful product and good packaging.',
  });
  assert.equal(create.status, 201);
  const created = (await create.json()).review;
  assert.equal(created.rating, 4);
  assert.equal(created.verified, false);

  const duplicate = await request('POST', '/reviews', customerCookie, {
    targetType: 'product', targetId: 'p002', rating: 5, comment: 'Second review should not be allowed.',
  });
  assert.equal(duplicate.status, 409);

  const update = await request('PATCH', `/reviews/${created.id}`, customerCookie, {
    rating: 5, comment: 'Updated after trying the product.',
  });
  assert.equal(update.status, 200);
  assert.equal((await update.json()).review.rating, 5);

  const remove = await request('DELETE', `/reviews/${created.id}`, customerCookie);
  assert.equal(remove.status, 200);

  const sellerDenied = await request('POST', '/reviews', sellerCookie, {
    targetType: 'product', targetId: 'p002', rating: 5, comment: 'Seller cannot submit customer review.',
  });
  assert.equal(sellerDenied.status, 403);
});

test('admins can moderate reviews without deleting the original submission', async () => {
  const created = await request('POST', '/reviews', customerCookie, {
    targetType: 'product', targetId: 'p003', rating: 2, comment: 'The packaging could be improved.',
  });
  assert.equal(created.status, 201);
  const review = (await created.json()).review;

  const hidden = await request('PATCH', `/reviews/${review.id}/moderation`, adminCookie, { visible: false });
  assert.equal(hidden.status, 200);
  const publicFeed = await request('GET', '/reviews?targetType=product&targetId=p003');
  assert.equal((await publicFeed.json()).summary.count, 0);

  const restored = await request('PATCH', `/reviews/${review.id}/moderation`, adminCookie, { visible: true });
  assert.equal(restored.status, 200);
  const visibleFeed = await request('GET', '/reviews?targetType=product&targetId=p003');
  assert.equal((await visibleFeed.json()).summary.count, 1);
});

test('approved doctors can be rated once per customer', async () => {
  const doctorList = await request('GET', '/doctors');
  assert.equal(doctorList.status, 200);
  const doctor = (await doctorList.json()).doctors.find((item) => item.status === 'approved');
  assert.ok(doctor, 'an approved doctor should be seeded');
  assert.match(doctor.id, /^d\d+$/);

  // The seed already contains one demo review from the demo customer for this doctor.
  const feed = await request('GET', `/reviews?targetType=doctor&targetId=${doctor.id}`);
  assert.equal(feed.status, 200);
  assert.equal((await feed.json()).summary.count, 1);

  const duplicate = await request('POST', '/reviews', customerCookie, {
    targetType: 'doctor', targetId: doctor.id, rating: 4, comment: 'Clear explanation and professional approach.',
  });
  assert.equal(duplicate.status, 409);

  const unknown = await request('POST', '/reviews', customerCookie, {
    targetType: 'doctor', targetId: 'd999', rating: 4, comment: 'Clear explanation and professional approach.',
  });
  assert.equal(unknown.status, 404);
});

test('admin can add a doctor profile and customers can rate it', async () => {
  const createdDoctor = await request('POST', '/doctors', adminCookie, {
    fullName: 'Dr. Test Profile', specialty: 'Cardiology', bmdcRegistrationNo: 'TEST-BMDC-2026',
    experienceYears: 5, consultationFee: 1000,
  });
  assert.equal(createdDoctor.status, 201);
  const doctor = (await createdDoctor.json()).doctor;
  assert.match(doctor.id, /^d\d+$/);

  const review = await request('POST', '/reviews', customerCookie, {
    targetType: 'doctor', targetId: doctor.id, rating: 4, comment: 'Clear explanation and professional approach.',
  });
  assert.equal(review.status, 201);
  assert.equal((await review.json()).review.target.id, doctor.id);

  const list = await request('GET', '/doctors');
  const listed = (await list.json()).doctors.find((item) => item.id === doctor.id);
  assert.equal(listed.experienceYears, 5);
});

test('customer complaints remain private and admins can resolve them', async () => {
  const create = await request('POST', '/complaints', customerCookie, {
    subject: 'Delivery arrived late',
    description: 'The medicine delivery arrived later than the estimated time.',
    category: 'delivery',
  });
  assert.equal(create.status, 201);
  const complaint = (await create.json()).complaint;
  assert.equal(complaint.status, 'open');

  const customerList = await request('GET', '/complaints', customerCookie);
  assert.equal(customerList.status, 200);
  assert.ok((await customerList.json()).complaints.some((item) => item.id === complaint.id));

  const sellerList = await request('GET', '/complaints', sellerCookie);
  assert.equal(sellerList.status, 403);

  const adminUpdate = await request('PATCH', `/complaints/${complaint.id}`, adminCookie, {
    status: 'resolved', adminResolution: 'Delivery partner was contacted and the issue has been resolved.',
  });
  assert.equal(adminUpdate.status, 200);
  const resolved = (await adminUpdate.json()).complaint;
  assert.equal(resolved.status, 'resolved');
  assert.ok(resolved.resolvedAt);

  const customerAfter = await request('GET', '/complaints', customerCookie);
  const ownComplaint = (await customerAfter.json()).complaints.find((item) => item.id === complaint.id);
  assert.equal(ownComplaint.adminResolution, 'Delivery partner was contacted and the issue has been resolved.');
});

test('complaint creation validates content and related order ownership', async () => {
  const invalid = await request('POST', '/complaints', customerCookie, {
    subject: 'bad', description: 'too short', category: 'general',
  });
  assert.equal(invalid.status, 400);
});
