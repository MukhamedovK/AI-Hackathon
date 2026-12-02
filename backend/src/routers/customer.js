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
import { listingBranches } from '../services/branch-locations.js';
import { listingPrice, listingSource } from '../services/price-monitoring.js';
import { readId } from './catalog-shared.js';
import { pagination } from '../pagination.js';

const openCooldownMs = 30 * 60 * 1000;
const recommendationLimit = 6;
const favoriteInput = z.strictObject({ saved: z.boolean() });

async function visibleProduct(product, session) {
  const listing = await Product.findById(product).select('company').session(session).lean();
  return listing?.company && await Company.exists({ _id: listing.company, ...approvedCompany }).session(session);
}

async function shopperCatalog(includeHistory = true) {
  const [categories, companies, areas] = await Promise.all([
    Category.find().select('name').sort({ name: 1, _id: 1 }).lean(),
    Company.find(approvedCompany).select('name company_rating').lean(),
    Area.find().select('code name').sort({ name: 1, _id: 1 }).lean(),
  ]);
  const companyById = new Map(companies.map((company) => [String(company._id), company]));
  const areaById = new Map(areas.map((area) => [String(area._id), area]));
  const listings = await Product.find({ company: { $in: companies.map(({ _id }) => _id) } })
    .select('name category company unit price discount stock branch area location updatedAt')
    .sort({ name: 1, _id: 1 }).lean();
  const listed = new Map(listings.map((listing) => [String(listing._id), listing]));
  const branches = await listingBranches(listings);
  const history = includeHistory ? await PriceObservation.find({
    productId: { $in: listings.map(({ _id }) => _id) },
    $or: [{ origin: 'listing' }, { listing: { $exists: true } }],
  }).select('productId merchantId date price quantity listing').sort({ date: -1, _id: 1 }).lean() : [];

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
      companyId,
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
    const { assigned, available } = branches.get(id);
    for (const branch of available.length ? available : [assigned]) {
      currentOffers.push({
        id: branch ? id + '-' + branch._id : id,
        productId: id,
        merchantId: merchantFor(listing, branch?.area ?? listing.area),
        branch: branch && { id: String(branch._id), name: branch.name, address: branch.address, coordinates: branch.coordinates },
        quantity: 1,
        price: listingPrice(listing),
        date: listing.updatedAt?.toISOString() ?? '',
      });
    }
  }
  const observations = history.flatMap((record) => {
    const productId = String(record.productId);
    const listing = listed.get(productId);
    if (!listing || !listing.company.equals(record.merchantId)) return [];
    const { price, quantity, area } = record.listing ?? record;
    const historicalArea = area ?? branches.get(productId).assigned?.area;
    return [{
      id: String(record._id), productId, merchantId: merchantFor(listing, historicalArea), price, quantity,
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
    if (req.query.limit === undefined && req.query.offset === undefined) return res.json(await shopperCatalog());
    const { limit, offset } = pagination(req.query);
    const catalog = await shopperCatalog(false);
    const { productId, area, category, q, sort, lat, lng, saved } = req.query;
    const normalized = (value) => String(value ?? '').normalize('NFKC').replace(/[‘’ʻʼ`]/gu, "'").toLowerCase().trim().replace(/\s+/g, ' ');
    const groups = new Map();
    const byListing = new Map();
    const merchants = new Map(catalog.merchants.map((merchant) => [merchant.id, merchant]));
    const categories = new Map(catalog.categories.map(({ id, name }) => [id, name]));
    const favorites = new Set((req.user.favoriteIds ?? []).map(String));
    for (const item of catalog.products) {
      const key = JSON.stringify([normalized(item.name), item.categoryId, item.unit]);
      if (!groups.has(key)) groups.set(key, { products: [], offers: [], price: Infinity, distance: Infinity });
      const group = groups.get(key);
      group.products.push(item);
      byListing.set(item.id, group);
    }
    const latitude = Number(lat);
    const longitude = Number(lng);
    const rad = (value) => value * Math.PI / 180;
    for (const offer of catalog.currentOffers) {
      const merchant = merchants.get(offer.merchantId);
      if (area && area !== merchant.areaCode && normalized(area) !== normalized(merchant.region)) continue;
      const group = byListing.get(offer.productId);
      group.offers.push(offer);
      if (offer.price / offer.quantity < group.price) {
        group.price = offer.price / offer.quantity;
        group.cheapest = offer;
      }
      const point = offer.branch?.coordinates;
      if (sort === 'nearest' && point && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        const arc = Math.sin(rad(point.latitude - latitude) / 2) ** 2
          + Math.cos(rad(latitude)) * Math.cos(rad(point.latitude)) * Math.sin(rad(point.longitude - longitude) / 2) ** 2;
        if (arc < group.distance) {
          group.distance = arc;
          group.nearest = offer;
        }
      }
    }
    const matching = [...groups.values()].filter((group) => {
      const item = group.products[0];
      return productId ? group.products.some(({ id }) => id === productId)
        : (!area || group.offers.length) && (!category || item.categoryId === category)
          && (!saved || group.products.some(({ id }) => favorites.has(id)))
          && normalized(item.name + ' ' + (categories.get(item.categoryId) ?? '')).includes(normalized(q));
    });
    if (sort === 'cheapest') matching.sort((a, b) => a.price - b.price);
    if (sort === 'nearest') matching.sort((a, b) => a.distance - b.distance);
    const selected = productId ? matching : matching.slice(offset, offset + limit);
    function distinctOffers(group) {
      const seen = new Set();
      return [...group.offers].sort((a, b) => a.price / a.quantity - b.price / b.quantity).filter((offer) => {
        const key = offer.branch?.id ?? offer.merchantId;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const productOffers = productId ? selected.flatMap(distinctOffers) : [];
    const offers = productId ? productOffers.slice(offset, offset + limit) : selected.flatMap(({ cheapest, nearest }) =>
      [cheapest, nearest === cheapest ? null : nearest].filter(Boolean));
    const merchantIds = new Set(offers.map(({ merchantId }) => merchantId));
    const total = productId ? productOffers.length : matching.length;
    res.json({ ...catalog, products: selected.flatMap((group) => {
      const offerCount = distinctOffers(group).length;
      return group.products.map((product) => ({ ...product, offerCount }));
    }), currentOffers: offers,
      merchants: catalog.merchants.filter(({ id }) => merchantIds.has(id)), total,
      nextOffset: offset + limit < total ? offset + limit : null });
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
