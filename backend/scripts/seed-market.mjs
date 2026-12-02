import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import '../src/app.js';
import areaDefinitions from '../src/config/areas.json' with { type: 'json' };

const models = ['Area', 'Branch', 'BranchStock', 'Category', 'Comment', 'Company', 'MarketEntry',
  'PriceImport', 'PriceObservation', 'Product', 'ProductOpen', 'Rating', 'Sale'];
const id = (key) => new mongoose.Types.ObjectId(createHash('sha256')
  .update('marketwatch-synthetic-v2:' + key).digest('hex').slice(0, 24));
const goods = [
  ['Kartoshka', 'Sabzavotlar', 'kg', 7600], ['Piyoz', 'Sabzavotlar', 'kg', 5700],
  ['Sabzi', 'Sabzavotlar', 'kg', 7200], ['Pomidor', 'Sabzavotlar', 'kg', 12000],
  ['Olma', 'Mevalar', 'kg', 10500], ['Nok', 'Mevalar', 'kg', 13500],
  ['Sut', 'Sut mahsulotlari', 'l', 12500], ['Qatiq', 'Sut mahsulotlari', 'l', 16300],
  ['Non', 'Non mahsulotlari', 'item', 4500], ['Guruch', 'Oziq-ovqat', 'kg', 16600],
  ['Un', 'Oziq-ovqat', 'kg', 9100], ['Yog‘', 'Oziq-ovqat', 'l', 19200],
];
const batch = 'Synthetic market training v2';
const dayMs = 86_400_000;
const now = new Date();
const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
const dateFor = (offset) => new Date(end + offset * dayMs).toISOString().slice(0, 10);
const targetPath = fileURLToPath(new URL('../.env', import.meta.url));
const command = process.argv[2];
const apply = command === '--apply';
const inspect = command === '--inspect';
const safeDirectory = process.argv[3];
const expectedDb = process.argv[4];

