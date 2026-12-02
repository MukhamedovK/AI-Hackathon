import { z } from 'zod';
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
import { createMerchantRouter, nonemptyText, objectId } from './catalog-shared.js';

const branchInput = z.strictObject({ name: nonemptyText(100), area: objectId, address: nonemptyText(180) });
const stockInput = z.strictObject({ productId: objectId, branchId: objectId, quantity: z.number().min(0).max(1_000_000) });
const saleInput = stockInput.extend({ requestId: z.uuid(), quantity: stockInput.shape.quantity.min(0.001) });

async function workspace(user) {
  const [products, branches, areas, categories] = await Promise.all([
    Product.find(ownListings(user)).select('name category unit stock inventoryManaged')
      .sort({ name: 1, _id: 1 }).lean(),
    Branch.find({ company: user.company }).sort({ name: 1, _id: 1 }).populate('area', 'name').lean(),
    Area.find().select('name code').sort({ name: 1, _id: 1 }).lean(),
    Category.find().select('name').sort({ name: 1, _id: 1 }).lean(),
  ]);
  const scope = { product: { $in: products.map(({ _id }) => _id) }, branch: { $in: branches.map(({ _id }) => _id) } };
  const [balances, sales] = await Promise.all([
    BranchStock.find(scope).lean(),
    Sale.find({ ...scope, merchant: user._id }).sort({ createdAt: -1, _id: -1 }).lean(),
  ]);
  return {
    areas,
    categories: categories.map(({ _id, name }) => ({ id: String(_id), name })),
    products: products.map(({ _id, name, category, unit, stock, inventoryManaged }) => ({
      id: String(_id), name, categoryId: String(category), unit: unit ?? 'item', stock, inventoryManaged: inventoryManaged ?? false,
    })),
    branches: branches.map(({ _id, name, area, address }) => ({ id: String(_id), name, region: area?.name, address })),
    balances: balances.map(({ product, branch, quantityMilli }) => ({ productId: String(product), branchId: String(branch), quantity: quantityMilli / 1000 })),
    sales: sales.map(({ _id, product, branch, quantityMilli, unit, priceUzs, createdAt }) => ({
      id: String(_id), productId: String(product), branchId: String(branch), quantity: quantityMilli / 1000, unit, priceUzs, createdAt,
    })),
  };
}

export function createMerchantWorkspaceRouter(authenticate) {
  const router = createMerchantRouter(authenticate);
  router.use((req, res, next) => {
    if (req.user.companyStatus !== 'active' || !req.user.company) throw new HttpError(403, 'An active company membership is required.');
    next();
  });

  router.get('/workspace', async (req, res) => res.json(await workspace(req.user)));
  router.post('/branches', validate(branchInput), async (req, res) => {
    const { company, _id: merchant } = req.user;
    try {
      await Branch.db.transaction(async (session) => {
        if (!await Area.exists({ _id: req.body.area }).session(session)) throw new HttpError(400, 'Area does not exist.');
        const member = await Company.updateOne(
          { _id: company, $and: [approvedCompany, { $or: [{ ceo: merchant }, { workers: merchant }] }] },
          { $inc: { __v: 1 } }, { session },
        );
        if (!member.matchedCount) throw new HttpError(403, 'An active company membership is required.');
        await Branch.create([{ ...req.body, company }], { session });
      });
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'Branch name already exists in this company.');
      throw error;
    }
    res.status(201).json(await workspace(req.user));
  });

  router.put('/inventory', validate(stockInput), async (req, res) => {
    await changeBranchStock(req.user, req.body);
    res.json(await workspace(req.user));
  });
  router.post('/sales', validate(saleInput), async (req, res) => {
    await changeBranchStock(req.user, req.body);
    res.status(201).json(await workspace(req.user));
  });
  return router;
}
