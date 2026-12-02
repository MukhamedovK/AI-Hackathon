import { Router } from 'express';
import { z } from 'zod';
import { HttpError, requireAdmin, validate } from '../http.js';
import { Category } from '../models/category.js';
import { MarketEntry } from '../models/market-entry.js';
import { PriceImport } from '../models/price-import.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { dashboardFeed, dashboardSnapshot, monitoringDirectory } from '../services/admin-dashboard.js';
import { pagination } from '../pagination.js';
import { previewCsv, validDate } from '../services/admin-csv.js';
import { observationKey } from '../services/price-monitoring.js';
import { objectId, readId } from './catalog-shared.js';

const name = z.string().trim().min(2).max(150);
const merchantInput = z.strictObject({
  name, active: z.boolean(), type: z.enum(['Company', 'Retail chain', 'Market', 'Local shop']),
  region: z.string().trim().min(1).max(300), rating: z.number().min(0).max(5).nullable(),
});
const productInput = z.strictObject({
  name, active: z.boolean(), categoryId: objectId, unit: z.enum(['kg', 'l', 'item']),
});
const categoryInput = z.strictObject({ name: name.max(100) });
const label = z.string().trim().min(1).max(150);
const previewInput = z.strictObject({ sourceText: z.string().min(1).max(300_000), source: label });
const priceRow = z.object({
  productId: objectId, merchantId: objectId,
  date: z.string().refine(validDate, 'Use a valid YYYY-MM-DD date.'),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  quantity: z.number().min(0.001),
  errors: z.array(z.string()).max(0).optional(),
});
const publishInput = z.strictObject({ source: label, rows: z.array(priceRow).min(1).max(500) });
const reviewInput = z.strictObject({ status: z.enum(['Open', 'Investigating', 'Closed']) });

async function saveDirectoryEntry(kind, fields, id) {
  await MarketEntry.db.transaction(async (session) => {
    const directory = await monitoringDirectory(session);
    const records = kind === 'merchant' ? directory.merchants : directory.products;
    const current = id && records.find((entry) => entry.id === id.toLowerCase());
    if (id && !current) throw new HttpError(404, 'Monitoring entry not found.');
    if (kind === 'product') {
      if (!directory.categories.some((entry) => entry.id === fields.categoryId.toLowerCase())) {
        throw new HttpError(400, 'Category does not exist.');
      }
      const category = await Category.updateOne({ _id: fields.categoryId }, { $inc: { __v: 1 } }, { session });
      if (!category.matchedCount) throw new HttpError(400, 'Category does not exist.');
      if (current && current.unit !== fields.unit && (current.linked
        || await PriceObservation.exists({ productId: id }).session(session))) {
        throw new HttpError(409, 'The unit cannot change after listing or recording prices.');
      }
    }

    if (current) {
      await MarketEntry.updateOne({ _id: id }, { $set: { ...fields, kind, linked: current.linked } }, {
        session, upsert: true, runValidators: true,
      });
    } else {
      await MarketEntry.create([{ ...fields, kind }], { session });
    }
  });
}

