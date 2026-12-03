import { z } from 'zod';
import { Types } from 'mongoose';
import { HttpError } from '../http.js';
import { Alert, alertStatuses } from '../models/alert.js';
import { Area } from '../models/area.js';
import { Branch } from '../models/branch.js';
import { BranchStock } from '../models/branch-stock.js';
import { BranchPriceObservation } from '../models/branch-price-observation.js';
import { Category } from '../models/category.js';
import { Company } from '../models/company.js';
import { Product } from '../models/product.js';
import { objectId } from '../routers/catalog-shared.js';
import { approvedCompany } from './companies.js';

export const alertInput = z.strictObject({
  previousObservationId: objectId,
  currentObservationId: objectId,
  reason: z.string().trim().min(1).max(2000),
});
export const branchObservationInput = z.strictObject({
  productId: objectId, branchId: objectId, observedAt: z.iso.datetime({ offset: true }),
  price: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER), quantity: z.number().min(0.001).max(Number.MAX_SAFE_INTEGER),
  source: z.string().trim().min(1).max(150),
});
const toObservation = ({ _id, productId, branchId, companyId, observedAt, price, quantity, source }) => ({
  id: String(_id), productId: String(productId), branchId: String(branchId), companyId: String(companyId),
  observedAt, date: observedAt.toISOString().slice(0, 10), price, quantity, source,
});
const toAlert = ({ _id, product, merchant, branch, previous, current, change, reason, status }) =>
  ({ id: String(_id), product, merchant, branch, previous, current, change, reason, status });
const byTime = { observedAt: -1, _id: -1 };
const timestamp = z.iso.datetime({ offset: true });

export async function branchHistory(query, { offset, limit }, listingIds) {
  const filter = listingIds ? { productId: { $in: listingIds } } : {};
  for (const field of ['productId', 'branchId']) {
    if (query[field] === undefined) continue;
    if (!objectId.safeParse(query[field]).success) throw new HttpError(400, 'Invalid ' + field + '.');
    filter[field] = query[field];
  }
  if (query.since !== undefined) {
    if (!timestamp.safeParse(query.since).success) throw new HttpError(400, 'Use an ISO timestamp for since.');
    filter.observedAt = { $gte: new Date(query.since) };
  }
  const rows = await BranchPriceObservation.find(filter).sort(byTime).skip(offset).limit(limit + 1).lean();
  return { rows: rows.slice(0, limit).map(toObservation), nextOffset: rows.length > limit ? offset + limit : null };
}

