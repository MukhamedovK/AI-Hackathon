import { HttpError } from '../http.js';
import { Branch } from '../models/branch.js';
import { BranchStock } from '../models/branch-stock.js';
import { Product } from '../models/product.js';
import { Sale } from '../models/sale.js';
import { listingPrice, recordListingPrice } from './price-monitoring.js';

export const ownListings = (user) => ({ merchant: user._id, company: user.company });

export function validStock(quantity, unit) {
  const milli = quantity * 1000;
  return quantity >= 0 && (unit === 'item' ? Number.isSafeInteger(quantity)
    : Number.isSafeInteger(Math.round(milli)) && Math.abs(milli - Math.round(milli)) < 0.00001);
}

export async function changeBranchStock(user, { productId, branchId, quantity, requestId }) {
  return Product.db.transaction(async (session) => {
    const product = await Product.findOne({ _id: productId, ...ownListings(user) }).session(session);
    if (!product || !await Branch.exists({ _id: branchId, company: user.company }).session(session)) {
      throw new HttpError(404, 'Product or branch not found.');
    }
    const unit = product.unit ?? 'item';
    if (!validStock(quantity, unit)) throw new HttpError(400, 'Quantity does not match the product unit.');
    const quantityMilli = Math.round(quantity * 1000);
    if (requestId) {
      const previous = await Sale.findOne({ merchant: user._id, requestId }).session(session);
      if (previous) {
        if (!previous.product.equals(product._id) || !previous.branch.equals(branchId) || previous.quantityMilli !== quantityMilli) {
          throw new HttpError(409, 'Sale request ID has already been used for different details.');
        }
        return;
      }
    }

    const scope = { product: product._id, branch: branchId };
    const current = await BranchStock.findOne(scope).session(session).lean();
    const available = current?.quantityMilli ?? 0;
    const next = requestId ? available - quantityMilli : quantityMilli;
    if (next < 0) throw new HttpError(409, 'There is not enough stock at this branch.');

    await BranchStock.updateOne(scope, { $set: { quantityMilli: next } }, { session, upsert: true, runValidators: true });
    const siblings = await BranchStock.find({ product: product._id }).select('quantityMilli').session(session).lean();
    const totalMilli = siblings.reduce((sum, stock) => sum + stock.quantityMilli, 0);
    if (!Number.isSafeInteger(totalMilli)) throw new HttpError(400, 'Total stock exceeds the supported quantity.');
    // Every branch adjustment writes the listing so movements at different branches cannot race totals.
    const updated = await Product.findOneAndUpdate({ _id: product._id }, {
      $set: { inventoryManaged: true, stock: totalMilli / 1000 },
      $inc: { __v: 1 },
    }, { session, returnDocument: 'after' });
    await recordListingPrice(updated, session);
    if (requestId) await Sale.create([{
      ...scope, merchant: user._id, requestId, quantityMilli, unit, priceUzs: listingPrice(product),
    }], { session });
  });
}