async function publishPrices({ rows, source }, adminId) {
  await PriceObservation.db.transaction(async (session) => {
    const directory = await monitoringDirectory(session);
    const allowedProducts = new Set(directory.products.filter(({ active }) => active).map(({ id }) => id));
    const allowedMerchants = new Set(directory.merchants.filter(({ active }) => active).map(({ id }) => id));
    const filters = [];
    const keys = new Set();
    for (const row of rows) {
      if (!allowedProducts.has(row.productId) || !allowedMerchants.has(row.merchantId)) {
        throw new HttpError(400, 'An imported row references an unavailable product or merchant.');
      }
      const filter = { productId: row.productId, merchantId: row.merchantId, date: row.date };
      const key = observationKey(filter);
      if (keys.has(key)) throw new HttpError(400, 'Duplicate merchant, product and date in the import.');
      keys.add(key);
      filters.push(filter);
    }
    // Lock referenced products so publication cannot race a unit edit or listing deletion.
    const productIds = [...new Set(rows.map(({ productId }) => productId))];
    await MarketEntry.updateMany({ _id: { $in: productIds }, kind: 'product' }, { $inc: { __v: 1 } }, { session, timestamps: false });
    await Product.updateMany({ _id: { $in: productIds } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    const existing = await PriceObservation.find({ $or: filters }).session(session).lean();
    const before = new Map(existing.map((item) => [observationKey(item), item]));
    let added = 0;
    let updated = 0;
    const operations = [];
    for (const [index, row] of rows.entries()) {
      const filter = filters[index];
      const previous = before.get(observationKey(filter));
      const { price, quantity } = row;
      if (previous?.price === price && previous.quantity === quantity) continue;
      if (previous) updated++;
      else added++;
      const fields = { ...filter, price, quantity, source, origin: 'import' };
      if (previous?.origin === 'listing' && !previous.listing) {
        fields.listing = { price: previous.price, quantity: previous.quantity };
      }
      operations.push({
        updateOne: {
          filter,
          update: { $set: fields, $unset: { reviewStatus: 1 } },
          upsert: true,
        },
      });
    }
    if (!operations.length) return;
    await PriceObservation.bulkWrite(operations, { session });
    await PriceImport.create([{ source, added, updated, publishedBy: adminId }], { session });
  });
}

export function createAdminDashboardRouter(authenticate) {
  const router = Router();
  router.use(authenticate, requireAdmin);

  router.get('/snapshot', async (req, res) => res.json(await dashboardSnapshot(req.query.compact === '1', true)));
  router.get('/feed', async (req, res) => res.json(await dashboardFeed(req.query, pagination(req.query))));

  for (const [path, kind, schema] of [
    ['/merchants', 'merchant', merchantInput], ['/products', 'product', productInput],
  ]) {
    router.post(path, validate(schema), async (req, res) => {
      await saveDirectoryEntry(kind, req.body);
      res.status(201).json(await dashboardSnapshot(req.query.compact === '1'));
    });
    router.patch(path + '/:id', validate(schema), async (req, res) => {
      await saveDirectoryEntry(kind, req.body, readId(req, 'Entry'));
      res.json(await dashboardSnapshot(req.query.compact === '1'));
    });
  }

  function writeCategory(update) {
    return async (req, res) => {
      try {
        if (update) {
          const category = await Category.findByIdAndUpdate(
            readId(req, 'Category'), { $set: req.body }, { runValidators: true },
          );
          if (!category) throw new HttpError(404, 'Category not found.');
        } else {
          await Category.create(req.body);
        }
      } catch (error) {
        if (error.code === 11000) throw new HttpError(409, 'Category name already exists.');
        throw error;
      }
      res.status(update ? 200 : 201).json(await dashboardSnapshot(req.query.compact === '1'));
    };
  }
  router.post('/categories', validate(categoryInput), writeCategory(false));
  router.patch('/categories/:id', validate(categoryInput), writeCategory(true));

  router.post('/imports/preview', validate(previewInput), async (req, res) => {
    res.json({ rows: previewCsv(await monitoringDirectory(), req.body.sourceText) });
  });
  router.post('/imports/publish', validate(publishInput), async (req, res) => {
    await publishPrices(req.body, req.user._id);
    res.json(await dashboardSnapshot(req.query.compact === '1'));
  });

  router.patch('/alerts/:id', validate(reviewInput), async (req, res) => {
    const id = readId(req, 'Observation');
    const current = await PriceObservation.findById(id).lean();
    if (!current) throw new HttpError(404, 'Observation not found.');
    const directory = await monitoringDirectory();
    const product = directory.products.find((item) => item.id === String(current.productId));
    const merchant = directory.merchants.find((item) => item.id === String(current.merchantId));
    const previous = await PriceObservation.findOne({
      productId: current.productId, merchantId: current.merchantId, date: { $lt: current.date },
    }).sort({ date: -1 }).lean();
    if (!(product?.active && merchant?.active && previous?.price > 0)
      || current.price / current.quantity / (previous.price / previous.quantity) < 1.12) {
      throw new HttpError(404, 'Price alert not found.');
    }
    const review = await PriceObservation.updateOne(
      { _id: id, price: current.price, quantity: current.quantity },
      { $set: { reviewStatus: req.body.status } }, { runValidators: true },
    );
    if (!review.matchedCount) throw new HttpError(409, 'The price changed. Reopen the alert and review it again.');
    res.json(await dashboardSnapshot(req.query.compact === '1'));
  });

  return router;
}
