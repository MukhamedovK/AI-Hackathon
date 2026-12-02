import { Router } from 'express';
import { z } from 'zod';
import { HttpError, requireMerchant } from '../http.js';
import { MarketEntry } from '../models/market-entry.js';
import { Product } from '../models/product.js';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Use a valid ID.');
export const nonemptyText = (maxLength) => z.string().trim().min(1).max(maxLength);

export function readId(req, resource, param = 'id') {
  const id = objectId.safeParse(req.params[param]);
  if (!id.success) throw new HttpError(400, 'Invalid ' + resource.toLowerCase() + ' ID.');
  return id.data;
}

export function createMerchantRouter(authenticate) {
  const router = Router();
  router.use(authenticate, requireMerchant, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  return router;
}

export async function deleteCatalogReference(Model, filter, productField, name) {
  await Model.db.transaction(async (session) => {
    // Product writes also update the reference in their transaction, so a
    // concurrent link and deletion cannot both commit.
    const removed = await Model.findOneAndDelete(filter, { session });
    if (!removed) throw new HttpError(404, name + ' not found.');
    if (await Product.exists({ [productField]: removed._id }).session(session)) {
      throw new HttpError(409, name + ' is used by a product.');
    }
    if (productField === 'category' && await MarketEntry.exists({ kind: 'product', categoryId: removed._id }).session(session)) {
      throw new HttpError(409, 'Category is used by a monitoring product.');
    }
  });
}
