import { z } from 'zod';
import { pagination } from '../pagination.js';
import { HttpError, validate } from '../http.js';
import { Area } from '../models/area.js';
import { Branch } from '../models/branch.js';
import { BranchStock } from '../models/branch-stock.js';
import { Category } from '../models/category.js';
import { Company } from '../models/company.js';
import { Product } from '../models/product.js';
import { Sale } from '../models/sale.js';
import { approvedCompany } from '../services/companies.js';
import { changeBranchStock, ownListings } from '../services/merchant-inventory.js';
import { createMerchantRouter, nonemptyText, objectId, readId } from './catalog-shared.js';

const branchInput = z.strictObject({
  name: nonemptyText(100), area: objectId, address: nonemptyText(180),
  coordinates: z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
});
const stockInput = z.strictObject({ productId: objectId, branchId: objectId, quantity: z.number().min(0).max(1_000_000) });
const saleInput = stockInput.extend({ requestId: z.uuid(), quantity: stockInput.shape.quantity.min(0.001) });

const saleView = ({ _id, product, branch, quantityMilli, unit, priceUzs, createdAt }) => ({
  id: String(_id), productId: String(product), branchId: String(branch), quantity: quantityMilli / 1000, unit, priceUzs, createdAt,
});

async function workspace(user, compact) {
  const [products, branches, areas, categories] = await Promise.all([
    Product.find(ownListings(user)).select('name category unit stock inventoryManaged branch')
      .sort({ name: 1, _id: 1 }).lean(),
    Branch.find({ company: user.company }).sort({ name: 1, _id: 1 }).populate('area', 'name').lean(),
    Area.find().select('name code').sort({ name: 1, _id: 1 }).lean(),
    Category.find().select('name').sort({ name: 1, _id: 1 }).lean(),
  ]);
  const scope = { product: { $in: products.map(({ _id }) => _id) }, branch: { $in: branches.map(({ _id }) => _id) } };
  const [balances, sales] = await Promise.all([
    BranchStock.find(scope).lean(),
    compact ? [] : Sale.find({ ...scope, merchant: user._id }).sort({ createdAt: -1, _id: -1 }).lean(),
  ]);
  return {
    areas,
    categories: categories.map(({ _id, name }) => ({ id: String(_id), name })),
    products: products.map(({ _id, name, category, unit, stock, inventoryManaged, branch }) => ({
      id: String(_id), name, categoryId: String(category), unit: unit ?? 'item', stock, inventoryManaged: inventoryManaged ?? false,
      branchId: branch ? String(branch) : null,
    })),
    branches: branches.map(({ _id, name, area, address, coordinates }) => ({
      id: String(_id), name, areaId: area?._id, region: area?.name, address, coordinates,
    })),
    balances: balances.map(({ product, branch, quantityMilli }) => ({ productId: String(product), branchId: String(branch), quantity: quantityMilli / 1000 })),
    sales: sales.map(saleView),
  };
}

export function createMerchantWorkspaceRouter(authenticate) {
  const router = createMerchantRouter(authenticate);
  router.use((req, res, next) => {
    if (req.user.companyStatus !== 'active' || !req.user.company) throw new HttpError(403, 'An active company membership is required.');
    next();
  });

  router.get('/workspace', async (req, res) => res.json(await workspace(req.user, req.query.compact === '1')));
  router.get('/sales', async (req, res) => {
    const { limit, offset } = pagination(req.query);
    const products = await Product.find(ownListings(req.user)).distinct('_id');
    const filter = { merchant: req.user._id, product: { $in: products } };
    const [rows, total] = await Promise.all([
      Sale.find(filter).sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean(), Sale.countDocuments(filter),
    ]);
    res.json({ rows: rows.map(saleView), total, nextOffset: offset + limit < total ? offset + limit : null });
  });
  const saveBranch = (editing) => async (req, res) => {
    const { company, _id: merchant } = req.user;
    const branchId = editing ? readId(req, 'Branch') : null;
    try {
      await Branch.db.transaction(async (session) => {
        if (!await Area.exists({ _id: req.body.area }).session(session)) throw new HttpError(400, 'Area does not exist.');
        const member = await Company.updateOne(
          { _id: company, $and: [approvedCompany, { $or: [{ ceo: merchant }, { workers: merchant }] }] },
          { $inc: { __v: 1 } }, { session },
        );
        if (!member.matchedCount) throw new HttpError(403, 'An active company membership is required.');
        if (!branchId) await Branch.create([{ ...req.body, company }], { session });
        else {
          const updated = await Branch.updateOne({ _id: branchId, company }, { $set: req.body }, { session, runValidators: true });
          if (!updated.matchedCount) throw new HttpError(404, 'Branch not found.');
        }
      });
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'Branch name already exists in this company.');
      throw error;
    }
    res.status(editing ? 200 : 201).json(await workspace(req.user, req.query.compact === '1'));
  };
  router.post('/branches', validate(branchInput), saveBranch(false));
  router.patch('/branches/:id', validate(branchInput), saveBranch(true));

  router.put('/inventory', validate(stockInput), async (req, res) => {
    await changeBranchStock(req.user, req.body);
    res.json(await workspace(req.user, req.query.compact === '1'));
  });
  router.post('/sales', validate(saleInput), async (req, res) => {
    await changeBranchStock(req.user, req.body);
    res.status(201).json(await workspace(req.user, req.query.compact === '1'));
  });
  return router;
}
