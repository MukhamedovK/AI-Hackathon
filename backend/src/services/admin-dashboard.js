import { Category } from '../models/category.js';
import { Types } from 'mongoose';
import { Company } from '../models/company.js';
import { MarketEntry } from '../models/market-entry.js';
import { PriceImport } from '../models/price-import.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { approvedCompany } from './companies.js';
import { demoCategoryIds, demoCompanyIds } from './market-provenance.js';
import { listingPrice, listingSource, productPriceHistory } from './price-monitoring.js';
import { Area } from '../models/area.js';
import { Branch } from '../models/branch.js';
import { listingBranches } from './branch-locations.js';
import { alertDetails, alertFeed, areaEscalations, branchChart, branchHistory, branchOptions } from './alerts.js';
import { competitionFeed } from './competition-signals.js';
import { HttpError } from '../http.js';
import { objectId } from '../routers/catalog-shared.js';

const normal = (value) => String(value ?? '').normalize('NFKC').replace(/[‘’ʻʼ`]/gu, "'").trim().replace(/\s+/g, ' ').toLowerCase();

function groupProducts(products) {
  const groups = new Map();
  for (const item of products) {
    const key = JSON.stringify([normal(item.name), item.categoryId, item.unit]);
    if (!groups.has(key)) groups.set(key, { ...item, listingIds: [] });
    const group = groups.get(key);
    group.listingIds.push(item.id);
    group.active ||= item.active;
  }
  return [...groups.values()].map((group) => {
    group.listingIds.sort();
    return { ...group, id: group.listingIds[0] };
  });
}

function entryFields(entry) {
  return entry.kind === 'merchant'
    ? { name: entry.name, type: entry.type, region: entry.region, rating: entry.rating ?? null, active: entry.active }
    : { name: entry.name, categoryId: String(entry.categoryId), unit: entry.unit, active: entry.active };
}

export async function monitoringDirectory(session = null) {
  async function readListings() {
    const companies = await Company.find({ ...approvedCompany, _id: { $nin: demoCompanyIds } })
      .select('name company_rating').session(session).lean();
    const listings = await Product.find({ company: { $in: companies.map(({ _id }) => _id) } })
      .select('name branch area location company category unit stock price discount updatedAt')
      .session(session).lean();
    return { companies, listings, locations: await listingBranches(listings, session) };
  }
  const readAreas = () => Area.find().select('name').session(session).lean();
  const readEntries = () => MarketEntry.find().session(session).lean();
  const readCategories = () => Category.find().select('name').session(session).lean();
  // A transaction uses one session and must execute its MongoDB operations serially.
  const [{ companies, listings, locations }, areaRows, entries, allCategories] = session
    ? [await readListings(), await readAreas(), await readEntries(), await readCategories()]
    : await Promise.all([readListings(), readAreas(), readEntries(), readCategories()]);
  const areas = new Map(areaRows.map(({ _id, name }) => [String(_id), name]));

  const merchants = new Map();
  const products = new Map();
  const regions = new Map();
  const currentOffers = [];
  for (const company of companies) {
    const id = String(company._id);
    merchants.set(id, {
      id, name: company.name, type: 'Company', region: '', rating: company.company_rating ?? null, active: true, linked: true,
    });
    regions.set(id, new Set());
  }
  for (const listing of listings) {
    const id = String(listing._id);
    const merchantId = String(listing.company);
    products.set(id, {
      id, name: listing.name, categoryId: String(listing.category), unit: listing.unit ?? 'item', active: true, linked: true, merchantId,
    });
    const { assigned, available } = locations.get(id);
    const branchAreas = available.length ? available.map(({ area }) => area) : [assigned?.area ?? listing.area];
    for (const area of branchAreas) {
      const region = areas.get(String(area)) ?? listing.location;
      if (region) regions.get(merchantId).add(region);
    }
    if (listing.stock > 0 && listing.updatedAt) {
      currentOffers.push({
        id: 'listing-' + id, productId: id, merchantId, price: listingPrice(listing), quantity: 1,
        date: listing.updatedAt.toISOString().slice(0, 10), source: listingSource,
      });
    }
  }
  for (const [id, names] of regions) merchants.get(id).region = [...names].sort().join(', ');
  for (const entry of entries) {
    const directory = entry.kind === 'merchant' ? merchants : products;
    const id = String(entry._id);
    const linked = directory.get(id);
    if (entry.linked && !linked) continue;
    directory.set(id, { ...linked, id, ...entryFields(entry), linked: entry.linked });
  }
  const categoryIds = new Set([...products.values()].map(({ categoryId }) => categoryId));
  const categories = allCategories.flatMap(({ _id, name }) => {
    const id = String(_id);
    const demo = demoCategoryIds.has(id);
    if (demo && !categoryIds.has(id)) return [];
    return [{ id, name: demo ? name.replace(/^Demo - /i, '') : name }];
  });
  const byName = (left, right) => left.name.localeCompare(right.name);
  const sortedProducts = [...products.values()].sort(byName);
  return {
    merchants: [...merchants.values()].sort(byName), products: sortedProducts, productGroups: groupProducts(sortedProducts),
    categories: categories.sort(byName), currentOffers,
  };
}

export async function dashboardSnapshot(compact = false, shareRead = false) {
  const directory = await (shareRead ? readDirectory() : monitoringDirectory());
  if (compact) return { version: 1, ...directory, currentOffers: [], observations: [], reviews: {}, imports: [] };
  const [stored, imports] = await Promise.all([
    PriceObservation.find({
      productId: { $in: directory.products.map(({ id }) => id) },
      merchantId: { $in: directory.merchants.map(({ id }) => id) },
    }).sort({ date: -1, _id: 1 }).lean(),
    PriceImport.find().select('source createdAt added updated').sort({ createdAt: -1, _id: -1 }).lean(),
  ]);
  const observations = stored.map(({ _id, productId, merchantId, date, price, quantity, source }) => ({
    id: String(_id), productId: String(productId), merchantId: String(merchantId), date, price, quantity, source,
  }));
  const reviews = Object.fromEntries(stored.filter(({ reviewStatus }) => reviewStatus)
    .map(({ _id, reviewStatus }) => [String(_id), reviewStatus]));
  return {
    version: 1, ...directory, observations, reviews,
    imports: imports.map(({ _id, source, createdAt, added, updated }) => ({
      id: String(_id), source, createdAt: createdAt.toISOString(), added, updated,
    })),
  };
}

const serializeObservation = ({ _id, productId, merchantId, date, price, quantity, source }) => ({
  id: String(_id), productId: String(productId), merchantId: String(merchantId), date, price, quantity, source,
});

let directoryInFlight;
function readDirectory() {
  // Only share overlapping read requests. Writes still obtain their own directory.
  directoryInFlight ??= monitoringDirectory().finally(() => { directoryInFlight = undefined; });
  return directoryInFlight;
}

export async function dashboardFeed(query, { limit, offset }, existingDirectory) {
  const page = (rows, total = rows.length) => ({ rows, total, nextOffset: offset + limit < total ? offset + limit : null });
  if (query.kind === 'alerts') return alertFeed(query, { limit, offset });
  if (query.kind === 'competition-signals') return competitionFeed({ limit, offset });
  if (query.kind === 'product-price-history') return productPriceHistory(query, { limit, offset });
  if (query.kind === 'branch-directory') {
    // Filter labels come from the branch registry, independently of price observations.
    const branches = await Branch.find().select('name company').populate('company', 'name').lean();
    const rows = branches.map(({ _id, name, company }) => ({ id: String(_id), name, company: company?.name ?? '' }))
      .sort((a, b) => a.company.localeCompare(b.company) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return { rows, total: rows.length, nextOffset: null };
  }
  if (query.kind === 'branch-prices' && !query.group) return branchHistory(query, { limit, offset });
  if (query.kind === 'alert-detail') {
    if (!objectId.safeParse(query.focus).success) throw new HttpError(400, 'Invalid alert ID.');
    return alertDetails(query.focus);
  }
  if (query.kind === 'imports') {
    const [total, rows] = await Promise.all([
      PriceImport.countDocuments(),
      PriceImport.find().sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean(),
    ]);
    return page(rows.map(({ _id, source, createdAt, added, updated }) => ({
      id: String(_id), source, createdAt: createdAt.toISOString(), added, updated,
    })), total);
  }
  const directory = existingDirectory ?? await readDirectory();
  if (['branch-options', 'branch-prices', 'branch-chart'].includes(query.kind)) {
    const group = directory.productGroups.find(({ listingIds }) => listingIds.includes(query.group ?? query.product));
    if (query.kind === 'branch-chart') return branchChart(query, { limit, offset }, group?.listingIds ?? []);
    if (query.kind === 'branch-prices') return branchHistory({ branchId: query.branchId }, { limit, offset }, group?.listingIds ?? []);
    const rows = group ? await branchOptions(group.listingIds) : [];
    return { rows, total: rows.length, nextOffset: null };
  }
  if (query.kind === 'overview') {
    const [offers, history, alerts, regionalAlerts] = await Promise.all([
      dashboardFeed({ kind: 'offers' }, { limit: 6, offset: 0 }, directory),
      dashboardFeed({ kind: 'history' }, { limit: 1, offset: 0 }, directory),
      alertFeed({ open: '1', positive: true }, { limit: 2, offset: 0 }),
      areaEscalations(),
    ]);
    return page([{ offers: offers.rows, offerCount: offers.total, observationCount: history.total,
      latestDate: history.rows[0]?.date ?? null, alerts: alerts.rows, alertCount: alerts.total, regionalAlerts }]);
  }
  if (['products', 'merchants', 'categories'].includes(query.kind)) {
    const entries = query.kind === 'products' ? directory.productGroups : directory[query.kind];
    const rows = entries.filter((item) => (!query.category || item.categoryId === query.category)
      && (!query.type || item.type === query.type)
      && normal(item.name + ' ' + (item.region ?? '')).includes(normal(query.q)));
    return page(rows.slice(offset, offset + limit), rows.length);
  }
  const products = new Map(directory.products.map((item) => [item.id, item]));
  const merchants = new Map(directory.merchants.map((item) => [item.id, item]));
  const q = normal(query.q);
  const selected = directory.productGroups.find(({ listingIds }) => listingIds.includes(query.product));
  const filter = {
    productId: { $in: query.product ? selected?.listingIds ?? [] : [...products.keys()] },
    merchantId: { $in: [...merchants.keys()].filter((id) => !query.merchant || id === query.merchant) },
  };
  const matches = (row) => filter.productId.$in.includes(row.productId)
    && filter.merchantId.$in.includes(row.merchantId)
    && normal(products.get(row.productId)?.name + ' ' + merchants.get(row.merchantId)?.name).includes(q);
  const fetchQuery = PriceObservation.find(filter).sort({ date: -1, _id: 1 }).lean();
  if (query.kind === 'chart') {
    if (!query.product) return page([], 0);
    const latest = await PriceObservation.findOne(filter).sort({ date: -1 }).select('date').lean();
    if (!latest) return page([], 0);
    const start = new Date(latest.date);
    start.setUTCDate(start.getUTCDate() - 89);
    const rows = await PriceObservation.find({ ...filter, date: { $gte: start.toISOString().slice(0, 10) } }).lean();
    return { rows: rows.map(serializeObservation) };
  }
  if (query.kind === 'history' && !q) {
    const [rows, total] = await Promise.all([fetchQuery.skip(offset).limit(limit), PriceObservation.countDocuments(filter)]);
    return page(rows.map(serializeObservation), total);
  }
  // Search matches the product and merchant names, so it can run after keeping
  // only the latest observation per pair for the current-offer list.
  const stored = query.kind === 'history' ? await fetchQuery : await PriceObservation.aggregate([
    { $match: Object.fromEntries(Object.entries(filter).map(([key, { $in }]) =>
      [key, { $in: $in.map((id) => new Types.ObjectId(id)) }])) },
    { $sort: { date: -1, _id: 1 } },
    { $group: { _id: { product: '$productId', merchant: '$merchantId' }, entry: { $first: '$$ROOT' } } },
    { $replaceWith: '$entry' },
  ]);
  const rows = stored.map(serializeObservation).filter(matches);
  if (query.kind === 'history') return page(rows.slice(offset, offset + limit), rows.length);
  const latest = new Map();
  for (const row of [...directory.currentOffers.filter(matches), ...rows]) {
    const product = products.get(row.productId);
    if (!product?.active || !merchants.get(row.merchantId)?.active) continue;
    if (product.linked && product.merchantId === row.merchantId && !row.id.startsWith('listing-')) continue;
    const key = row.productId + ':' + row.merchantId;
    if (!latest.has(key)) latest.set(key, row);
  }
  const offers = [...latest.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return page(offers.slice(offset, offset + limit), offers.length);
}
