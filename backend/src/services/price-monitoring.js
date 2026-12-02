import { PriceObservation } from '../models/price-observation.js';
import { demoCompanyIds } from './market-provenance.js';
import { listingBranches } from './branch-locations.js';

export const listingSource = 'Merchant listing';
export const listingPrice = (product) => Math.round(product.price * (100 - (product.discount ?? 0))) / 100;
export const observationKey = ({ productId, merchantId, date }) => String(productId) + ':' + String(merchantId) + ':' + date;

export async function recordListingPrice(product, session) {
  if (product.stock <= 0 || !product.company || demoCompanyIds.some((id) => id.equals(product.company))) return;
  const filter = {
    productId: product._id,
    merchantId: product.company,
    date: new Date().toISOString().slice(0, 10),
  };
  const before = await PriceObservation.findOne(filter).session(session).lean();
  const price = listingPrice(product);
  const branch = (await listingBranches([product], session)).get(String(product._id));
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
