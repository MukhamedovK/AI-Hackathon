import { Types } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../http.js';
import { Branch } from '../models/branch.js';
import { BranchPriceObservation } from '../models/branch-price-observation.js';
import { Company } from '../models/company.js';
import { Product } from '../models/product.js';
import { objectId } from '../routers/catalog-shared.js';
import { createAlert } from './alerts.js';
import { approvedCompany } from './companies.js';

export const marketguardScanInput = z.strictObject({
  productId: objectId.optional(),
  branchId: objectId.optional(),
  limit: z.number().int().min(1).max(50).default(25),
  offset: z.number().int().min(0).max(100_000).default(0),
});

const historySize = 32;
const baselineWindowMs = 30 * 86_400_000;
const dateOf = (row) => row.observedAt.toISOString().slice(0, 10);
const priceOf = (row) => row.price / row.quantity;
const percentage = (price, baseline) => (price / baseline - 1) * 100;

function dailyHistory(rows) {
  // The input is newest first. Use the last known unit price per calendar day.
  const byDay = new Map();
  for (const row of rows) if (!byDay.has(dateOf(row))) byDay.set(dateOf(row), row);
  return [...byDay.values()].reverse();
}

function regionalKey(series, row) {
  return JSON.stringify([String(series.product._id), String(series.branch.area), dateOf(row)]);
}

function modelFeatures(series, row, previous, history, peers) {
  if (!series.branch.area || !previous || history.length < 3) return null;
  const byBranch = new Map();
  for (const peer of peers.get(regionalKey(series, row)) ?? []) {
    if (peer.branchId === String(series.branch._id) || peer.observedAt > row.observedAt || byBranch.has(peer.branchId)) continue;
    byBranch.set(peer.branchId, peer.price);
  }
  const otherPrices = [...byBranch.values()].sort((a, b) => a - b);
  if (!otherPrices.length) return null;
  const middle = Math.floor(otherPrices.length / 2);
  const regionalMedian = (otherPrices[middle] + otherPrices[Math.floor((otherPrices.length - 1) / 2)]) / 2;
  const window = history.slice(-5).map(priceOf);
  const mean = window.reduce((a, b) => a + b, 0) / window.length;
  const deviation = Math.sqrt(window.reduce((sum, price) => sum + (price - mean) ** 2, 0) / window.length);
  const price = priceOf(row);
  return { price, price_change_pct: percentage(price, priceOf(previous)),
    regional_deviation_pct: percentage(price, regionalMedian), price_volatility_pct: deviation / mean * 100 };
}

async function readRegionalPeers(series) {
  const eligible = series.filter(({ branch, daily }) => branch.area && daily.length >= 14);
  if (!eligible.length) return new Map();
  const dates = eligible.flatMap(({ daily }) => daily.map(({ observedAt }) => observedAt.getTime()));
  const start = new Date(Math.min(...dates));
  start.setUTCHours(0, 0, 0, 0);
  const markets = await Branch.find({ area: { $in: eligible.map(({ branch }) => branch.area) },
    company: { $in: eligible.map(({ product }) => product.company) } }).select('area company').lean();
  const byBranch = new Map(markets.map((branch) => [String(branch._id), branch]));
  const history = await BranchPriceObservation.find({
    productId: { $in: eligible.map(({ product }) => product._id) }, branchId: { $in: markets.map(({ _id }) => _id) },
    observedAt: { $gte: start, $lte: new Date(Math.max(...dates)) }, price: { $gt: 0 }, quantity: { $gt: 0 },
  }).select('productId companyId branchId observedAt price quantity').sort({ observedAt: -1, _id: -1 }).limit(5000).maxTimeMS(5000).lean();
  const peers = new Map();
  for (const row of history) {
    const branch = byBranch.get(String(row.branchId));
    if (!branch?.company.equals(row.companyId)) continue;
    const key = regionalKey({ product: { _id: row.productId }, branch }, row);
    if (!peers.has(key)) peers.set(key, []);
    peers.get(key).push({ branchId: String(row.branchId), observedAt: row.observedAt, price: priceOf(row) });
  }
  return peers;
}

