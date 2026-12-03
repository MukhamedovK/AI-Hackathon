import { PriceObservation } from '../models/price-observation.js';
import { BranchPriceObservation } from '../models/branch-price-observation.js';
import { Product } from '../models/product.js';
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
    await Product.updateOne({ _id: product._id }, {
      $push: { priceHistory: { $each: [point], $slice: -5 } },
    }, { session, timestamps: false });
    product.priceHistory = [...history, point].slice(-5);
  }
  if (product.stock <= 0 || !product.company || demoCompanyIds.some((id) => id.equals(product.company))) return;
  const filter = {
    productId: product._id,
    merchantId: product.company,
    date: observedAt.toISOString().slice(0, 10),
  };
  const before = await PriceObservation.findOne(filter).session(session).lean();
  const branch = (await listingBranches([product], session)).get(String(product._id));
  const locations = branch.available.length ? branch.available : (branch.assigned ? [branch.assigned] : []);
  if (locations.length) {
    const recorded = await BranchPriceObservation.aggregate([
      { $match: { productId: product._id, branchId: { $in: locations.map(({ _id }) => _id) } } },
      { $sort: { observedAt: -1, _id: -1 } },
      { $group: { _id: '$branchId', price: { $first: '$price' } } },
    ]).session(session);
    const lastPrice = new Map(recorded.map(({ _id, price: amount }) => [String(_id), amount]));
    const records = locations.filter(({ _id }) => lastPrice.get(String(_id)) !== price)
      .map(({ _id }) => ({ productId: product._id, companyId: product.company, branchId: _id,
        observedAt, price, quantity: 1, source: listingSource }));
    if (records.length) await BranchPriceObservation.insertMany(records, { session });
  }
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