function generate(existing, memberships) {
  const data = Object.fromEntries(models.map((name) => [name, []]));
  const existingIds = new Set(existing.map(({ _id }) => String(_id)));
  const syntheticUsers = [];
  const labels = ['observationId,sellerId,productId,date,unit,price,quantity,label,split'];
  function user(key, role, extras = {}) {
    const _id = id('user:' + key);
    if (!existingIds.has(String(_id))) syntheticUsers.push({
      _id, role, phoneNumber: '+99800' + String(parseInt(String(_id).slice(0, 8), 16) % 10_000_000).padStart(7, '0'),
      firstName: 'Synthetic', lastName: key, ...extras,
    });
    return _id;
  }
  data.Area = areaDefinitions.map(({ code, name }) => ({ _id: id('area:' + code), code, name }));
  const categories = new Map([...new Set(goods.map(([, category]) => category))]
    .map((name) => [name, id('category:' + name)]));
  data.Category = [...categories].map(([name, _id]) => ({ _id, name }));
  const shoppers = Array.from({ length: 6 }, (_, i) => user('Shopper-' + i, 'customer'));
  const publisher = existing.find(({ role }) => role === 'admin')?._id ?? user('Import-operator', 'admin');
  const pendingCompany = id('company:pending');
  const pendingCeo = user('Company-applicant', 'customer', { company: pendingCompany, companyStatus: 'pending_creation' });
  const retained = new Map(memberships.map((company) => [String(company._id), company]));
  data.Company.push({ _id: pendingCompany, ceo: pendingCeo, name: 'Synthetic · Navro‘z savdo',
    email: 'pending@example.test', company_rating: 4.2, approvalStatus: 'pending' });
  retained.delete(String(pendingCompany));
  const seenCeo = new Set();
  for (let i = 0; i < 10; i++) {
    const _id = id('company:' + i);
    const ceo = user('Seller-' + i, 'merchant', { company: _id, companyStatus: 'active' });
    if (!retained.has(String(_id))) retained.set(String(_id), { _id, ceo, approvalStatus: 'active' });
  }
  const joiner = user('Membership-applicant', 'customer', { company: id('company:0'), companyStatus: 'pending' });
  const favorites = [...new Map(existing.flatMap(({ favoriteIds = [] }) => favoriteIds)
    .map((value) => [String(value), value])).values()];
  for (const [i, company] of [...retained.values()].entries()) {
    const { _id, ceo, approvalStatus = 'active', workers = [], joinRequests = [] } = company;
    if (!ceo || seenCeo.has(String(ceo))) throw new Error('An existing company link has no unique owner.');
    seenCeo.add(String(ceo));
    const area = data.Area[i % data.Area.length];
    const entry = { _id, ceo, approvalStatus, workers, joinRequests, products: [],
      name: 'Synthetic · Bozor ' + (i + 1), email: 'market-' + (i + 1) + '@example.test',
      company_rating: 4 + (i % 10) / 10 };
    if (_id.equals(id('company:0'))) entry.joinRequests = [...new Map([...joinRequests, joiner].map((key) => [String(key), key])).values()];
    data.Company.push(entry);
    if (approvalStatus !== 'active') continue;
    const branch = id('branch:' + _id);
    data.Branch.push({ _id: branch, company: _id, area: area._id, name: 'Asosiy filial', address: 'Synthetic · Bozor ko‘chasi' });
    const productKeys = goods.map((_, index) => id('product:' + _id + ':' + index));
    if (i === 0 || data.Product.length === 0) {
      productKeys.push(...favorites.filter((value) => !productKeys.some((key) => key.equals(value))));
    }
    for (const [j, product] of productKeys.entries()) {
      const [name, category, unit, base] = goods[j % goods.length];
      if (data.Product.some(({ _id }) => _id.equals(product))) continue;
      const rating = id('rating:' + product);
      const stock = 18 + ((i + j * 7) % 65);
      entry.products.push(product);
      data.Rating.push({ _id: rating, merchant: ceo, value: 3.5 + (j % 14) / 10 });
      const days = 180;
      let latestPrice;
      for (let d = 0; d < days; d++) {
        const phase = (d + i * 17 + j * 11) % 83;
        const label = phase === 31 ? 'spike' : phase === 54 ? 'drop'
          : phase >= 67 && phase <= 70 ? 'level_shift' : 'normal';
        const effect = { spike: 1.38, drop: .66, level_shift: 1.24, normal: 1 }[label];
        const price = Math.round((base * (1 + i % 7 * .025 + .035 * Math.sin(d / 10)
          + .026 * Math.cos(d * 1.91 + j) + d * .00035) * effect) / 10) * 10;
        latestPrice = price;
        const date = dateFor(d - days + 1);
        const observation = id('observation:' + product + ':' + date);
        const quantity = 1;
        const reviewStatus = label === 'spike' && (i + j) % 3 === 0 ? 'Investigating' : undefined;
        data.PriceObservation.push({ _id: observation, merchantId: _id, productId: product, date,
          price, quantity, source: batch, origin: 'listing', listing: { price, quantity, area: area._id }, reviewStatus });
        labels.push([observation, _id, product, date, unit, price, quantity, label,
          d < 125 ? 'train' : d < 150 ? 'validation' : 'test'].join(','));
      }
      data.Product.push({ _id: product, merchant: ceo, company: _id, name, category: categories.get(category),
        branch, unit, price: latestPrice, stock, inventoryManaged: true, rating, viewCount: 18 + j * 3 + i,
        description: 'Sintetik narx monitoringi namunasi.' });
      data.BranchStock.push({ product, branch, quantityMilli: stock * 1000 });
      data.Sale.push({ merchant: ceo, product, branch, requestId: randomUUID(),
        quantityMilli: 2000, unit, priceUzs: latestPrice, createdAt: new Date(end - dayMs) });
      data.Comment.push({ user: shoppers[j % shoppers.length], product, text: 'Sintetik namuna · Mahsulot sifatli.' });
      data.ProductOpen.push({ product, customer: shoppers[j % shoppers.length], countedAt: now });
    }
  }
  const trackedSeller = id('external:seller');
  const trackedProduct = id('external:product');
  data.MarketEntry.push(
    { _id: trackedSeller, kind: 'merchant', name: 'Synthetic · Mustaqil bozor', active: true, type: 'Market', region: 'Toshkent shahri' },
    { _id: trackedProduct, kind: 'product', name: 'Synthetic · Import guruchi', active: true, unit: 'kg', categoryId: categories.get('Oziq-ovqat') },
  );
  for (const [i, price] of [10000, 10400, 13500].entries()) data.PriceObservation.push({
    merchantId: trackedSeller, productId: trackedProduct, date: dateFor(i - 3), price, quantity: 1,
    source: batch, origin: 'import', reviewStatus: i === 2 ? 'Open' : undefined,
  });
  data.PriceImport.push({ source: batch, added: 3, updated: 0, publishedBy: publisher });
  return { data, syntheticUsers, csv: labels.join('\n') + '\n' };
}