export async function branchOptions(productIds) {
  const locations = await BranchPriceObservation.aggregate([
    { $match: { productId: { $in: productIds.map((id) => new Types.ObjectId(id)) } } },
    { $group: { _id: '$branchId' } },
  ]);
  const branches = await Branch.find({ _id: { $in: locations.map(({ _id }) => _id) } })
    .select('name address coordinates company').populate('company', 'name').lean();
  return branches.map((branch) => ({
    id: String(branch._id), branchId: String(branch._id), name: branch.name, address: branch.address,
    coordinates: branch.coordinates, company: branch.company?.name,
  })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function addBranchObservation(input) {
  const [product, branch] = await Promise.all([
    Product.findById(input.productId).select('company branch').lean(),
    Branch.findById(input.branchId).select('company').lean(),
  ]);
  if (!product?.company || !branch?.company.equals(product.company)) {
    throw new HttpError(400, 'The product and branch must belong to the same company.');
  }
  if (!product.branch?.equals(branch._id)
    && !await BranchStock.exists({ product: product._id, branch: branch._id })) {
    throw new HttpError(400, 'The product is not linked to this branch.');
  }
  return toObservation(await BranchPriceObservation.create({ ...input, companyId: product.company }));
}

export async function createAlert(input) {
  const ids = [input.previousObservationId.toLowerCase(), input.currentObservationId.toLowerCase()];
  const observations = await BranchPriceObservation.find({ _id: { $in: ids } }).lean();
  const [previous, current] = ids.map((id) => observations.find(({ _id }) => String(_id) === id));
  if (!previous || !current) throw new HttpError(404, 'Branch price observation not found.');
  if (!previous.productId.equals(current.productId) || !previous.branchId.equals(current.branchId)
    || !previous.companyId.equals(current.companyId) || previous.observedAt >= current.observedAt) {
    throw new HttpError(400, 'Observations must be chronological and from the same product and branch.');
  }
  const before = previous.price / previous.quantity;
  const after = current.price / current.quantity;
  if (before <= 0 || after === before) throw new HttpError(400, 'Choose observations with a measurable price change.');
  const change = (after / before - 1) * 100;
  if (!Number.isFinite(change)) throw new HttpError(400, 'The price change is out of range.');
  const key = { 'current.id': String(current._id) };
  const existing = await Alert.findOne(key).lean();
  if (existing) return { alert: toAlert(existing), created: false };
  const [product, merchant, branch] = await Promise.all([
    Product.findOne({ _id: current.productId, company: current.companyId }).select('name unit category').lean(),
    Company.findOne({ _id: current.companyId, ...approvedCompany }).select('name').lean(),
    Branch.findOne({ _id: current.branchId, company: current.companyId }).select('name address coordinates').lean(),
  ]);
  if (!product || !branch || !merchant) throw new HttpError(404, 'Product, company or branch is unavailable.');
  const fields = {
    productId: current.productId, companyId: current.companyId, branchId: current.branchId,
    product: { id: String(product._id), name: product.name, unit: product.unit, categoryId: String(product.category) },
    merchant: { id: String(merchant._id), name: merchant.name },
    branch: { id: String(branch._id), name: branch.name, address: branch.address, coordinates: branch.coordinates },
    previous: toObservation(previous), current: toObservation(current), change, reason: input.reason,
  };
  try {
    return { alert: toAlert(await Alert.create(fields)), created: true };
  } catch (error) {
    if (error.code !== 11000) throw error;
    return { alert: toAlert(await Alert.findOne(key).lean()), created: false };
  }
}

export async function alertFeed(query, { offset, limit }) {
  const filter = query.open ? { status: { $in: ['Open', 'Investigating'] } } : {};
  if (query.status) {
    if (!alertStatuses.includes(query.status)) throw new HttpError(400, 'Invalid alert status.');
    if (query.open && query.status === 'Closed') return { rows: [], total: 0, nextOffset: null };
    filter.status = query.status;
  }
  if (query.focus) {
    if (!objectId.safeParse(query.focus).success) throw new HttpError(400, 'Invalid alert ID.');
    filter._id = query.focus;
  }
  const [rows, total] = await Promise.all([
    Alert.find(filter).sort({ 'current.observedAt': -1, _id: -1 }).skip(offset).limit(limit).lean(),
    Alert.countDocuments(filter),
  ]);
  return { rows: rows.map(toAlert), total, nextOffset: offset + limit < total ? offset + limit : null };
}

export async function alertDetails(id) {
  const alert = await Alert.findById(id).lean();
  if (!alert) throw new HttpError(404, 'Alert not found.');
  const branchFields = 'name address coordinates area';
  const areaFields = { path: 'area', model: Area, select: 'name' };
  const product = await Product.findById(alert.productId).select('name unit category description branch priceHistory')
    .populate({ path: 'branch', select: branchFields, populate: areaFields })
    .populate({ path: 'category', model: Category, select: 'name' }).lean();
  // A product may also be stocked in another branch. Keep the location that
  // supplied the evidence if the primary product branch is different or changed.
  const branch = product?.branch?._id.equals(alert.branchId) ? product.branch
    : await Branch.findOne({ _id: alert.branchId, company: alert.companyId }).select(branchFields).populate(areaFields).lean();
  const row = toAlert(alert);
  if (product) row.product = { ...row.product, name: product.name, unit: product.unit ?? 'item' };
  if (branch) row.branch = { id: String(branch._id), name: branch.name, address: branch.address, coordinates: branch.coordinates };
  return { rows: [{ ...row, description: product?.description, priceHistory: product?.priceHistory,
    category: product?.category?.name, region: branch?.area?.name }], total: 1, nextOffset: null };
}

export async function reviewAlert(id, status) {
  const alert = await Alert.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after', runValidators: true }).lean();
  if (!alert) throw new HttpError(404, 'Alert not found.');
  return toAlert(alert);
}
