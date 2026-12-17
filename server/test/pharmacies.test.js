import 'reflect-metadata';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shusthobazaar-pharmacies-'));
process.env.DB_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(temporaryDirectory, 'uploads');
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const [
  { PharmaciesController },
  { AuthGuard, RolesGuard },
  { HttpErrorFilter },
  { seed },
  { db, closeDatabase },
] = await Promise.all([
  import('../src/controllers/pharmacies.controller.ts'),
  import('../src/security/auth.guards.ts'),
  import('../src/common/http-error.filter.ts'),
  import('../db/seed.js'),
  import('../db/index.js'),
]);

class PharmaciesTestModule {}
Module({
  controllers: [PharmaciesController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})(PharmaciesTestModule);

let app;
let baseUrl;

before(async () => {
  seed();
  app = await NestFactory.create(PharmaciesTestModule, { logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpErrorFilter());
  await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});

after(async () => {
  await app.close();
  closeDatabase();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test('discovers nearby pharmacies within walking radius and sorts nearest first', async () => {
  const within3Km = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465&lng=90.3760&radiusKm=3`);
  assert.equal(within3Km.status, 200);
  const body3 = await within3Km.json();
  assert.equal(body3.pharmacies.length, 1);
  assert.equal(body3.pharmacies[0].id, 's002');
  assert.equal(body3.pharmacies[0].storeName, 'Lazz Pharma Dhanmondi');
  assert.equal(body3.pharmacies[0].distanceKm, 0);
  assert.equal(body3.pharmacies[0].walkingMinutes, 1);

  const within10Km = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465&lng=90.3760&radiusKm=10`);
  assert.equal(within10Km.status, 200);
  const body10 = await within10Km.json();
  assert.equal(body10.pharmacies.length, 2);
  assert.deepEqual(
    body10.pharmacies.map((p) => p.id),
    ['s002', 's003'],
  );
  assert.ok(body10.pharmacies[1].distanceKm > 5 && body10.pharmacies[1].distanceKm < 8);
});

test('filters nearby pharmacies by stocked medicine query', async () => {
  const response = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465&lng=90.3760&radiusKm=10&q=Ceevit`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pharmacies.length, 1);
  assert.equal(body.pharmacies[0].id, 's003');
  assert.equal(body.pharmacies[0].matchingProducts.length, 1);
  assert.equal(body.pharmacies[0].matchingProducts[0].name, 'Ceevit 250mg');
});

test('excludes unapproved pharmacies and validates invalid coordinates or radius', async () => {
  const userInsert = db
    .prepare('INSERT INTO users (role_id, full_name, email, password_hash) VALUES ((SELECT id FROM roles WHERE name = ?), ?, ?, ?)')
    .run('seller', 'Pending Owner', 'pending.pharmacy@shusthobazaar.demo', 'hash');
  const pendingSeller = db
    .prepare(
      `INSERT INTO sellers (user_id, pharmacy_name, drug_license_no, address_line, city, latitude, longitude, status)
       VALUES (?, 'Pending Care Pharmacy', 'DEMO-PENDING-999', 'Dhanmondi 15', 'Dhaka', 23.7466, 90.3761, 'pending')`,
    )
    .run(Number(userInsert.lastInsertRowid));

  const res = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465&lng=90.3760&radiusKm=3`);
  assert.equal(res.status, 200);
  const { pharmacies } = await res.json();
  assert.equal(pharmacies.some((p) => p.storeName === 'Pending Care Pharmacy'), false);

  const pendingDetail = await fetch(`${baseUrl}/api/pharmacies/s${String(pendingSeller.lastInsertRowid).padStart(3, '0')}`);
  assert.equal(pendingDetail.status, 404);

  const halfCoords = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465`);
  assert.equal(halfCoords.status, 400);

  const badRadius = await fetch(`${baseUrl}/api/pharmacies/nearby?lat=23.7465&lng=90.3760&radiusKm=100`);
  assert.equal(badRadius.status, 400);
});

test('returns pharmacy storefront details and active products', async () => {
  const response = await fetch(`${baseUrl}/api/pharmacies/s003?lat=23.7465&lng=90.3760`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pharmacy.storeName, 'Tamanna Pharmacy Mirpur');
  assert.ok(body.pharmacy.distanceKm > 5);
  assert.equal(body.products.length, 8);
  assert.ok(body.products.every((p) => p.sellerId === 's003' && p.stock > 0));
});
