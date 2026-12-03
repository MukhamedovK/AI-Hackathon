import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Alert } from '../src/models/alert.js';
import { Area } from '../src/models/area.js';
import { Branch } from '../src/models/branch.js';
import { BranchPriceObservation } from '../src/models/branch-price-observation.js';
import { BranchStock } from '../src/models/branch-stock.js';
import { Category } from '../src/models/category.js';
import { Company } from '../src/models/company.js';
import { MarketEntry } from '../src/models/market-entry.js';
import { PriceImport } from '../src/models/price-import.js';
import { PriceObservation } from '../src/models/price-observation.js';
import { Product } from '../src/models/product.js';
import { ProductPriceEvent } from '../src/models/product-price-event.js';
import { Rating } from '../src/models/rating.js';
import { RefreshSession } from '../src/models/refresh-session.js';
import { Sale } from '../src/models/sale.js';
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
  await Promise.all([Alert, Area, Branch, BranchPriceObservation, BranchStock, Category, Company, MarketEntry, PriceImport, PriceObservation, Product, ProductPriceEvent, Rating, RefreshSession, Sale, User]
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

  const monitoringAgentToken = randomUUID() + randomUUID();
  const liveModel = process.env.MARKETWATCH_TEST_MARKETGUARD_URL;
  const modelKey = liveModel ? process.env.MARKETWATCH_TEST_MARKETGUARD_KEY : randomUUID() + randomUUID();
  let marketguard;
  const submitted = [];
  if (liveModel) {
    assert.equal(new URL(liveModel).hostname, '127.0.0.1');
    assert.ok(modelKey?.length >= 32);
    marketguard = { url: liveModel, key: modelKey };
  } else {
    const model = createServer(async (req, res) => {
      if (req.url !== '/analyze' || req.headers['x-marketguard-key'] !== modelKey) {
        res.writeHead(401).end();
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { offers } = JSON.parse(Buffer.concat(chunks));
      submitted.push(...offers);
      res.end(JSON.stringify({ status: 'completed', offers: offers.map((offer, index) => ({
        index, status: 'analyzed', analyses: { price_monitor: {
          status: 'analyzed', risk_level: 'high', baseline_price: 12000, increase_pct: 150,
        }, ...(offer.anomaly_baseline_rows && { anomaly: { is_anomaly: false, anomaly_score: 0 } }) },
      })) }));
    }).listen(0, '127.0.0.1');
    await once(model, 'listening');
    t.after(() => new Promise((resolve) => model.close(resolve)));
    marketguard = { url: 'http://127.0.0.1:' + model.address().port, key: modelKey };
  }
  const server = createApp({
    secureCookies: false, accessSecret: new Uint8Array(32).fill(91), corsOrigins: [],
    monitoringAgentToken,
    marketguard,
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
  assert.equal(reviewed.status, 404);
  assert.equal((await api('GET', '/feed?kind=alerts')).body.total, 0);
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

  const stockApi = (method, path, body) => request(method, '/merchants/me' + path, body, merchantToken);
  assert.equal((await request('GET', '/merchants/me/workspace', undefined, token)).status, 403);
  const branchInput = { name: 'First branch', area: area.id, address: 'Sample street', coordinates: { latitude: 41.31, longitude: 69.24 } };
  const branchResult = await stockApi('POST', '/branches', branchInput);
  assert.equal(branchResult.status, 201);
  const branchId = branchResult.body.branches[0].id;
  const updatedPin = { latitude: 40.253, longitude: 68.531 };
  const editedBranch = await stockApi('PATCH', '/branches/' + branchId, { ...branchInput, coordinates: updatedPin });
  assert.equal(editedBranch.status, 200);
  assert.deepEqual(editedBranch.body.branches[0].coordinates, updatedPin);
  assert.equal((await stockApi('POST', '/branches', { ...branchInput, name: 'FIRST BRANCH' })).status, 409);
  const secondBranch = await stockApi('POST', '/branches', { ...branchInput, name: 'Second branch' });
  assert.equal(secondBranch.status, 201);
  const secondBranchId = secondBranch.body.branches.find(({ name }) => name === 'Second branch').id;
  const byWeight = {
    name: 'Bulk apples', category: category.id, branch: branchId, price: 16000, stock: 2.125, unit: 'kg',
    description: 'Fixture by weight',
  };
  assert.equal((await request('POST', '/products', { ...byWeight, unit: 'item' }, merchantToken)).status, 400);
  const newListing = await request('POST', '/products', byWeight, merchantToken);
  assert.equal(newListing.status, 201);
  const stock = { branchId, productId: newListing.body.product._id, quantity: 3.125 };
  const foreignBranch = await Branch.create({ ...branchInput, company: demoCompanyIds[0] });
  assert.equal((await request('POST', '/products', { ...byWeight, branch: foreignBranch.id }, merchantToken)).status, 400);
  assert.equal((await stockApi('PUT', '/inventory', { ...stock, branchId: foreignBranch.id })).status, 404);
  const balances = await Promise.all([
    stockApi('PUT', '/inventory', stock),
    stockApi('PUT', '/inventory', { ...stock, branchId: secondBranchId, quantity: 1.5 }),
  ]);
  assert.deepEqual(balances.map(({ status }) => status), [200, 200]);
  const importObservation = (branch, price, observedAt) => api('POST', '/branch-prices', {
    branchId: branch, productId: stock.productId, price, observedAt, quantity: 1, source: 'Branch audit',
  });
  const earlier = await importObservation(branchId, 120000, '2025-03-02T10:00:00Z');
  const later = await importObservation(branchId, 150000, '2025-03-09T10:00:00Z');
  const another = await importObservation(secondBranchId, 99000, '2025-03-09T10:00:00Z');
  assert.deepEqual([earlier.status, later.status, another.status], [201, 201, 201]);
  assert.equal((await importObservation(foreignBranch.id, 1, '2025-03-09T10:00:00Z')).status, 400);
  const historyPath = '/branch-prices?productId=' + stock.productId + '&branchId=' + branchId + '&limit=20';
  const series = await request('GET', '/monitoring' + historyPath, undefined, monitoringAgentToken);
  assert.equal(series.status, 200);
  assert.deepEqual(series.body.rows.map(({ price }) => price), [16000, 150000, 120000]);
  assert.equal((await request('GET', '/monitoring' + historyPath, undefined, token)).status, 401);
  const evidence = {
    previousObservationId: earlier.body.observation.id, currentObservationId: later.body.observation.id,
    reason: 'The same branch increased its price by 25 percent.',
  };
  const submitAlert = (body, credential = monitoringAgentToken) => request('POST', '/monitoring/alerts', body, credential);
  assert.equal((await submitAlert(evidence, merchantToken)).status, 401);
  assert.equal((await submitAlert({ ...evidence, currentObservationId: another.body.observation.id })).status, 400);
  const created = await submitAlert(evidence);
  assert.equal(created.status, 201);
  const alert = created.body.alert;
  assert.equal(alert.change, 25);
  assert.deepEqual(alert.branch.coordinates, updatedPin);
  assert.equal((await api('GET', '/feed?kind=alerts')).body.rows[0].id, alert.id);
  const detail = (await api('GET', '/feed?kind=alert-detail&focus=' + alert.id)).body.rows[0];
  assert.equal(detail.description, byWeight.description);
  assert.equal(detail.region, area.name);
  assert.equal(detail.product.unit, 'kg');
  assert.equal(detail.branch.name, branchInput.name);
  assert.deepEqual(detail.branch.coordinates, updatedPin);
  assert.deepEqual(detail.priceHistory.map(({ price }) => price), [16000]);
  assert.equal((await api('PATCH', '/alerts/' + alert.id, { status: 'Closed' })).body.alert.status, 'Closed');
  assert.equal((await submitAlert(evidence)).body.alert.status, 'Closed');
  assert.equal(await Alert.countDocuments(), 1);
  assert.equal((await api('GET', '/feed?kind=alerts&open=1')).body.total, 0);
  const branchOptions = await api('GET', '/feed?kind=branch-options&product=' + stock.productId);
  assert.deepEqual(new Set(branchOptions.body.rows.map(({ branchId: id }) => id)), new Set([branchId, secondBranchId]));
  assert.equal((await request('PATCH', '/products/' + stock.productId, { stock: 9 }, merchantToken)).status, 409);
  const sale = { ...stock, quantity: 1.125, requestId: randomUUID() };
  const duplicateSales = await Promise.all([stockApi('POST', '/sales', sale), stockApi('POST', '/sales', sale)]);
  assert.deepEqual(duplicateSales.map(({ status }) => status), [201, 201]);
  assert.equal((await stockApi('POST', '/sales', { ...sale, quantity: 1.5 })).status, 409);
  assert.equal((await stockApi('POST', '/sales', { ...sale, requestId: randomUUID(), quantity: 5 })).status, 409);
  const workspace = await stockApi('GET', '/workspace');
  assert.equal(workspace.body.sales.length, 1);
  const salesPage = await stockApi('GET', '/sales?limit=20&offset=0');
  assert.deepEqual(salesPage.body, { rows: workspace.body.sales, total: 1, nextOffset: null });
  assert.deepEqual((await stockApi('GET', '/workspace?compact=1')).body.sales, []);
  assert.equal(workspace.body.sales[0].priceUzs, 16000);
  assert.equal(workspace.body.balances.find((row) => row.branchId === branchId).quantity, 2);
  assert.equal(workspace.body.products.find(({ id }) => id === stock.productId).stock, 3.5);
  assert.equal((await request('DELETE', '/products/' + stock.productId, undefined, merchantToken)).status, 409);

  const date = latest.currentOffers[0].date;
  const imported = await api('POST', '/imports/publish', {
    source: 'Regulator record',
    rows: [{ date, productId: stock.productId, merchantId: company.id, price: 20000, quantity: 1 }],
  });
  assert.equal(imported.status, 200);
  assert.equal(imported.body.products.find(({ id }) => id === stock.productId).unit, 'kg');
  assert.equal(imported.body.observations.find((row) => row.productId === stock.productId).price, 20000);
  const shopper = await request('GET', '/customer/catalog', undefined, merchantToken);
  assert.equal(shopper.body.products.find(({ id }) => id === stock.productId).unit, 'kg');
  assert.equal(shopper.body.observations.find((row) => row.productId === stock.productId).price, 16000);
  const assignedLegacy = await request('PATCH', '/products/' + listing.id, { branch: secondBranchId }, merchantToken);
  assert.equal(assignedLegacy.status, 200);
  assert.equal(assignedLegacy.body.product.stock, 10);
  assert.equal((await BranchStock.findOne({ product: listing.id, branch: secondBranchId })).quantityMilli, 10000);
  await PriceObservation.insertMany(Array.from({ length: 55 }, (_, index) => ({
    productId: listing._id, merchantId: company._id, date: new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10),
    price: 10000 + index, quantity: 1, source: 'Pagination test', origin: 'import',
  })));
  const firstPage = await api('GET', '/feed?kind=history&product=' + listing.id + '&limit=20');
  const secondPage = await api('GET', '/feed?kind=history&product=' + listing.id + '&limit=50&offset=20');
  assert.equal(firstPage.body.rows.length, 20);
  assert.equal(firstPage.body.nextOffset, 20);
  assert.ok(secondPage.body.rows.length >= 35);
  assert.equal(secondPage.body.nextOffset, null);
  assert.equal(new Set([...firstPage.body.rows, ...secondPage.body.rows].map(({ id }) => id)).size, firstPage.body.total);
  assert.equal((await api('GET', '/feed?limit=100')).status, 400);
  assert.deepEqual((await api('GET', '/snapshot?compact=1')).body.observations, []);
  const secondCompany = await Company.create({
    name: 'Second Retailer', email: 'second@example.test', company_rating: 4, ceo: new mongoose.Types.ObjectId(),
  });
  const duplicateListing = await Product.create({
    name: 'verified   APPLES', merchant: secondCompany.ceo, company: secondCompany.id, category: category.id,
    unit: 'item', stock: 5, price: 12000, description: 'Grouped product test',
  });
  await PriceObservation.create({
    productId: duplicateListing.id, merchantId: secondCompany.id, date, price: 12000, quantity: 1, source: 'Grouped product test', origin: 'listing',
  });
  const groups = await api('GET', '/feed?kind=products&q=verified&limit=20');
  assert.equal(groups.body.rows.length, 1);
  assert.deepEqual(new Set(groups.body.rows[0].listingIds), new Set([listing.id, duplicateListing.id]));
  const groupedOffers = await api('GET', '/feed?kind=offers&product=' + duplicateListing.id + '&limit=20');
  assert.deepEqual(new Set(groupedOffers.body.rows.map(({ merchantId }) => merchantId)), new Set([company.id, secondCompany.id]));
  const chart = await api('GET', '/feed?kind=chart&product=' + listing.id);
  assert.deepEqual(new Set(chart.body.rows.map(({ merchantId }) => merchantId)), new Set([company.id, secondCompany.id]));
  const overview = (await api('GET', '/feed?kind=overview&limit=20')).body.rows[0];
  const allHistory = (await api('GET', '/feed?kind=history&limit=20')).body;
  const allOffers = (await api('GET', '/feed?kind=offers&limit=20')).body;
  const openAlerts = (await api('GET', '/feed?kind=alerts&open=1&limit=20')).body;
  assert.equal(overview.observationCount, allHistory.total);
  assert.equal(overview.latestDate, allHistory.rows[0].date);
  assert.equal(overview.offerCount, allOffers.total);
  assert.deepEqual(overview.offers, allOffers.rows.slice(0, 6));
  assert.equal(overview.alertCount, openAlerts.total);
  assert.deepEqual(overview.alerts, openAlerts.rows.slice(0, 4));
  for (const price of [17000, 18000, 19000, 20000, 21000, 22000, 22000]) {
    assert.equal((await request('PATCH', '/products/' + stock.productId, { price }, merchantToken)).status, 200);
  }
  const productWithHistory = await Product.findById(stock.productId).lean();
  assert.deepEqual(productWithHistory.priceHistory.map(({ price }) => price), [18000, 19000, 20000, 21000, 22000]);
  const productHistoryPath = '/feed?kind=product-price-history&productId=' + stock.productId;
  const dailyEvents = await api('GET', productHistoryPath + '&days=1');
  assert.equal(dailyEvents.status, 200);
  const savedPrices = dailyEvents.body.rows.map(({ price }) => price);
  assert.deepEqual(savedPrices.filter((price) => [17000, 18000, 19000, 20000, 21000, 22000].includes(price)),
    [22000, 21000, 20000, 19000, 18000, 17000]);
  const olderEvent = new Date(Date.now() - 10 * 86_400_000);
  await ProductPriceEvent.create({ productId: stock.productId, observedAt: olderEvent, price: 9000 });
  const monthlyEvents = await api('GET', productHistoryPath + '&days=30');
  assert.ok(monthlyEvents.body.rows.some(({ observedAt, price }) => observedAt === olderEvent.toISOString() && price === 9000));
  const todayEvents = await api('GET', productHistoryPath + '&days=1');
  assert.ok(!todayEvents.body.rows.some(({ price }) => price === 9000));
  const updatedDetails = (await api('GET', '/feed?kind=alert-detail&focus=' + alert.id)).body.rows[0];
  assert.deepEqual(updatedDetails.priceHistory.map(({ price }) => price), [18000, 19000, 20000, 21000, 22000]);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  await BranchPriceObservation.insertMany(Array.from({ length: 16 }, (_, index) => {
    const day = today.getTime() - (index + 1) * 86_400_000;
    return [branchId, secondBranchId].map((branch, peerIndex) => ({
      branchId: branch, productId: stock.productId, companyId: company.id,
      observedAt: new Date(day + (peerIndex + 1) * 3_600_000),
      price: peerIndex ? 12000 : 12100 + index * 10, quantity: 1, source: 'MarketGuard test',
    }));
  }).flat());
  assert.equal((await request('PATCH', '/products/' + stock.productId, { price: 30000 }, merchantToken)).status, 200);
  const listingHistoryDate = new Date(today.getTime() - 17 * 86_400_000);
  const duplicateDay = new Date(today.getTime() - 86_400_000);
  await Product.updateOne({ _id: stock.productId }, { $set: { priceHistory: [
    { price: 12500, observedAt: listingHistoryDate },
    { price: 99999, observedAt: duplicateDay },
    { price: 30000, observedAt: today },
  ] } });
  const scan = { productId: stock.productId, branchId: secondBranchId, limit: 1 };
  assert.equal((await request('POST', '/admin/marketguard/analyze', scan, merchantToken)).status, 403);
  const analyzed = await api('POST', '/marketguard/analyze', scan);
  assert.equal(analyzed.status, 200);
  assert.equal(analyzed.body.summary.alertsCreated, 1);
  assert.equal(analyzed.body.summary.mlScored, 1);
  assert.equal(analyzed.body.results[0].baseline, 12000);
  assert.equal(analyzed.body.results[0].currentPrice, 30000);
  if (!liveModel) {
    assert.equal(submitted[0].branch_id, secondBranchId);
    assert.ok(submitted[0].anomaly_baseline_rows.length >= 10);
    assert.deepEqual(submitted[0].history.find(({ date }) => date === listingHistoryDate.toISOString().slice(0, 10)),
      { date: listingHistoryDate.toISOString().slice(0, 10), price: 12500 });
    assert.deepEqual(submitted[0].history.slice(-6).map(({ price }) => price), Array(6).fill(12000));
  }
  const flagged = await Alert.findById(analyzed.body.results[0].alertId).lean();
  assert.equal(String(flagged.branchId), secondBranchId);
  assert.match(flagged.reason, /MarketGuard AI/);
  const retry = await request('POST', '/monitoring/analyze', scan, monitoringAgentToken);
  assert.equal(retry.body.summary.alertsExisting, 1);
  assert.equal(await Alert.countDocuments(), 2);

  const tashkentDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
  const startInTashkent = Date.parse(tashkentDate + 'T00:00:00+05:00');
  const dayMs = 86_400_000;
  const yesterday = new Date(Date.parse(tashkentDate) - dayMs).toISOString().slice(0, 10);
  const chartBranches = await Branch.insertMany(Array.from({ length: 19 }, (_, index) =>
    ({ ...branchInput, name: 'Chart fixture ' + index, company: company._id })));
  await BranchStock.insertMany(chartBranches.map(({ _id }) =>
    ({ product: stock.productId, branch: _id, quantityMilli: 0 })));
  await BranchPriceObservation.insertMany([
    { branchId, offsetMs: -dayMs, price: 18000 },
    { branchId, offsetMs: -2 * 60 * 60 * 1000, price: 44000 },
    { branchId: secondBranchId, offsetMs: -dayMs, price: 34000 },
    ...chartBranches.map(({ id }) => ({ branchId: id, offsetMs: -dayMs, price: 20000 })),
  ].map(({ branchId: branch, offsetMs, price }) => ({
    branchId: branch, productId: stock.productId, companyId: company._id,
    observedAt: new Date(startInTashkent + offsetMs), price, quantity: 2, source: 'Chart fixture',
  })));
  const chartPath = '/feed?kind=branch-chart&group=' + stock.productId;
  const firstChart = await api('GET', chartPath + '&limit=20&days=2');
  const nextChart = await api('GET', chartPath + '&limit=20&days=2&offset=20');
  assert.deepEqual([firstChart.status, nextChart.status], [200, 200]);
  assert.deepEqual([firstChart.body.nextOffset, nextChart.body.nextOffset], [20, null]);
  assert.equal(firstChart.body.rows.length, 20);
  assert.deepEqual(new Set([...firstChart.body.rows, ...nextChart.body.rows].map(({ id }) => id)),
    new Set([branchId, secondBranchId, ...chartBranches.map(({ id }) => id)]));
  const filtered = (await api('GET', chartPath + '&days=2&branchId=' + branchId)).body.rows;
  assert.deepEqual(filtered.map(({ id }) => id), [branchId]);
  assert.deepEqual(filtered[0].points.find(({ date }) => date === yesterday), { date: yesterday, price: 22000 });
  const todayOnly = (await api('GET', chartPath + '&days=1&branchId=' + branchId)).body.rows;
  assert.ok(todayOnly.every(({ points }) => points.every(({ date }) => date === tashkentDate)));
  const intradayPrices = todayOnly[0].points.map(({ price, observedAt }) => {
    assert.ok(Number.isFinite(Date.parse(observedAt)));
    return price;
  });
  assert.ok(intradayPrices.includes(17000) && intradayPrices.includes(22000));
  const allDays = (await api('GET', chartPath + '&days=all&branchId=' + branchId)).body.rows;
  assert.ok(allDays[0].points.some(({ date }) => date === '2025-03-02'));
  const unobserved = await Branch.create({ ...branchInput, company: company._id, name: 'No price observations' });
  const directory = await api('GET', '/feed?kind=branch-directory&limit=20&product=' + productId);
  assert.equal(directory.status, 200);
  assert.equal(directory.body.nextOffset, null);
  assert.equal(directory.body.rows.length, await Branch.countDocuments());
  assert.deepEqual(directory.body.rows.find(({ id }) => id === unobserved.id),
    { id: unobserved.id, name: unobserved.name, company: company.name });
  assert.deepEqual((await api('GET', chartPath + '&days=30&branchId=' + unobserved.id)).body.rows, []);
  await BranchStock.create({ product: stock.productId, branch: unobserved._id, quantityMilli: 0 });
  assert.deepEqual((await api('GET', chartPath + '&days=30&branchId=' + unobserved.id)).body.rows,
    [{ id: unobserved.id, name: unobserved.name, company: company.name, points: [] }]);
  const missingHistory = (await api('GET', '/feed?kind=branch-chart&group=' + productId)).body;
  assert.deepEqual(missingHistory.rows, []);
  assert.equal((await api('GET', chartPath + '&days=91')).status, 400);
  const noStock = await request('POST', '/products', { ...byWeight, name: 'Out of stock listing', stock: 0 }, merchantToken);
  assert.equal(noStock.status, 201);
  const noStockId = noStock.body.product._id;
  const priceChange = await request('PATCH', '/products/' + noStockId, { price: 18000 }, merchantToken);
  assert.equal(priceChange.status, 200);
  const outOfStockChart = await api('GET', '/feed?kind=branch-chart&days=1&group=' + noStockId + '&branchId=' + branchId);
  assert.deepEqual(outOfStockChart.body.rows[0].points.map(({ price }) => price), [16000, 18000]);
  assert.equal(await PriceObservation.exists({ productId: noStockId }), null);

  const tashkent = await Area.create({ code: 'tashkent-city', name: 'Toshkent shahri' });
  await Branch.updateOne({ _id: secondBranchId }, { $set: { area: tashkent._id } });
  const issuedAt = new Date();
  const evidenceDate = issuedAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
  const sampleAlert = ({ change, status, current }) => ({
    productId: flagged.productId, branchId: flagged.branchId, companyId: flagged.companyId,
    product: flagged.product, branch: flagged.branch, merchant: flagged.merchant, previous: flagged.previous,
    change, status, reason: 'Regional alert fixture', current: { ...flagged.current, id: randomUUID(), ...current },
  });
  await Alert.create([
    sampleAlert({ change: 80, status: 'Closed', current: { date: evidenceDate, observedAt: issuedAt } }),
    sampleAlert({ change: -10, status: 'Open', current: { date: evidenceDate, observedAt: issuedAt } }),
    sampleAlert({ change: 95, status: 'Closed', current: { date: '2020-01-01', observedAt: new Date('2020-01-01') } }),
  ]);
  const [summary] = (await api('GET', '/feed?kind=overview')).body.rows;
  assert.equal(summary.regionalAlerts.areas.length, 14);
  assert.deepEqual(summary.regionalAlerts.areas.find(({ code }) => code === 'tashkent-city'),
    { code: 'tashkent-city', name: 'Toshkent shahri', maxChange: 80, count: 2 });
  assert.deepEqual(summary.regionalAlerts.areas.find(({ code }) => code === 'bukhara'),
    { code: 'bukhara', name: 'Buxoro viloyati', maxChange: null, count: 0 });
  assert.ok(summary.alerts.length && summary.alerts.every(({ change, status }) => change > 0 && status !== 'Closed'));
});

test('competition signals require observed independent prices across the window', {
  skip: !uri && 'Set MARKETWATCH_TEST_REPLICA_URI to a local replica set',
}, async (t) => {
  assert.equal(new URL(uri).hostname, '127.0.0.1');
  const dbName = 'marketwatch_competition_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  const { competitionFeed } = await import('../src/services/competition-signals.js');
  const oid = () => new mongoose.Types.ObjectId();
  const category = oid();
  const candidate = (merchant, change, observedAt) => {
    const productId = oid();
    const companyId = oid();
    const branchId = oid();
    const observation = (at, price) => ({ id: String(oid()), date: at.slice(0, 10), observedAt: at, price, quantity: 1, source: 'Demo fixture' });
    return {
      productId, companyId, branchId, change, reason: 'Sintetik ma’lumot',
      product: { id: String(productId), categoryId: String(category), unit: 'kg', name: 'Guruch' },
      merchant: { id: String(companyId), name: merchant }, branch: { id: String(branchId), name: merchant },
      current: observation(observedAt, 12000 * (1 + change / 100)), previous: observation('2026-11-30T10:00:00Z', 12000),
    };
  };
  await Alert.insertMany([
    candidate('Korzinka', 16, '2026-12-02T13:00:00Z'),
    candidate('Korzinka · Buxoro-1', 43.1, '2026-12-02T16:00:00Z'),
    candidate('Makro · Yangi ToshMI', 28.6, '2026-12-03T05:00:00Z'),
  ]);
  const companies = await Company.insertMany(['O‘zbegim', 'J&M Good Market', 'Millenium Market'].map((name, index) => ({
    name, email: 'fixture-' + index + '@example.test', company_rating: 4, ceo: oid(),
  })));
  const listings = await Product.insertMany(companies.map(({ _id, ceo }) => ({
    merchant: ceo, company: _id, name: 'Guruch', category, unit: 'kg', price: 13000, stock: 3, description: 'Fixture',
  })));
  const read = async () => (await competitionFeed({ limit: 20, offset: 0 })).rows;
  assert.equal((await read())[0].status, 'insufficient');
  await PriceObservation.insertMany(['2026-12-01', '2026-12-03'].map((date, index) => ({
    productId: listings[0]._id, merchantId: listings[0].company, date,
    price: 13000 + index * 500, quantity: 1, source: 'Daily fixture', origin: 'listing',
  })));
  assert.equal((await read())[0].status, 'local-increase');
  const observations = listings.flatMap((listing) => {
    const branchId = oid();
    return ['2026-12-01T12:00:00Z', '2026-12-03T10:00:00Z'].map((at) => ({
      productId: listing._id, companyId: listing.company, branchId, observedAt: at,
      price: 13000, quantity: 1, source: 'Demo fixture',
    }));
  });
  const saved = await BranchPriceObservation.insertMany(observations);
  const [signal] = await read();
  assert.equal(signal.status, 'review');
  assert.equal(signal.startDate, '2026-12-02');
  assert.equal(signal.endDate, '2026-12-03');
  assert.equal(signal.branches.length, 3);
  assert.deepEqual(new Set(signal.localSellers), new Set(companies.map(({ name }) => name)));
  assert.equal(signal.synthetic, true);
  await BranchPriceObservation.updateOne({ _id: saved.at(-1)._id }, { $set: { price: 14000 } });
  const [contradicted] = await read();
  assert.equal(contradicted.status, 'local-increase');
  assert.equal(contradicted.localIncreases[0].name, companies.at(-1).name);
});
