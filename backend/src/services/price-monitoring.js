import { PriceObservation } from '../models/price-observation.js';
import { BranchPriceObservation } from '../models/branch-price-observation.js';
import { Product } from '../models/product.js';
import { ProductPriceEvent } from '../models/product-price-event.js';
import { Types } from 'mongoose';
import { HttpError } from '../http.js';
import { objectId } from '../routers/catalog-shared.js';
import { pricePeriod } from './price-period.js';
import { demoCompanyIds } from './market-provenance.js';
import { listingBranches } from './branch-locations.js';

export const listingSource = 'Merchant listing';
export const listingPrice = (product) => Math.round(product.price * (100 - (product.discount ?? 0))) / 100;
export const observationKey = ({ productId, merchantId, date }) => String(productId) + ':' + String(merchantId) + ':' + date;

export async function recordListingPrice(product, session) {
  const price = listingPrice(product);
  const observedAt = new Date();
  const history = product.priceHistory ?? [];
  if (history.at(-1)?.price !== price) {
    const point = { price, observedAt };
    await ProductPriceEvent.create([{ productId: product._id, ...point }], { session });
    await Product.updateOne({ _id: product._id }, {
      $push: { priceHistory: { $each: [point], $slice: -5 } },
    }, { session, timestamps: false });
    product.priceHistory = [...history, point].slice(-5);
  }
  if (!product.company || demoCompanyIds.some((id) => id.equals(product.company))) return;
  const branch = (await listingBranches([product], session)).get(String(product._id));
  const locations = [...new Map([...branch.available, ...(branch.assigned ? [branch.assigned] : [])]
    .map((location) => [String(location._id), location])).values()];
  if (locations.length) {
    const recorded = await BranchPriceObservation.aggregate([
      { $match: { productId: product._id, branchId: { $in: locations.map(({ _id }) => _id) } } },
      { $sort: { observedAt: -1, _id: -1 } },
      { $group: { _id: '$branchId', price: { $first: { $divide: ['$price', '$quantity'] } } } },
    ]).session(session);
    const lastPrice = new Map(recorded.map(({ _id, price: amount }) => [String(_id), amount]));
    const records = locations.filter(({ _id }) => lastPrice.get(String(_id)) !== price)
      .map(({ _id }) => ({ productId: product._id, companyId: product.company, branchId: _id,
        observedAt, price, quantity: 1, source: listingSource }));
    if (records.length) await BranchPriceObservation.insertMany(records, { session });
  }
  if (product.stock <= 0) return;
  const filter = {
    productId: product._id,
    merchantId: product.company,
    date: observedAt.toISOString().slice(0, 10),
  };
  const before = await PriceObservation.findOne(filter).session(session).lean();
  const area = branch.available[0]?.area ?? branch.assigned?.area ?? product.area ?? null;
  if (before?.listing?.price === price && String(before.listing.area ?? null) === String(area)) return;

  // Store the public listing snapshot even when a regulator import supplies the monitoring price.
  const listing = { price, quantity: 1, area };
  if (before?.origin === 'import') {
    await PriceObservation.updateOne(filter, { $set: { listing } }, { session, runValidators: true });
    return;
  }

  const update = { $set: { ...filter, price, quantity: listing.quantity, source: listingSource, origin: 'listing', listing } };
  if (before && before.price !== price) update.$unset = { reviewStatus: 1 };
  await PriceObservation.updateOne(filter, update, { session, upsert: true, runValidators: true });
}

export async function productPriceHistory(query, { limit, offset }) {
  if (!objectId.safeParse(query.productId).success) throw new HttpError(400, 'Invalid productId.');
  const productId = new Types.ObjectId(query.productId);
  if (!await Product.exists({ _id: productId })) throw new HttpError(404, 'Product not found.');
  const { observedAt } = pricePeriod(query.days);
  const firstEvent = await ProductPriceEvent.findOne({ productId }).sort('observedAt').select('observedAt').lean();
  const rows = await Product.aggregate([
    { $match: { _id: productId } },
    { $unwind: '$priceHistory' },
    { $project: { _id: 0, observedAt: '$priceHistory.observedAt', price: '$priceHistory.price' } },
    { $match: { observedAt } },
    { $unionWith: { coll: ProductPriceEvent.collection.name, pipeline: [
      { $match: { productId, observedAt } },
      { $project: { _id: 0, observedAt: 1, price: 1 } },
    ] } },
    { $unionWith: { coll: BranchPriceObservation.collection.name, pipeline: [
      { $match: { productId, observedAt: { ...observedAt, ...(firstEvent && { $lt: firstEvent.observedAt }) },
        source: listingSource } },
      { $project: { _id: 0, observedAt: 1, price: { $divide: ['$price', '$quantity'] } } },
    ] } },
    // Older listings may have the same saved update in several branches and in the product summary.
    { $group: { _id: { observedAt: '$observedAt', price: '$price' } } },
    { $setWindowFields: { sortBy: { '_id.observedAt': 1, '_id.price': 1 },
      output: { previousPrice: { $shift: { output: '$_id.price', by: -1 } } } } },
    { $match: { $expr: { $ne: ['$_id.price', '$previousPrice'] } } },
    { $sort: { '_id.observedAt': -1, '_id.price': -1 } },
    { $skip: offset },
    { $limit: limit + 1 },
    { $replaceWith: '$_id' },
  ]).option({ maxTimeMS: 5000 });
  return { rows: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
}