async function readSeries({ productId, branchId, limit, offset }) {
  const filter = { price: { $gt: 0 }, quantity: { $gt: 0 }, observedAt: { $lte: new Date() } };
  if (productId) filter.productId = new Types.ObjectId(productId);
  if (branchId) filter.branchId = new Types.ObjectId(branchId);
  const groups = await BranchPriceObservation.aggregate([
    { $match: filter },
    { $sort: { productId: 1, branchId: 1, observedAt: -1, _id: -1 } },
    { $group: { _id: { product: '$productId', branch: '$branchId', company: '$companyId' },
      rows: { $firstN: { n: historySize, input: { _id: '$_id', observedAt: '$observedAt', price: '$price', quantity: '$quantity' } } } } },
    { $match: { 'rows.1': { $exists: true } } },
    { $sort: { '_id.product': 1, '_id.branch': 1, '_id.company': 1 } },
    { $skip: offset },
    { $limit: limit + 1 },
  ]).option({ maxTimeMS: 5000 });
  return { groups: groups.slice(0, limit), nextOffset: groups.length > limit ? offset + limit : null };
}

async function buildOffers(groups) {
  const ids = (field) => groups.map(({ _id }) => _id[field]);
  const [products, branches, companies] = await Promise.all([
    Product.find({ _id: { $in: ids('product') } }).select('name unit category company priceHistory').lean(),
    Branch.find({ _id: { $in: ids('branch') } }).select('area company name').lean(),
    Company.find({ _id: { $in: ids('company') }, ...approvedCompany }).select('_id').lean(),
  ]);
  const productById = new Map(products.map((product) => [String(product._id), product]));
  const branchById = new Map(branches.map((branch) => [String(branch._id), branch]));
  const eligible = new Set(companies.map(({ _id }) => String(_id)));
  const series = groups.flatMap(({ _id, rows }) => {
    const product = productById.get(String(_id.product));
    const branch = branchById.get(String(_id.branch));
    if (!eligible.has(String(_id.company)) || !product?.company?.equals(_id.company) || !branch?.company.equals(_id.company)) return [];
    const [current] = rows;
    const previous = rows.find(({ observedAt }) => observedAt < current.observedAt);
    if (!previous) return [];
    return [{ product, branch, current, previous, daily: dailyHistory(rows) }];
  });
  const peers = await readRegionalPeers(series);
  return series.flatMap((group) => {
    const { product, branch, current, previous, daily } = group;
    if (priceOf(current) === priceOf(previous)) return [];
    const history = daily.filter((row) => dateOf(row) < dateOf(current));
    const pricesByDay = new Map(history.map((row) => [dateOf(row), priceOf(row)]));
    const currentDay = dateOf(current);
    const firstDay = new Date(Date.parse(currentDay) - baselineWindowMs).toISOString().slice(0, 10);
    let usesListingHistory = false;
    // Product history is listing-wide. Use it only for the statistical comparison and
    // keep branch observations authoritative whenever both sources have a price that day.
    for (const { observedAt, price } of [...(product.priceHistory ?? [])].reverse()) {
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(observedAt?.getTime())) continue;
      const day = dateOf({ observedAt });
      if (day < firstDay || day >= currentDay || pricesByDay.has(day)) continue;
      pricesByDay.set(day, price);
      usesListingHistory = true;
    }
    const features = modelFeatures(group, current, previous, history, peers);
    const baseline = features ? history.flatMap((row, i) =>
      modelFeatures(group, row, history[i - 1], history.slice(0, i), peers) ?? []) : [];
    return [{ ...group, usesListingHistory, offer: {
      seller_id: String(product.company), item_id: String(product._id), item_name: product.name,
      category: String(product.category), comparison_level: 'A',
      attributes: { listing_id: String(product._id) }, branch_id: String(branch._id),
      price: priceOf(current), quantity: 1, unit: product.unit === 'item' ? 'piece' : product.unit ?? 'piece',
      currency: 'UZS', as_of: dateOf(current),
      history: [...pricesByDay].sort(([left], [right]) => left.localeCompare(right)).map(([date, price]) => ({ date, price })),
      ...(features && { anomaly_features: features }),
      ...(baseline.length >= 10 && { anomaly_baseline_rows: baseline }),
    } }];
  });
}

