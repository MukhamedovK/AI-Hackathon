import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import '../src/app.js';
import { createAlert } from '../src/services/alerts.js';
import { listingPrice } from '../src/services/price-monitoring.js';
import { retailProfiles } from './demo-retailers.mjs';

const seedSources = ['Bozor monitoringi v2', 'Synthetic market training v2'];
const demoSource = 'Demo narx kuzatuvi';
const objectId = (key) => new mongoose.Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));
const demoBranchId = (company) => objectId('marketwatch-synthetic-v2:branch:' + company);
const observationTime = (date) => new Date(date + 'T00:00:00Z');
const variantSources = ['Demo · Narx yorlig‘i', 'Demo · Kassa cheki', 'Demo · Onlayn katalog', 'Demo · Do‘kon kuzatuvi'];

async function diversifyAlerts() {
  const { Alert, Branch, BranchPriceObservation, Company, PriceObservation, Product } = mongoose.models;
  const brands = [...new Set(retailProfiles.map(({ chain }) => chain))];
  const companies = await Company.find({ email: /^market-\d+@example\.test$/, approvalStatus: 'active' })
    .select('name email').lean();
  companies.sort((a, b) => a.email.localeCompare(b.email, 'en', { numeric: true }));
  const branches = await Branch.find({ _id: { $in: companies.map(({ _id }) => demoBranchId(_id)) } }).select('company').lean();
  const byCompany = new Map(branches.map((branch) => [String(branch.company), branch._id]));
  const products = await Product.find({ company: { $in: companies.map(({ _id }) => _id) } })
    .select('name company branch price discount').sort({ name: 1, _id: 1 }).lean();
  const listings = new Map();
  for (const product of products) {
    const key = String(product.company);
    if (!product.branch?.equals(byCompany.get(key))) continue;
    if (!listings.has(key)) listings.set(key, []);
    listings.get(key).push(product);
  }
  const latestSeed = await PriceObservation.findOne({ source: { $in: seedSources }, origin: 'listing' })
    .select('date').sort({ date: -1, _id: -1 }).lean();
  if (!latestSeed) throw new Error('No existing demo price observations found.');
  const plans = brands.map((brand, index) => {
    const company = companies.find(({ _id, name }) =>
      (name === brand || name.startsWith(brand + ' · ')) && listings.has(String(_id)));
    if (!company) throw new Error('No verified demo listings found for ' + brand);
    const options = listings.get(String(company._id));
    const product = options[index % options.length];
    return { brand, product, source: variantSources[index % variantSources.length], index };
  });
  await Promise.all([Alert.init(), BranchPriceObservation.init()]);
  const added = await Promise.all(plans.map(async ({ brand, product, source, index }) => {
    const price = listingPrice(product);
    if (price <= 0) throw new Error('Demo product has no positive price for ' + brand);
    const base = observationTime(latestSeed.date).getTime();
    const ids = ['prior', 'change'].map((label) => objectId('marketwatch-diverse-demo-v1:' + brand + ':' + label));
    await BranchPriceObservation.bulkWrite(ids.map((_id, step) => ({
      updateOne: { filter: { _id }, upsert: true, update: { $setOnInsert: {
        productId: product._id, branchId: product.branch, companyId: product.company,
        observedAt: new Date(base + (step * 8 + index + 1) * 3_600_000),
        price: step ? Math.round(price * (1.16 + index * .025)) : price, quantity: 1, source,
      } } },
    })));
    const result = await createAlert({
      previousObservationId: String(ids[0]), currentObservationId: String(ids[1]),
      reason: 'Demo ogohlantirishi. Turli savdo nuqtalarida narx o‘zgarishini tekshirish uchun yaratilgan misol.',
    });
    return { brand, source: result.alert.current.source, added: result.created };
  }));
  console.log(JSON.stringify({ diversifiedAlerts: added, originalPriceObservations: await PriceObservation.countDocuments() }));
}