if (!apply && !inspect) throw new Error('Use --inspect or --apply BACKUP_DIRECTORY EXPECTED_DATABASE.');
if (apply && (!safeDirectory || !isAbsolute(safeDirectory) || !expectedDb)) {
  throw new Error('An absolute backup directory and exact database name are required.');
}
const uri = process.env.MARKETWATCH_SEED_URI ?? dotenv.parse(await readFile(targetPath)).MONGO_DB_URI;
if (process.env.MARKETWATCH_SEED_URI && URL.parse(uri)?.hostname !== '127.0.0.1') {
  throw new Error('The test URI override must use 127.0.0.1.');
}
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoCreate: apply, autoIndex: apply });
} catch (error) {
  throw new Error('Could not connect to MongoDB (' + error.name + ').');
}
try {
  const database = mongoose.connection.name;
  const { User, Company } = mongoose.models;
  if (apply && database !== expectedDb) throw new Error('Database name does not match the approved target.');
  const counts = Object.fromEntries(await Promise.all(models.map(async (name) => [name, await mongoose.models[name].countDocuments()])));
  console.log(JSON.stringify({ database, users: await User.countDocuments(), counts }));
  if (apply) {
    const diff = relative(fileURLToPath(new URL('../../', import.meta.url)), safeDirectory);
    if (!diff.startsWith('..') && !isAbsolute(diff)) throw new Error('Store backups outside the repository.');
    await mkdir(safeDirectory, { recursive: true });
    const file = join(safeDirectory, 'market-backup-' + randomUUID() + '.ejson');
    const csvPath = join(safeDirectory, 'training-observations-' + randomUUID() + '.csv');
    await Promise.all([...models, 'User'].map((name) => mongoose.models[name].init()));
    const stats = await mongoose.connection.transaction(async (session) => {
      const existing = await User.find().select('role company favoriteIds').session(session).lean();
      const ids = existing.flatMap(({ company }) => company ? [company] : []);
      const memberships = await Company.find({ _id: { $in: ids } }).session(session).lean();
      if (new Set(ids.map(String)).size !== memberships.length) throw new Error('Some user-company references already lack a company.');
      const { data, syntheticUsers, csv } = generate(existing, memberships);
      const backup = { database, addedUserIds: syntheticUsers.map(({ _id }) => _id), documents: {} };
      for (const name of models) backup.documents[name] = await mongoose.models[name].collection.find({}, { session }).toArray();
      const encoded = mongoose.mongo.BSON.EJSON.stringify(backup, { relaxed: false });
      await writeFile(file, encoded, { mode: 0o600 });
      if (await readFile(file, 'utf8') !== encoded) throw new Error('Backup verification failed.');
      await writeFile(csvPath, csv, { mode: 0o600 });
      if (syntheticUsers.length) await User.insertMany(syntheticUsers, { session });
      for (const name of models) {
        const Model = mongoose.models[name];
        await Model.deleteMany({}, { session });
        await Model.insertMany(data[name], { session });
        if (await Model.countDocuments().session(session) !== data[name].length) throw new Error('Seed count mismatch: ' + name);
      }
      return { generated: Object.fromEntries(models.map((name) => [name, data[name].length])),
        usersAdded: syntheticUsers.length, labels: csv.split('\n').length - 2 };
    });
    console.log(JSON.stringify({ ...stats, backup: file, trainingCsv: csvPath }));
  }
} finally {
  await mongoose.disconnect();
}
