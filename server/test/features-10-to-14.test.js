import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shusthobazaar-f10-14-'));
process.env.DB_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(temporaryDirectory, 'uploads');
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const [{ createApp }, { seed }, { db, closeDatabase }] = await Promise.all([
  import('../src/app.ts'),
  import('../db/seed.js'),
  import('../db/index.js'),
]);

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake image body for tests'),
]);
const PDF = Buffer.from('%PDF-1.4\n% test document\n');

let app;
let baseUrl;
let customerCookie;
let sellerCookie;
let adminCookie;

async function call(method, url, cookie, body) {
  return fetch(`${baseUrl}/api${url}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function login(email, password) {
  const response = await call('POST', '/auth/login', '', { email, password });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';', 1)[0];
}

function uploadCampaignDoc(cookie, docType, buffer, name) {
  const form = new FormData();
  form.append('docType', docType);
  form.append('file', new Blob([buffer]), name);
  return fetch(`${baseUrl}/api/campaigns/documents`, {
    method: 'POST',
    headers: { cookie },
    body: form,
  });
}

function nextDateForWeekday(weekday) {
  const now = new Date();
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    if (candidate.getUTCDay() === weekday) {
      return candidate.toISOString().slice(0, 10);
    }
  }
  return now.toISOString().slice(0, 10);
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

test('Feature 10: distance-based delivery fee calculation and delivery progress updates', async () => {
  // Address right next to Lazz Pharma Dhanmondi (23.7465, 90.3760) -> < 3 km -> ৳40
  const nearAddrRes = await call('POST', '/addresses', customerCookie, {
    label: 'Near Lazz',
    recipient: 'Aminul Islam',
    phone: '01712345678',
    street: 'Road 7, Dhanmondi',
    area: 'Dhanmondi',
    city: 'Dhaka',
    latitude: 23.7461,
    longitude: 90.3742,
  });
  assert.equal(nearAddrRes.status, 201);
  const nearAddressId = (await nearAddrRes.json()).addresses[0].id;

  // Address in Uttara (23.8759, 90.3795) -> ~14.4 km from Lazz Pharma -> ৳90
  const farAddrRes = await call('POST', '/addresses', customerCookie, {
    label: 'Uttara Home',
    recipient: 'Aminul Islam',
    phone: '01712345678',
    street: 'Sector 7, Uttara',
    area: 'Uttara',
    city: 'Dhaka',
    latitude: 23.8759,
    longitude: 90.3795,
  });
  assert.equal(farAddrRes.status, 201);
  const farAddressId = (await farAddrRes.json()).addresses.find((a) => a.label === 'Uttara Home').id;

  // Add Napa Extra (p001, Lazz Pharma)
  assert.equal((await call('POST', '/cart/items', customerCookie, { productId: 'p001', quantity: 1 })).status, 201);

  const nearCart = await (await call('GET', `/cart?addressId=${nearAddressId}`, customerCookie)).json();
  assert.equal(nearCart.distanceBased, true);
  assert.equal(nearCart.shippingFee, 40);
  assert.ok(nearCart.deliveryBreakdown[0].distanceKm < 3);

  const farCart = await (await call('GET', `/cart?addressId=${farAddressId}`, customerCookie)).json();
  assert.equal(farCart.shippingFee, 90);
  assert.ok(farCart.deliveryBreakdown[0].distanceKm >= 12);

  // Place order to nearAddress -> should record ৳40 fee and delivery row
  const checkoutRes = await call('POST', '/checkout', customerCookie, {
    addressId: nearAddressId,
    paymentMethod: 'cod',
  });
  assert.equal(checkoutRes.status, 201);
  const [order] = (await checkoutRes.json()).orders;
  assert.equal(order.shippingFee, 40);
  assert.ok(order.distanceKm < 3);
  assert.equal(order.deliveryStatus, 'pending');

  // Seller updates delivery status through workflow
  for (const [status, expectedDelivery] of [
    ['confirmed', 'dispatched'],
    ['out_for_delivery', 'out_for_delivery'],
    ['delivered', 'delivered'],
  ]) {
    const res = await call('PATCH', `/orders/${order.id}/status`, sellerCookie, { status });
    assert.equal(res.status, 200);
    const updated = (await res.json()).order;
    assert.equal(updated.deliveryStatus, expectedDelivery);
  }
});

test('Features 11, 12, 13: doctor registration, verification, after-hours availability, booking, chat, digital Rx & reminders', async () => {
  // Feature 11: Register new doctor with BMDC & degree
  const regRes = await call('POST', '/auth/register-doctor', '', {
    name: 'Dr. Kamrul Hasan',
    email: 'dr.kamrul@example.test',
    password: 'DoctorPassword123',
    phone: '01811000099',
    specialty: 'Pediatrics',
    degree: 'MBBS, DCH, FCPS',
    bmdcRegNo: 'BMDC-A-77112',
    consultationFee: 700,
    bio: 'Pediatric consultant.',
  });
  assert.equal(regRes.status, 201);
  const doctorReg = await regRes.json();
  assert.equal(doctorReg.user.role, 'doctor');
  assert.equal(doctorReg.user.doctorStatus, 'pending');
  const doctorCookie = regRes.headers.get('set-cookie').split(';', 1)[0];

  // Unverified doctor is not listed publicly
  const beforeVerify = await (await call('GET', '/doctors?q=Kamrul', '')).json();
  assert.equal(beforeVerify.doctors.length, 0);

  // Doctor adds an after-hours availability slot
  const slotRes = await call('POST', '/doctors/me/availability', doctorCookie, {
    weekday: 2,
    period: 'after_hours',
    startTime: '21:00',
    endTime: '23:00',
  });
  assert.equal(slotRes.status, 201);
  const myDoc = (await slotRes.json()).doctor;
  assert.equal(myDoc.availability.length, 1);
  assert.equal(myDoc.availability[0].period, 'after_hours');

  // Admin verifies doctor (BMDC approval)
  const adminDocs = await (await call('GET', '/admin/doctors', adminCookie)).json();
  const kamrulRow = adminDocs.doctors.find((d) => d.bmdcRegNo === 'BMDC-A-77112');
  assert.ok(kamrulRow);
  assert.equal(kamrulRow.degree, 'MBBS, DCH, FCPS');
  const verifyRes = await call('PATCH', `/admin/doctors/${kamrulRow.id}/verify`, adminCookie, {
    status: 'approved',
  });
  assert.equal(verifyRes.status, 200);

  // Feature 12: Customer searches verified doctors by specialty & after-hours
  const searchRes = await (await call('GET', '/doctors?specialty=Pediatrics&afterHours=true', '')).json();
  assert.equal(searchRes.doctors.length, 1);
  const doc = searchRes.doctors[0];
  assert.equal(doc.bmdcRegNo, 'BMDC-A-77112');
  const slot = doc.availability[0];
  const slotDate = nextDateForWeekday(slot.weekday);

  // Book appointment
  const bookRes = await call('POST', '/appointments', customerCookie, {
    doctorId: doc.id,
    availabilityId: slot.id,
    slotDate,
    chiefComplaint: 'Mild fever and cough for 2 days',
  });
  assert.equal(bookRes.status, 201);
  const appt = (await bookRes.json()).appointment;
  assert.equal(appt.status, 'booked');
  assert.ok(appt.meetingLink.startsWith('https://'));

  // Prevent double booking
  const doubleBook = await call('POST', '/appointments', customerCookie, {
    doctorId: doc.id,
    availabilityId: slot.id,
    slotDate,
  });
  assert.equal(doubleBook.status, 409);

  // Text chat & consultation notes
  const msg1 = await call('POST', `/appointments/${appt.id}/messages`, customerCookie, {
    body: 'Hello doctor, temperature is 101F.',
  });
  assert.equal(msg1.status, 201);
  const msg2 = await call('POST', `/appointments/${appt.id}/messages`, doctorCookie, {
    body: 'Please take Napa Extra and Seclo 20mg.',
  });
  assert.equal(msg2.status, 201);
  assert.equal((await msg2.json()).messages.length, 2);

  const notesRes = await call('PATCH', `/appointments/${appt.id}/consultation`, doctorCookie, {
    medicalNotes: 'Viral upper respiratory tract infection.',
  });
  assert.equal(notesRes.status, 200);

  // Feature 13: Doctor issues digital prescription with Rx medicine (p002 Seclo 20mg)
  const issueRxRes = await call('POST', `/appointments/${appt.id}/prescription`, doctorCookie, {
    diagnosis: 'Acute viral fever with gastritis',
    advice: 'Hydrate well and rest.',
    items: [
      {
        productId: 'p002',
        medicineName: 'Seclo 20mg',
        dosage: '1 capsule',
        frequency: '1+0+1',
        durationDays: 5,
        instructions: 'Before meal',
        quantity: 1,
      },
    ],
  });
  assert.equal(issueRxRes.status, 201);
  const digitalRx = (await issueRxRes.json()).prescription;
  assert.match(digitalRx.id, /^DRX-\d{6}$/);

  // Patient automatically receives dose reminders
  const remListRes = await call('GET', '/reminders', customerCookie);
  assert.equal(remListRes.status, 200);
  const reminders = (await remListRes.json()).reminders;
  assert.ok(reminders.some((r) => r.medicineName === 'Seclo 20mg' && r.scheduleTimes.length === 2));

  const targetRem = reminders.find((r) => r.medicineName === 'Seclo 20mg');
  const logRes = await call('POST', `/reminders/${targetRem.id}/log`, customerCookie, {
    scheduleTime: '08:00',
    status: 'taken',
  });
  assert.equal(logRes.status, 200);
  const updatedRem = (await logRes.json()).reminders.find((r) => r.id === targetRem.id);
  assert.equal(updatedRem.todaySchedule.find((s) => s.time === '08:00').status, 'taken');

  // Patient adds medicines from digital prescription directly to cart & checks out Rx item
  const orderRxRes = await call('POST', `/digital-prescriptions/${digitalRx.id}/order`, customerCookie);
  assert.equal(orderRxRes.status, 200);
  const orderRxBody = await orderRxRes.json();
  assert.deepEqual(orderRxBody.addedItems, ['Seclo 20mg']);

  const addrList = await (await call('GET', '/addresses', customerCookie)).json();
  const checkoutWithDigitalRx = await call('POST', '/checkout', customerCookie, {
    addressId: addrList.addresses[0].id,
    paymentMethod: 'cod',
    digitalPrescriptionId: digitalRx.id,
  });
  assert.equal(checkoutWithDigitalRx.status, 201);
  const rxOrder = (await checkoutWithDigitalRx.json()).orders[0];
  assert.equal(rxOrder.digitalPrescriptionId, digitalRx.id);

  // Seller can confirm order backed by doctor digital prescription directly
  const confirmRes = await call('PATCH', `/orders/${rxOrder.id}/status`, sellerCookie, {
    status: 'confirmed',
  });
  assert.equal(confirmRes.status, 200);
});

test('Feature 14: medical campaign creation with documents and admin verification with remarks', async () => {
  const doc1 = await uploadCampaignDoc(customerCookie, 'hospital_paper', PDF, 'admission.pdf');
  assert.equal(doc1.status, 201);
  const hospitalPaperId = (await doc1.json()).document.id;

  const doc2 = await uploadCampaignDoc(customerCookie, 'prescription', PNG, 'rx.png');
  assert.equal(doc2.status, 201);
  const prescriptionDocId = (await doc2.json()).document.id;

  const doc3 = await uploadCampaignDoc(customerCookie, 'medical_bill', PDF, 'bill.pdf');
  assert.equal(doc3.status, 201);
  const billDocId = (await doc3.json()).document.id;

  // Missing required medical_bill should fail with 422
  const incomplete = await call('POST', '/campaigns', customerCookie, {
    title: 'Incomplete Campaign Test',
    patientName: 'Patient One',
    conditionSummary: 'Surgery',
    hospitalName: 'Dhaka Medical',
    story: 'This campaign story is definitely longer than twenty characters.',
    targetAmount: 100000,
    documentIds: [hospitalPaperId, hospitalPaperId, prescriptionDocId],
  });
  assert.equal(incomplete.status, 422);

  // Create valid campaign
  const createdRes = await call('POST', '/campaigns', customerCookie, {
    title: 'Heart Valve Surgery for Karim',
    patientName: 'Karim Uddin',
    conditionSummary: 'Mitral Valve Replacement',
    hospitalName: 'National Heart Foundation',
    story: 'Karim requires urgent valve replacement surgery and post-op cardiac medicines.',
    targetAmount: 250000,
    documentIds: [hospitalPaperId, prescriptionDocId, billDocId],
  });
  assert.equal(createdRes.status, 201);
  const campaign = (await createdRes.json()).campaign;
  assert.equal(campaign.status, 'pending');
  assert.equal(campaign.documents.length, 3);

  // Not yet visible in public approved campaigns
  const publicBefore = await (await call('GET', '/campaigns', '')).json();
  assert.equal(publicBefore.campaigns.length, 0);

  // Admin rejects without remarks -> 422
  const badReject = await call('PATCH', `/admin/campaigns/${campaign.id}/verify`, adminCookie, {
    status: 'rejected',
  });
  assert.equal(badReject.status, 422);

  // Admin approves with remarks
  const approvedRes = await call('PATCH', `/admin/campaigns/${campaign.id}/verify`, adminCookie, {
    status: 'approved',
    remarks: 'Hospital admission and bills verified.',
  });
  assert.equal(approvedRes.status, 200);
  const verifiedCampaign = (await approvedRes.json()).campaign;
  assert.equal(verifiedCampaign.status, 'approved');
  assert.equal(verifiedCampaign.adminRemarks, 'Hospital admission and bills verified.');

  // Now visible publicly and in customer's campaigns list
  const publicAfter = await (await call('GET', '/campaigns', '')).json();
  assert.equal(publicAfter.campaigns.length, 1);
  assert.equal(publicAfter.campaigns[0].id, campaign.id);

  const mineRes = await (await call('GET', '/campaigns/mine', customerCookie)).json();
  assert.equal(mineRes.campaigns[0].adminRemarks, 'Hospital admission and bills verified.');
});