async function seedAlerts() {
  const { Alert, Branch, BranchPriceObservation, Company, PriceObservation, Product } = mongoose.models;
  const companies = await Company.find({ email: /^market-\d+@example\.test$/, approvalStatus: 'active' }).distinct('_id');
  const branches = await Branch.find({ _id: { $in: companies.map(demoBranchId) } }).select('company').lean();
  const byCompany = new Map(branches.map((branch) => [String(branch.company), branch._id]));
  const products = (await Product.find({ company: { $in: companies } })
    .select('company branch price discount updatedAt').lean())
    .filter((product) => product.branch?.equals(byCompany.get(String(product.company))));
  if (!products.length) throw new Error('No verified demo listings found.');
  const observations = await PriceObservation.find({
    productId: { $in: products.map(({ _id }) => _id) }, source: { $in: seedSources }, origin: 'listing',
  }).select('productId merchantId date price quantity listing').sort({ date: 1, _id: 1 }).lean();
  const byProduct = new Map();
  for (const row of observations) {
    const productId = String(row.productId);
    if (!byProduct.has(productId)) byProduct.set(productId, []);
    byProduct.get(productId).push(row);
  }

  const historyWrites = [];
  const candidates = [];
  for (const product of products) {
    const rows = (byProduct.get(String(product._id)) ?? []).filter(({ merchantId }) => merchantId.equals(product.company));
    const prices = rows.map((row) => {
      const { price, quantity } = row.listing ?? row;
      return { price: price / quantity, observedAt: observationTime(row.date) };
    });
    prices.push({ price: listingPrice(product), observedAt: product.updatedAt ?? new Date() });
    const priceHistory = prices.filter(({ price }, index) => index === 0 || prices[index - 1].price !== price).slice(-5);
    historyWrites.push({ updateOne: {
      filter: { _id: product._id, price: product.price, discount: product.discount ?? null, priceHistory: { $exists: false } },
      update: { $set: { priceHistory } }, timestamps: false,
    } });
    for (let index = rows.length - 1; index > 0; index--) {
      if (prices[index - 1].price <= 0 || prices[index].price / prices[index - 1].price < 1.12) continue;
      candidates.push({ product, previous: rows[index - 1], current: rows[index] });
      break;
    }
  }
  candidates.sort((a, b) => b.current.date.localeCompare(a.current.date) || String(a.current._id).localeCompare(String(b.current._id)));
  const selected = candidates.slice(0, 12);
  if (!selected.length) throw new Error('No qualifying increases in the demo observations.');
  await Promise.all([Alert.init(), BranchPriceObservation.init()]);
  const updated = await Product.bulkWrite(historyWrites);
  async function evidenceId(product, row) {
    const _id = objectId('marketwatch-demo-branch-observation:' + row._id);
    const { price, quantity } = row.listing ?? row;
    await BranchPriceObservation.updateOne({ _id }, { $setOnInsert: {
      productId: product._id, branchId: product.branch, companyId: product.company,
      observedAt: observationTime(row.date), price, quantity, source: demoSource,
    } }, { upsert: true, runValidators: true });
    return String(_id);
  }
  let added = 0;
  for (const { product, previous, current } of selected) {
    const [previousObservationId, currentObservationId] = await Promise.all([
      evidenceId(product, previous), evidenceId(product, current),
    ]);
    const { created } = await createAlert({
      previousObservationId, currentObservationId,
      reason: 'Demo ogohlantirishi. Bir filialdagi ketma-ket narx kuzatuvlarida birlik narxi kamida 12% oshgan.',
    });
    added += Number(created);
  }
  console.log(JSON.stringify({ productHistoriesAdded: updated.modifiedCount, demoAlertsChecked: selected.length,
    demoAlertsAdded: added, originalPriceObservations: await PriceObservation.countDocuments(),
    demoBranchObservations: await BranchPriceObservation.countDocuments({ source: demoSource }) }));
}

const [expectedDatabase, mode] = process.argv.slice(2);
if (!expectedDatabase) throw new Error('Pass the expected database name.');
if (mode && mode !== '--diversify') throw new Error('Unknown alert seed mode.');
const uri = dotenv.parse(await readFile(new URL('../.env', import.meta.url))).MONGO_DB_URI;
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
} catch (error) {
  throw new Error('Could not connect to MongoDB (' + error.name + ').');
}
try {
  if (mongoose.connection.name !== expectedDatabase) throw new Error('Database name does not match the target.');
  if (mode === '--diversify') await diversifyAlerts();
  else await seedAlerts();
} finally {
  await mongoose.disconnect();
}
