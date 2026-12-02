import { Category } from '../models/category.js';
import { Company } from '../models/company.js';
import { MarketEntry } from '../models/market-entry.js';
import { PriceImport } from '../models/price-import.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { approvedCompany } from './companies.js';
import { demoCategoryIds, demoCompanyIds } from './market-provenance.js';
import { listingPrice, listingSource } from './price-monitoring.js';

function entryFields(entry) {
  return entry.kind === 'merchant'
    ? { name: entry.name, type: entry.type, region: entry.region, rating: entry.rating ?? null, active: entry.active }
    : { name: entry.name, categoryId: String(entry.categoryId), unit: entry.unit, active: entry.active };
}

export async function monitoringDirectory(session = null) {
  const companies = await Company.find({ ...approvedCompany, _id: { $nin: demoCompanyIds } })
    .select('name company_rating').session(session).lean();
  const listings = await Product.find({ company: { $in: companies.map(({ _id }) => _id) } })
    .select('name area location company category unit stock price discount updatedAt')
    .populate({ path: 'area', select: 'name', ordered: true }).session(session).lean();
  const entries = await MarketEntry.find().session(session).lean();
  const allCategories = await Category.find().select('name').session(session).lean();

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
    const region = listing.area?.name ?? listing.location;
    if (region) regions.get(merchantId).add(region);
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
  return {
    merchants: [...merchants.values()].sort(byName), products: [...products.values()].sort(byName),
    categories: categories.sort(byName), currentOffers,
  };
}

export async function dashboardSnapshot() {
  const directory = await monitoringDirectory();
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
