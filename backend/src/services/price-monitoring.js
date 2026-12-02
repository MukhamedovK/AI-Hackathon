import { PriceObservation } from '../models/price-observation.js';
import { demoCompanyIds } from './market-provenance.js';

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
  if (before && (before.origin !== 'listing' || before.price === price)) return;

  await PriceObservation.updateOne(filter, {
    $set: { ...filter, price, quantity: 1, source: listingSource, origin: 'listing' },
    $unset: { reviewStatus: 1 },
  }, { session, upsert: true, runValidators: true });
}
