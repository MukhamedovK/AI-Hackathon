import { Alert } from '../models/alert.js';
import { BranchPriceObservation } from '../models/branch-price-observation.js';
import { Company } from '../models/company.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { approvedCompany } from './companies.js';

const dayMs = 86_400_000;
const localOffset = 5 * 3_600_000;
const dayOf = (timestamp) => new Date(timestamp.getTime() + localOffset).toISOString().slice(0, 10);
const dayStart = (day) => new Date(day + 'T00:00:00+05:00').getTime();
const addDays = (day, count) => dayOf(new Date(dayStart(day) + count * dayMs));
const normalized = (name) => String(name ?? '').normalize('NFKC').trim().toLowerCase()
  .replace(/[‘’ʻʼ`]/gu, "'").replace(/\s+/g, ' ');
const itemKey = (name, category, unit) => JSON.stringify([normalized(name), String(category), unit]);
const smallSellers = new Set(["o'zbegim", 'j&m good market', 'millenium market']);
const chains = ['korzinka', 'makro', 'havas'];
const chainOf = (name) => chains.find((chain) => normalized(name).split(/[\s·—–-]/u)[0] === chain);
const unitPrice = ({ price, quantity }) => price / quantity;

function alertWindows(alerts) {
  const groups = new Map();
  for (const alert of alerts) {
    const { product, merchant, branch, current, change } = alert;
    const chain = chainOf(merchant?.name);
    if (!chain || !product?.name || !product.categoryId || !product.unit || !branch?.id || !current?.observedAt || !(change > 0)) continue;
    const key = itemKey(product.name, product.categoryId, product.unit);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id: String(alert._id), name: product.name, category: product.categoryId, unit: product.unit,
      day: dayOf(current.observedAt), chain, merchant: merchant.name, branch, change,
      demo: /^Demo\b|^Sintetik ma’lumot$/iu.test(current.source ?? '') || /^Demo\b|^Sintetik ma’lumot$/iu.test(alert.reason ?? '') });
  }
  return [...groups].flatMap(([key, group]) => {
    const days = [...new Set(group.map(({ day }) => day))].sort();
    let previousEnd = '';
    const windows = [];
    for (const start of days) {
      if (start <= previousEnd) continue;
      for (const end of [start, addDays(start, 1)]) {
        const branches = new Map();
        for (const row of group) {
          if (row.day < start || row.day > end) continue;
          if (!branches.has(row.branch.id) || branches.get(row.branch.id).change < row.change) branches.set(row.branch.id, row);
        }
        const rows = [...branches.values()];
        const chainCount = new Set(rows.map(({ chain }) => chain)).size;
        if (rows.length < 3 || chainCount < 2) continue;
        windows.push({ key, start, end, chainCount, rows });
        previousEnd = end;
        break;
      }
    }
    return windows;
  });
}

function localComparison(window, listings, observationsByProduct, dailyByProduct, sellerNames) {
  const expected = new Set(listings.map(({ company }) => String(company)));
  const compared = new Map();
  const increases = new Map();
  const baselineStart = dayStart(addDays(window.start, -7));
  const start = dayStart(window.start);
  const end = dayStart(addDays(window.end, 1));
  const endDay = dayStart(window.end);
  function noteIncrease(company, before, after) {
    const change = (after / before - 1) * 100;
    if (change > (increases.get(company)?.change ?? 0)) {
      increases.set(company, { name: sellerNames.get(company), change });
    }
  }
  for (const listing of listings) {
    const company = String(listing.company);
    const byBranch = new Map();
    for (const row of observationsByProduct.get(String(listing._id)) ?? []) {
      const time = row.observedAt.getTime();
      if (time < baselineStart || time >= end || !row.companyId.equals(listing.company)) continue;
      const price = unitPrice(row);
      if (!Number.isFinite(price) || price <= 0) continue;
      const key = String(row.branchId);
      const branch = byBranch.get(key) ?? { before: null, after: [] };
      if (time < start) {
        if (!branch.before || time > branch.before.time) branch.before = { time, price };
      } else branch.after.push({ time, price, source: row.source });
      byBranch.set(key, branch);
    }
    for (const { before, after } of byBranch.values()) {
      if (!before) continue;
      for (const row of after) noteIncrease(company, before.price, row.price);
      if (!after.some(({ time }) => time >= endDay)) continue;
      compared.set(company, { name: sellerNames.get(company),
        demo: after.some(({ source }) => /^Demo\b|^Sintetik ma’lumot$/iu.test(source ?? '')) });
    }
  }
  for (const listing of listings) {
    const company = String(listing.company);
    if (compared.has(company)) continue;
    const daily = (dailyByProduct.get(String(listing._id)) ?? [])
      .filter((row) => row.merchantId.equals(listing.company) && row.date >= addDays(window.start, -7));
    // Daily listing observations can contradict the premise; branch observations
    // are still required to positively establish that a local branch stayed flat.
    const before = daily.find(({ date }) => date < window.start);
    if (!before || unitPrice(before) <= 0) continue;
    for (const row of daily) {
      if (row.date >= window.start && row.date <= window.end) noteIncrease(company, unitPrice(before), unitPrice(row));
    }
  }
  return { complete: compared.size >= 2 && compared.size === expected.size,
    sellers: [...compared.values()], increases: [...increases.values()] };
}

export async function competitionFeed({ limit, offset }) {
  const alerts = await Alert.find({ change: { $gt: 0 }, 'current.observedAt': { $exists: true } })
    .select('product merchant branch current change reason').sort({ 'current.observedAt': -1, _id: -1 }).limit(500).lean();
  const windows = alertWindows(alerts);
  if (!windows.length) return { rows: [], total: 0, nextOffset: null };
  const smallCompanies = (await Company.find({ ...approvedCompany,
    name: /^(o.zbegim|j&m good market|millenium market)$/iu }).select('name').lean())
    .filter(({ name }) => smallSellers.has(normalized(name)));
  const sellerNames = new Map(smallCompanies.map(({ _id, name }) => [String(_id), name]));
  const products = await Product.find({ company: { $in: smallCompanies.map(({ _id }) => _id) },
    category: { $in: [...new Set(windows.map(({ rows }) => rows[0].category))] },
  }).select('name category unit company').lean();
  const keys = new Set(windows.map(({ key }) => key));
  const listings = new Map();
  for (const product of products) {
    const key = itemKey(product.name, product.category, product.unit ?? 'item');
    if (!keys.has(key)) continue;
    if (!listings.has(key)) listings.set(key, []);
    listings.get(key).push(product);
  }
  const start = Math.min(...windows.map((window) => dayStart(addDays(window.start, -7))));
  const end = Math.max(...windows.map((window) => dayStart(addDays(window.end, 1))));
  const productIds = [...listings.values()].flat().map(({ _id }) => _id);
  const [observations, daily] = await Promise.all([
    BranchPriceObservation.find({ productId: { $in: productIds }, observedAt: { $gte: new Date(start), $lt: new Date(end) } })
      .select('productId branchId companyId observedAt price quantity source').sort({ observedAt: -1, _id: -1 }).limit(5000).lean(),
    PriceObservation.find({ productId: { $in: productIds }, origin: 'listing',
      date: { $gte: dayOf(new Date(start)), $lt: dayOf(new Date(end)) } })
      .select('productId merchantId date price quantity').sort({ date: -1, _id: -1 }).limit(5000).lean(),
  ]);
  function byProduct(records) {
    const groups = new Map();
    for (const row of records) {
      const id = String(row.productId);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return groups;
  }
  const observationsByProduct = byProduct(observations);
  const dailyByProduct = byProduct(daily);
  const rows = windows.flatMap((window) => {
    const comparison = localComparison(window, listings.get(window.key) ?? [], observationsByProduct, dailyByProduct, sellerNames);
    const locals = comparison.sellers;
    const changes = window.rows.map(({ change }) => change);
    return [{ id: window.rows[0].id, product: window.rows[0].name, startDate: window.start, endDate: window.end,
      chainCount: window.chainCount, minChange: Math.min(...changes), maxChange: Math.max(...changes),
      branches: window.rows.map(({ id, day, merchant, branch, change }) => ({ id, day, merchant, name: branch.name, change })),
      status: comparison.increases.length ? 'local-increase' : comparison.complete ? 'review' : 'insufficient',
      localIncreases: comparison.increases,
      localSellers: locals.map(({ name }) => name), synthetic: window.rows.some(({ demo }) => demo) || locals.some(({ demo }) => demo) }];
  }).sort((a, b) => b.endDate.localeCompare(a.endDate) || b.branches.length - a.branches.length);
  return { rows: rows.slice(offset, offset + limit), total: rows.length, nextOffset: offset + limit < rows.length ? offset + limit : null };
}
