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
import { addBranchObservation, alertInput, branchHistory, branchObservationInput, reviewAlert } from '../services/alerts.js';
import { alertStatuses } from '../models/alert.js';
import { postAlert } from './monitoring.js';
import { marketguardScanInput, scanMarketPrices } from '../services/marketguard.js';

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
const reviewInput = z.strictObject({ status: z.enum(alertStatuses) });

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

export function createAdminDashboardRouter(authenticate, marketguard) {
  const router = Router();
  router.use(authenticate, requireAdmin);

  router.get('/snapshot', async (req, res) => res.json(await dashboardSnapshot(req.query.compact === '1', true)));
  router.get('/feed', async (req, res) => res.json(await dashboardFeed(req.query, pagination(req.query))));
  router.post('/marketguard/analyze', validate(marketguardScanInput), async (req, res) => {
    res.json(await scanMarketPrices(marketguard, req.body, req.get('host')));
  });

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

  router.get('/branch-prices', async (req, res) => res.json(await branchHistory(req.query, pagination(req.query))));
  router.post('/branch-prices', validate(branchObservationInput), async (req, res) => {
    res.status(201).json({ observation: await addBranchObservation(req.body) });
  });
  router.post('/alerts', validate(alertInput), postAlert);
  router.patch('/alerts/:id', validate(reviewInput), async (req, res) => {
    res.json({ alert: await reviewAlert(readId(req, 'Alert'), req.body.status) });
  });

  return router;
}
