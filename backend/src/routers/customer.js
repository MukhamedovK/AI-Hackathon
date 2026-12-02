import { Router } from 'express';
import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { Area } from '../models/area.js';
import { Category } from '../models/category.js';
import { Company } from '../models/company.js';
import { ProductOpen } from '../models/product-open.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { User } from '../models/user.js';
import { approvedCompany } from '../services/companies.js';
import { listingPrice, listingSource } from '../services/price-monitoring.js';
import { readId } from './catalog-shared.js';

const openCooldownMs = 30 * 60 * 1000;
const recommendationLimit = 6;
const favoriteInput = z.strictObject({ saved: z.boolean() });

async function visibleProduct(product, session) {
  const listing = await Product.findById(product).select('company').session(session).lean();
  return listing?.company && await Company.exists({ _id: listing.company, ...approvedCompany }).session(session);
}

async function shopperCatalog() {
  const [categories, companies, areas] = await Promise.all([
    Category.find().select('name').sort({ name: 1, _id: 1 }).lean(),
    Company.find(approvedCompany).select('name company_rating').lean(),
    Area.find().select('code name').sort({ name: 1, _id: 1 }).lean(),
  ]);
  const companyById = new Map(companies.map((company) => [String(company._id), company]));
  const areaById = new Map(areas.map((area) => [String(area._id), area]));
  const listings = await Product.find({ company: { $in: companies.map(({ _id }) => _id) } })
    .select('name category company unit price discount stock area location updatedAt')
    .sort({ name: 1, _id: 1 }).lean();
  const listed = new Map(listings.map((listing) => [String(listing._id), listing]));
  const history = await PriceObservation.find({
    productId: { $in: listings.map(({ _id }) => _id) },
    $or: [{ origin: 'listing' }, { listing: { $exists: true } }],
  }).select('productId merchantId date price quantity listing').sort({ date: -1, _id: 1 }).lean();

  const products = [];
  const merchants = new Map();
  const currentOffers = [];
  function merchantFor(listing, areaId = listing.area) {
    const companyId = String(listing.company);
    const area = areaById.get(String(areaId));
    const region = area?.name ?? listing.location ?? 'Hudud ko‘rsatilmagan';
    const merchantId = JSON.stringify([companyId, area?.code ?? null, region]);
    const company = companyById.get(companyId);
    merchants.set(merchantId, {
      id: merchantId,
      name: company.name,
      type: 'Sotuvchi',
      region,
      areaCode: area?.code ?? null,
      rating: company.company_rating,
    });
    return merchantId;
  }
  for (const listing of listings) {
    const id = String(listing._id);
    products.push({ id, name: listing.name, categoryId: String(listing.category), unit: listing.unit ?? 'item' });
    if (listing.stock <= 0) continue;
    currentOffers.push({
      id,
      productId: id,
      merchantId: merchantFor(listing),
      quantity: 1,
      price: listingPrice(listing),
      date: listing.updatedAt?.toISOString() ?? '',
    });
  }
  const observations = history.flatMap((record) => {
    const productId = String(record.productId);
    const listing = listed.get(productId);
    if (!listing || !listing.company.equals(record.merchantId)) return [];
    const { price, quantity, area } = record.listing ?? record;
    return [{
      id: String(record._id), productId, merchantId: merchantFor(listing, area), price, quantity,
      date: record.date, source: listingSource,
    }];
  });

  return {
    categories: categories.map(({ _id, name }) => ({ id: String(_id), name })),
    areas: areas.map(({ code, name }) => ({ code, name })),
    products,
    merchants: [...merchants.values()],
    observations,
    currentOffers,
  };
}

export function createCustomerRouter(authenticate) {
  const router = Router();
  router.use(authenticate, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/catalog', async (req, res) => {
    res.json(await shopperCatalog());
  });

  router.get('/recommendations', async (req, res) => {
    const companies = await Company.find(approvedCompany).distinct('_id');
    const popular = await Product.find({
      company: { $in: companies },
      stock: { $gt: 0 },
      viewCount: { $gt: 0 },
    }).select('viewCount').sort({ viewCount: -1, _id: 1 }).limit(recommendationLimit).lean();

    res.json({ recommendations: popular.map(({ _id, viewCount }) => ({ productId: String(_id), viewCount })) });
  });

  router.put('/favorites/:id', validate(favoriteInput), async (req, res) => {
    if (!['customer', 'merchant'].includes(req.user.role)) throw new HttpError(403, 'A shopper account is required.');
    const product = readId(req, 'Product');
    const filter = { _id: req.user._id };
    const options = { returnDocument: 'after', projection: { favoriteIds: 1 } };
    const user = req.body.saved
      ? await Product.db.transaction(async (session) => {
        if (!await visibleProduct(product, session)) throw new HttpError(404, 'Product not found.');
        // Coordinate saving a favorite with deletion of the same product.
        await Product.updateOne({ _id: product }, { $inc: { __v: 1 } }, { session, timestamps: false });
        return User.findOneAndUpdate(filter, { $addToSet: { favoriteIds: product } }, { ...options, session });
      })
      : await User.findOneAndUpdate(filter, { $pull: { favoriteIds: product } }, options);

    if (!user) throw new HttpError(401, 'Session is invalid or expired.');
    res.json({ favoriteIds: user.favoriteIds.map(String) });
  });

  router.post('/products/:id/open', async (req, res) => {
    if (req.user.role !== 'customer') throw new HttpError(403, 'A customer account is required.');
    const product = readId(req, 'Product');
    const customer = req.user._id;
    const countedAt = new Date();

    await Product.db.transaction(async (session) => {
      if (!await visibleProduct(product, session)) throw new HttpError(404, 'Product not found.');

      const previous = await ProductOpen.findOne({ product, customer }).select('countedAt').session(session).lean();
      if (previous && countedAt - previous.countedAt < openCooldownMs) return;

      // Write the product first so simultaneous opens and product deletion
      // contend on the same document and MongoDB can retry the transaction.
      await Product.updateOne({ _id: product }, { $inc: { viewCount: 1 } }, { session, timestamps: false });
      await ProductOpen.updateOne({ product, customer }, { $set: { countedAt } }, { session, upsert: true });
    });

    res.status(204).end();
  });

  return router;
}
