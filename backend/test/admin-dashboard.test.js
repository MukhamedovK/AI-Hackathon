import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Area } from '../src/models/area.js';
import { Category } from '../src/models/category.js';
import { Company } from '../src/models/company.js';
import { MarketEntry } from '../src/models/market-entry.js';
import { PriceImport } from '../src/models/price-import.js';
import { PriceObservation } from '../src/models/price-observation.js';
import { Product } from '../src/models/product.js';
import { Rating } from '../src/models/rating.js';
import { RefreshSession } from '../src/models/refresh-session.js';
import { User } from '../src/models/user.js';
import { demoCategoryIds, demoCompanyIds } from '../src/services/market-provenance.js';

const uri = process.env.MARKETWATCH_TEST_REPLICA_URI;
test('admin dashboard uses MongoDB for listings, directory, imports and reviews', {
  skip: !uri && 'Set MARKETWATCH_TEST_REPLICA_URI to a local replica set',
}, async (t) => {
  assert.equal(new URL(uri).hostname, '127.0.0.1');
  const dbName = 'marketwatch_admin_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all([Area, Category, Company, MarketEntry, PriceImport, PriceObservation, Product, Rating, RefreshSession, User]
    .map((Model) => Model.init()));

  const company = await Company.create({
    name: 'Verified Retailer', email: 'retailer@example.test', company_rating: 4.1, ceo: new mongoose.Types.ObjectId(),
  });
  const password = 'disposable fixture password';
  const passwordHash = await argon2.hash(password);
  const admin = await User.create({ phoneNumber: '+998900000031', role: 'admin', passwordHash });
  const merchant = await User.create({
    _id: company.ceo, phoneNumber: '+998900000032', role: 'merchant', company: company._id, companyStatus: 'active', passwordHash,
  });
  const category = await Category.create({ name: 'Live Produce' });
  const area = await Area.create({ code: 'test-city', name: 'Test City' });
  const rating = await Rating.create({ merchant: merchant._id, value: 4 });
  const listing = await Product.create({
    merchant: merchant._id, company: company._id, name: 'Verified Apples', category: category._id,
    area: area._id, rating: rating._id, price: 14000, stock: 10, description: 'Fixture', image: 'https://example.test/photo.jpg',
  });
  await Company.updateOne({ _id: company._id }, { $addToSet: { products: listing._id } });
  await Company.create([
    { _id: demoCompanyIds[0], name: 'Seeded Demo Seller', email: 'demo@example.test', company_rating: 4, ceo: new mongoose.Types.ObjectId() },
    {
      _id: demoCompanyIds[3], name: 'Seeded Demo Application', email: 'demo-pending@example.test', company_rating: 4,
      ceo: new mongoose.Types.ObjectId(), approvalStatus: 'pending',
    },
  ]);
  const demoCategory = await Category.create({ _id: [...demoCategoryIds][0], name: 'Demo - Produce' });
  await Product.create({
    merchant: merchant._id, company: demoCompanyIds[0], name: 'Seeded Demo Apples', category: demoCategory._id,
    area: area._id, rating: rating._id, price: 1, stock: 10, description: 'Demo fixture', image: 'https://example.test/demo.jpg',
  });

  const server = createApp({
    secureCookies: false, accessSecret: new Uint8Array(32).fill(91), corsOrigins: [],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  async function request(method, path, body, token) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  async function login(account) {
    const result = await request('POST', '/auth/login', { phoneNumber: account.phoneNumber, password });
    assert.equal(result.status, 200);
    return result.body.token;
  }
  const token = await login(admin);
  const merchantToken = await login(merchant);
  const api = (method, path, body) => request(method, '/admin' + path, body, token);
  assert.equal((await request('GET', '/admin/snapshot')).status, 401);
  assert.equal((await request('GET', '/admin/snapshot', undefined, merchantToken)).status, 403);
  const first = await api('GET', '/snapshot');
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.merchants.map(({ name }) => name), ['Verified Retailer']);
  assert.deepEqual(first.body.products.map(({ name }) => name), ['Verified Apples']);
  assert.deepEqual(first.body.categories.map(({ name }) => name), ['Live Produce']);
  assert.equal(first.body.currentOffers[0].price, 14000);
  assert.deepEqual(first.body.observations, []);
  assert.deepEqual((await api('GET', '/companies/requests')).body.requests, []);
  assert.equal((await api('PATCH', '/companies/requests/' + demoCompanyIds[3], { approved: true })).status, 404);

  const createdCategory = await api('POST', '/categories', { name: 'Watch Pantry' });
  assert.equal(createdCategory.status, 201);
  const categoryId = createdCategory.body.categories.find(({ name }) => name === 'Watch Pantry').id;
  assert.equal((await api('PATCH', '/categories/' + categoryId, { name: 'Watch Groceries' })).status, 200);
  const trackedSeller = { name: 'Independent Market', type: 'Market', rating: null, region: 'Samarkand', active: true };
  const merchantCreated = await api('POST', '/merchants', trackedSeller);
  assert.equal(merchantCreated.status, 201);
  const merchantId = merchantCreated.body.merchants.find(({ name }) => name === trackedSeller.name).id;
  assert.equal((await api('PATCH', '/merchants/' + merchantId, { ...trackedSeller, rating: 4 })).status, 200);
  const trackProduct = { name: 'Rice 1 kg', categoryId, active: true, unit: 'kg' };
  const productCreated = await api('POST', '/products', trackProduct);
  assert.equal(productCreated.status, 201);
  assert.equal((await request('DELETE', '/categories/' + categoryId, undefined, merchantToken)).status, 409);
  const productId = productCreated.body.products.find(({ name }) => name === 'Rice 1 kg').id;
  assert.equal((await api('PATCH', '/products/' + productId, { ...trackProduct, name: 'Rice' })).status, 200);

  const source = 'Recorded test price list';
  const sourceText = 'merchant,product,price,quantity,date\nIndependent Market,Rice,10000,1,2026-12-01\n'
    + 'Independent Market,Rice,13000,1,2026-12-02\nIndependent Market,Rice,13000,1,2026-12-02';
  const preview = await api('POST', '/imports/preview', { sourceText, source });
  assert.equal(preview.status, 200);
  const [firstRow, secondRow, duplicate] = preview.body.rows;
  assert.deepEqual(firstRow.errors, []);
  assert.equal(firstRow.merchantId, merchantId);
  assert.equal(firstRow.productId, productId);
  assert.equal(duplicate.errors.length, 1);
  assert.deepEqual((await api('GET', '/snapshot')).body.observations, []);

  const rows = [firstRow, secondRow];
  const published = await api('POST', '/imports/publish', { rows, source });
  assert.equal(published.status, 200);
  assert.equal(published.body.observations.length, 2);
  assert.equal(published.body.imports[0].added, 2);
  const observation = published.body.observations.find(({ date }) => date === secondRow.date);
  const reviewed = await api('PATCH', '/alerts/' + observation.id, { status: 'Investigating' });
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.reviews[observation.id], 'Investigating');
  assert.equal((await api('GET', '/snapshot')).body.reviews[observation.id], 'Investigating');
  assert.equal((await api('POST', '/imports/publish', { rows, source })).body.imports.length, 1);
  const corrected = await api('POST', '/imports/publish', { rows: [{ ...secondRow, price: 14000 }], source });
  assert.equal(corrected.body.reviews[observation.id], undefined);
  assert.equal(corrected.body.imports[0].updated, 1);
  assert.equal((await api('PATCH', '/products/' + productId, { ...trackProduct, unit: 'l' })).status, 409);

  const priceUpdate = await request('PATCH', '/products/' + listing.id, { price: 15000 }, merchantToken);
  assert.equal(priceUpdate.status, 200);
  const latest = (await api('GET', '/snapshot')).body;
  const recorded = latest.observations.find((item) => item.productId === listing.id);
  assert.equal(recorded.price, 15000);
  assert.equal(recorded.source, 'Merchant listing');
  assert.equal(latest.currentOffers.find((item) => item.productId === listing.id).price, 15000);
  assert.equal(await PriceImport.countDocuments({ publishedBy: admin._id }), 2);
});
