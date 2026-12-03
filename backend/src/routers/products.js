import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { pagination } from '../pagination.js';
import { Branch } from '../models/branch.js';
import { BranchStock } from '../models/branch-stock.js';
import { Category } from '../models/category.js';
import { Comment } from '../models/comment.js';
import { Company } from '../models/company.js';
import { Product } from '../models/product.js';
import { ProductOpen } from '../models/product-open.js';
import { User } from '../models/user.js';
import { Rating } from '../models/rating.js';
import { Sale } from '../models/sale.js';
import { recalculateCompanyRating } from '../services/companies.js';
import { validStock } from '../services/merchant-inventory.js';
import { recordListingPrice } from '../services/price-monitoring.js';
import { createMerchantRouter, nonemptyText, objectId, readId } from './catalog-shared.js';

const productInput = z.strictObject({
  name: nonemptyText(150),
  rating: objectId.optional(),
  stock: z.number().nonnegative(),
  unit: z.enum(['item', 'kg', 'l']).optional(),
  description: nonemptyText(2000),
  price: z.number().positive().max(Number.MAX_SAFE_INTEGER),
  discount: z.number().min(0).max(100).optional(),
  branch: objectId,
  category: objectId,
});
const productUpdate = productInput.omit({ unit: true }).partial().extend({
  discount: productInput.shape.discount.nullable(),
}).refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update.');

const references = [
  { path: 'branch', select: 'name area address', ordered: true },
  { path: 'category', select: 'name', ordered: true },
  { path: 'rating', select: 'value', ordered: true },
];

function ownProduct(req) {
  return { _id: readId(req, 'Product'), merchant: req.user._id };
}

async function verifyReferences({ branch, category, rating }, { _id: merchant, company }, session) {
  if (branch !== undefined && (!company || !await Branch.exists({ _id: branch, company }).session(session))) {
    throw new HttpError(400, 'Branch does not exist for this company.');
  }
  // Write to each linked document to guard against concurrent deletion.
  if (category !== undefined) {
    const categoryLink = await Category.updateOne({ _id: category }, { $inc: { __v: 1 } }, { session });
    if (!categoryLink.matchedCount) throw new HttpError(400, 'Category does not exist.');
  }
  if (rating !== undefined) {
    const ratingLink = await Rating.updateOne({ _id: rating, merchant }, { $inc: { __v: 1 } }, { session });
    if (!ratingLink.matchedCount) throw new HttpError(400, 'Rating does not exist for this merchant.');
  }
}

export function createProductRouter(authenticate) {
  const router = createMerchantRouter(authenticate);

  router.get('/', async (req, res) => {
    const query = Product.find({ merchant: req.user._id }).sort({ createdAt: -1, _id: -1 }).populate(references);
    if (req.query.limit === undefined && req.query.offset === undefined) return res.json({ products: await query });
    const { limit, offset } = pagination(req.query);
    const rows = await query.skip(offset).limit(limit + 1);
    return res.json({ products: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null });
  });

  router.post('/', validate(productInput), async (req, res) => {
    const { _id: merchant, company, companyStatus } = req.user;
    if (companyStatus !== 'active') throw new HttpError(403, 'An active company membership is required.');
    if (!validStock(req.body.stock, req.body.unit ?? 'item') || !Number.isSafeInteger(Math.round(req.body.stock * 1000))) {
      throw new HttpError(400, 'Stock does not match the product unit.');
    }
    const product = await Product.db.transaction(async (session) => {
      await verifyReferences(req.body, req.user, session);
      const [created] = await Product.create([{ ...req.body, merchant, company, inventoryManaged: true }], { session });
      const linked = await Company.updateOne(
        { _id: company, $or: [{ ceo: merchant }, { workers: merchant }] },
        { $addToSet: { products: created._id } }, { session },
      );
      if (!linked.matchedCount) throw new HttpError(403, 'An active company membership is required.');
      await BranchStock.create([{
        product: created._id, branch: created.branch, quantityMilli: Math.round(created.stock * 1000),
      }], { session });
      await recordListingPrice(created, session);
      return created.populate(references);
    });
    res.status(201).json({ product });
  });

  router.get('/:id', async (req, res) => {
    const product = await Product.findOne(ownProduct(req)).populate(references);
    if (!product) throw new HttpError(404, 'Product not found.');
    res.json({ product });
  });

  router.patch('/:id', validate(productUpdate), async (req, res) => {
    const filter = ownProduct(req);
    const { discount, ...fields } = req.body;
    const update = { $set: fields };
    if (discount === null) update.$unset = { discount: 1 };
    else if (discount !== undefined) update.$set.discount = discount;
    if (fields.branch !== undefined) update.$unset = { ...update.$unset, area: 1, location: 1 };

    const recordsPrice = fields.price !== undefined || fields.stock !== undefined || fields.branch !== undefined || discount !== undefined;
    async function save(session) {
      if (session) await verifyReferences(fields, req.user, session);
      if (fields.stock !== undefined || fields.branch !== undefined) {
        const current = await Product.findOne(filter).select('company unit stock inventoryManaged').session(session).lean();
        if (!current) throw new HttpError(404, 'Product not found.');
        if (fields.stock !== undefined && current.inventoryManaged) throw new HttpError(409, 'Update stock through the branch inventory.');
        const quantity = fields.stock ?? current.stock;
        if (!validStock(quantity, current.unit ?? 'item')) throw new HttpError(400, 'Stock does not match the product unit.');
        if (fields.branch !== undefined) {
          if (!current.company?.equals(req.user.company)) throw new HttpError(400, 'Branch does not exist for this company.');
          const quantityMilli = current.inventoryManaged ? 0 : Math.round(quantity * 1000);
          if (!Number.isSafeInteger(quantityMilli)) throw new HttpError(400, 'Stock exceeds the supported quantity.');
          await BranchStock.updateOne({ product: current._id, branch: fields.branch }, {
            $setOnInsert: { quantityMilli },
          }, { upsert: true, session, runValidators: true });
          update.$set.inventoryManaged = true;
        }
      }
      const product = await Product.findOneAndUpdate(filter, update, {
        returnDocument: 'after',
        runValidators: true,
        session,
      }).populate(references);
      if (!product) throw new HttpError(404, 'Product not found.');
      if (recordsPrice) await recordListingPrice(product, session);
      return product;
    }

    const changesReferences = fields.category !== undefined || fields.rating !== undefined;
    const product = changesReferences || recordsPrice ? await Product.db.transaction(save) : await save();
    res.json({ product });
  });

  router.delete('/:id', async (req, res) => {
    await Product.db.transaction(async (session) => {
      const product = await Product.findOneAndDelete(ownProduct(req), { session });
      if (!product) throw new HttpError(404, 'Product not found.');
      if (await Sale.exists({ product: product._id }).session(session)) {
        throw new HttpError(409, 'A product with recorded sales cannot be deleted.');
      }
      await BranchStock.deleteMany({ product: product._id }, { session });
      await Comment.deleteMany({ product: product._id }, { session });
      if (product.company) await recalculateCompanyRating(product.company, session);
      await ProductOpen.deleteMany({ product: product._id }, { session });
      await User.updateMany({ favoriteIds: product._id }, { $pull: { favoriteIds: product._id } }, { session });
      if (product.company) {
        await Company.updateOne({ _id: product.company }, { $pull: { products: product._id } }, { session });
      }
    });
    res.status(204).end();
  });

  return router;
}