async function analyze({ url, key }, items) {
  try {
    const response = await fetch(new URL('/analyze', url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(28_000),
      headers: { 'Content-Type': 'application/json', 'x-marketguard-key': key },
      body: JSON.stringify({ offers: items.map(({ offer }) => offer) }),
    });
    if (!response.ok) throw new HttpError(502, 'MarketGuard returned an error.');
    const report = await response.json();
    const results = new Map(report.offers?.map((result) => [result.index, result]));
    if (report.status !== 'completed' || results.size !== items.length
      || items.some((_, index) => results.get(index)?.status !== 'analyzed')) {
      throw new HttpError(502, 'MarketGuard returned an invalid analysis.');
    }
    return results;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.name === 'TimeoutError') throw new HttpError(504, 'MarketGuard analysis timed out.');
    throw new HttpError(502, 'Could not complete the MarketGuard analysis.');
  }
}

export async function scanMarketPrices(config, options, backendHost) {
  if (!config) throw new HttpError(503, 'MarketGuard is not configured.');
  if (new URL(config.url).host === backendHost?.toLowerCase()) {
    throw new HttpError(503, 'MarketGuard must use the Python service origin.');
  }
  const { groups, nextOffset } = await readSeries(options);
  const items = groups.length ? await buildOffers(groups) : [];
  const summary = { examined: groups.length, analyzed: items.length, insufficientHistory: 0,
    mlScored: 0, alertsCreated: 0, alertsExisting: 0 };
  if (!items.length) return { summary, results: [], nextOffset };
  const report = await analyze(config, items);
  async function handleResult(item, index) {
    const { price_monitor: monitor, anomaly } = report.get(index).analyses ?? {};
    const statistic = monitor?.status === 'analyzed' && Number.isFinite(monitor.increase_pct) ? monitor : null;
    const machine = typeof anomaly?.is_anomaly === 'boolean' && Number.isFinite(anomaly.anomaly_score) ? anomaly : null;
    if (!statistic) summary.insufficientHistory++;
    if (machine) summary.mlScored++;
    const historicalIncrease = statistic && ['medium', 'high'].includes(statistic.risk_level)
      && priceOf(item.current) > priceOf(item.previous);
    let alertId = null;
    if (historicalIncrease || machine?.is_anomaly) {
      const reasons = [];
      if (historicalIncrease) reasons.push(item.usesListingHistory
        ? `Birlik narxi filial va mahsulot e’lonining birlashtirilgan tarixiy medianasidan ${statistic.increase_pct}% yuqori.`
        : `Birlik narxi filialning tarixiy medianasidan ${statistic.increase_pct}% yuqori.`);
      if (machine?.is_anomaly) reasons.push('Isolation Forest narx o‘zgarishini noodatiy signal sifatida belgiladi.');
      const { alert, created } = await createAlert({
        previousObservationId: String(item.previous._id), currentObservationId: String(item.current._id),
        reason: 'MarketGuard AI. ' + reasons.join(' '),
      });
      alertId = alert.id;
      summary[created ? 'alertsCreated' : 'alertsExisting']++;
    }
    return { observationId: String(item.current._id), product: item.product.name, branch: item.branch.name, currentPrice: priceOf(item.current),
      previousPrice: priceOf(item.previous), baseline: statistic?.baseline_price ?? null,
      risk: machine?.is_anomaly ? 'review' : statistic?.risk_level ?? 'unknown', alertId };
  }
  const results = [];
  // Limit concurrent alert writes without adding a database round trip per signal in series.
  const alertBatchSize = 5;
  for (let start = 0; start < items.length; start += alertBatchSize) {
    const batch = items.slice(start, start + alertBatchSize);
    results.push(...await Promise.all(batch.map((item, offset) => handleResult(item, start + offset))));
  }
  return { summary, results, nextOffset };
}
