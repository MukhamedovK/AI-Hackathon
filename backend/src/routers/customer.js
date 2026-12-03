import { Router } from 'express';
import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { Area } from '../models/area.js';
import { Branch } from '../models/branch.js';
import { Category } from '../models/category.js';
import { Comment } from '../models/comment.js';
import { Company } from '../models/company.js';
import { ProductOpen } from '../models/product-open.js';
import { PriceObservation } from '../models/price-observation.js';
import { Product } from '../models/product.js';
import { User } from '../models/user.js';
import { approvedCompany, recalculateCompanyRating } from '../services/companies.js';
import { listingBranches } from '../services/branch-locations.js';
import { listingPrice, listingSource } from '../services/price-monitoring.js';
import { nonemptyText, readId } from './catalog-shared.js';
import { pagination } from '../pagination.js';

const openCooldownMs = 30 * 60 * 1000;
const recommendationLimit = 2;
const favoriteInput = z.strictObject({ saved: z.boolean() });
const branchReviewInput = z.strictObject({
  text: nonemptyText(2000),
  rating: z.number().min(1).max(5),
});
const normalized = (value) => String(value ?? '').normalize('NFKC').replace(/[‘’ʻʼ`]/gu, "'").toLowerCase().trim().replace(/\s+/g, ' ');
const productKey = ({ name, categoryId, unit }) => JSON.stringify([normalized(name), categoryId, unit]);
const radians = (value) => value * Math.PI / 180;
const unitPrice = ({ price, quantity }) => price / quantity;

function proximity({ lat, lng }) {
  if (typeof lat !== 'string' || !lat.trim() || typeof lng !== 'string' || !lng.trim()) return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return ({ coordinates: point } = {}) => {
    if (!(Math.abs(point?.latitude) <= 90 && Math.abs(point?.longitude) <= 180)
      || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return Infinity;
    const arc = Math.sin(radians(point.latitude - latitude) / 2) ** 2
      + Math.cos(radians(latitude)) * Math.cos(radians(point.latitude)) * Math.sin(radians(point.longitude - longitude) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(Math.min(1, arc)));
  };
}

function distinctOffers(offers) {
  const seen = new Set();
  return [...offers].sort((a, b) => a.price / a.quantity - b.price / b.quantity).filter((offer) => {
    const key = offer.branch?.id ?? offer.merchantId;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function visibleProduct(product, session) {
  const listing = await Product.findById(product).select('company').session(session).lean();
  return listing?.company && await Company.exists({ _id: listing.company, ...approvedCompany }).session(session);
}

async function shopperCatalog(includeHistory = true, includeViews = false, productId) {
  const [categories, companies, areas, anchor] = await Promise.all([
    Category.find().select('name').sort({ name: 1, _id: 1 }).lean(),
    Company.find(approvedCompany).select('name company_rating').lean(),
    Area.find().select('code name').sort({ name: 1, _id: 1 }).lean(),
    typeof productId === 'string' && /^[a-f\d]{24}$/i.test(productId)
      ? Product.findById(productId).select('name category unit company').lean() : null,
  ]);
  const companyById = new Map(companies.map((company) => [String(company._id), company]));
  const areaById = new Map(areas.map((area) => [String(area._id), area]));
  const scope = { company: { $in: companies.map(({ _id }) => _id) } };
  if (productId) {
    if (!anchor || !companyById.has(String(anchor.company))) scope._id = { $in: [] };
    else scope.category = anchor.category;
  }
  const candidates = await Product.find(scope)
    .select('name category company unit price discount stock branch area location updatedAt' + (includeViews ? ' viewCount' : ''))
    .sort({ name: 1, _id: 1 }).lean();
  const listings = productId && anchor ? candidates.filter((listing) =>
    normalized(listing.name) === normalized(anchor.name) && (listing.unit ?? 'item') === (anchor.unit ?? 'item')) : candidates;
  const listed = new Map(listings.map((listing) => [String(listing._id), listing]));
  const branches = await listingBranches(listings);
  const reviewStats = new Map();
  if (listings.length) {
    const stats = await Comment.aggregate([
      {
        $match: {
          product: { $in: listings.map(({ _id }) => _id) },
          branch: { $exists: true, $ne: null },
          rating: { $gte: 1, $lte: 5 },
        },
      },
      {
        $group: {
          _id: { product: '$product', branch: '$branch' },
          average: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]);
    for (const row of stats) {
      reviewStats.set(`${row._id.product}:${row._id.branch}`, {
        rating: Math.round(row.average * 100) / 100,
        reviewCount: row.count,
      });
    }
  }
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
    products.push({ id, name: listing.name, categoryId: String(listing.category), unit: listing.unit ?? 'item',
      ...(includeViews && { viewCount: listing.viewCount ?? 0 }) });
    if (listing.stock <= 0) continue;
    const { assigned, available } = branches.get(id);
    for (const branch of available.length ? available : [assigned]) {
      const branchStats = branch ? reviewStats.get(`${id}:${branch._id}`) : null;
      currentOffers.push({
        id: branch ? id + '-' + branch._id : id,
        productId: id,
        merchantId: merchantFor(listing, branch?.area ?? listing.area),
        branch: branch && { id: String(branch._id), name: branch.name, address: branch.address, coordinates: branch.coordinates },
        quantity: 1,
        price: listingPrice(listing),
        date: listing.updatedAt?.toISOString() ?? '',
        ...(branchStats && { rating: branchStats.rating, reviewCount: branchStats.reviewCount }),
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
  let catalogInFlight;
  function currentCatalog() {
    // Simultaneous list and recommendation requests can share one public catalog read.
    catalogInFlight ??= shopperCatalog(false, true).finally(() => { catalogInFlight = undefined; });
    return catalogInFlight;
  }
  router.use(authenticate, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/catalog', async (req, res) => {
    if (req.query.limit === undefined && req.query.offset === undefined) return res.json(await shopperCatalog());
    const { limit, offset } = pagination(req.query);
    const { productId, area, category, q, sort, saved } = req.query;
    const distanceTo = ['nearest', 'recommended'].includes(sort) && proximity(req.query);
    const catalog = productId ? await shopperCatalog(false, false, productId) : await currentCatalog();
    const groups = new Map();
    const byListing = new Map();
    const merchants = new Map(catalog.merchants.map((merchant) => [merchant.id, merchant]));
    const categories = new Map(catalog.categories.map(({ id, name }) => [id, name]));
    const favorites = new Set((req.user.favoriteIds ?? []).map(String));
    for (const item of catalog.products) {
      const key = productKey(item);
      if (!groups.has(key)) groups.set(key, { products: [], offers: [], price: Infinity, distance: Infinity });
      const group = groups.get(key);
      group.products.push(item);
      byListing.set(item.id, group);
    }
    const views = new Map(catalog.products.map(({ id, viewCount }) => [id, viewCount ?? 0]));
    for (const offer of catalog.currentOffers) {
      const merchant = merchants.get(offer.merchantId);
      if (area && area !== merchant.areaCode && normalized(area) !== normalized(merchant.region)) continue;
      const group = byListing.get(offer.productId);
      group.offers.push(offer);
      if (offer.price / offer.quantity < group.price) {
        group.price = offer.price / offer.quantity;
        group.cheapest = offer;
      }
      if (distanceTo && offer.branch) {
        const distance = distanceTo(offer.branch);
        if (!Number.isFinite(distance)) continue;
        group.views = Math.max(group.views ?? 0, views.get(offer.productId));
        if (distance < group.distance || (distance === group.distance && unitPrice(offer) < unitPrice(group.nearest))) {
          group.distance = distance;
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
    if (distanceTo) matching.sort((a, b) => a.distance - b.distance
      || (sort === 'recommended' ? (b.views ?? 0) - (a.views ?? 0) : 0));
    const selected = productId ? matching : matching.slice(offset, offset + limit);
    const productOffers = productId ? selected.flatMap(({ offers }) => distinctOffers(offers)) : [];
    const offers = productId ? productOffers.slice(offset, offset + limit) : selected.flatMap(({ cheapest, nearest }) =>
      [cheapest, nearest === cheapest ? null : nearest].filter(Boolean));
    const merchantIds = new Set(offers.map(({ merchantId }) => merchantId));
    const total = productId ? productOffers.length : matching.length;
    const mapOffers = productId && offset === 0 ? productOffers.flatMap(({ id, branch, merchantId, price, quantity }) => {
      if (!Number.isFinite(branch?.coordinates?.latitude) || !Number.isFinite(branch?.coordinates?.longitude)) return [];
      return [{ id, branch: branch.name, address: branch.address, coordinates: branch.coordinates,
        merchant: merchants.get(merchantId).name, unitPrice: price / quantity }];
    }) : undefined;
    res.json({ ...catalog, products: selected.flatMap((group) => {
      const offerCount = distinctOffers(group.offers).length;
      return group.products.map(({ id, name, categoryId, unit }) => ({ id, name, categoryId, unit, offerCount }));
    }), currentOffers: offers, mapOffers,
      merchants: catalog.merchants.filter(({ id }) => merchantIds.has(id)), total,
      nextOffset: offset + limit < total ? offset + limit : null });
  });

  router.get('/recommendations', async (req, res) => {
    const catalog = await currentCatalog();
    const distanceTo = proximity(req.query);
    if ((req.query.lat !== undefined || req.query.lng !== undefined) && !distanceTo) {
      throw new HttpError(400, 'Supply valid latitude and longitude.');
    }
    if (distanceTo) {
      const byListing = new Map(catalog.products.map((product) => [product.id, product]));
      const groups = new Map();
      for (const offer of catalog.currentOffers) {
        if (!offer.branch) continue;
        const distanceKm = distanceTo(offer.branch);
        if (!Number.isFinite(distanceKm)) continue;
        const product = byListing.get(offer.productId);
        const key = productKey(product);
        const group = groups.get(key) ?? { id: product.id, viewCount: 0, distance: Infinity, offers: [] };
        group.viewCount = Math.max(group.viewCount, product.viewCount);
        group.distance = Math.min(group.distance, distanceKm);
        group.offers.push({ ...offer, distanceKm });
        groups.set(key, group);
      }
      const ranked = [...groups.entries()].sort(([, a], [, b]) => a.distance - b.distance
        || b.viewCount - a.viewCount || a.id.localeCompare(b.id)).slice(0, recommendationLimit);
      const selectedKeys = new Set(ranked.map(([key]) => key));
      const currentOffers = ranked.flatMap(([, group]) => distinctOffers(group.offers)
        .sort((a, b) => a.distanceKm - b.distanceKm || unitPrice(a) - unitPrice(b)).slice(0, 3));
      const merchantIds = new Set(currentOffers.map(({ merchantId }) => merchantId));
      return res.json({ recommendations: ranked.map(([, { id, viewCount }]) => ({ productId: id, viewCount })),
        catalog: { products: catalog.products.filter((product) => selectedKeys.has(productKey(product))),
          currentOffers, categories: catalog.categories, merchants: catalog.merchants.filter(({ id }) => merchantIds.has(id)) } });
    }
    const inStock = new Set(catalog.currentOffers.map(({ productId }) => productId));
    const ranked = catalog.products.filter(({ id, viewCount }) => inStock.has(id) && viewCount > 0)
      .sort((a, b) => b.viewCount - a.viewCount || a.id.localeCompare(b.id));
    const selected = new Map();
    for (const product of ranked) {
      const key = productKey(product);
      if (!selected.has(key)) selected.set(key, product);
      if (selected.size === recommendationLimit) break;
    }
    const products = catalog.products.filter((product) => selected.has(productKey(product)));
    const groupById = new Map(products.map((product) => [product.id, productKey(product)]));
    const offersByGroup = new Map([...selected.keys()].map((key) => [key, []]));
    for (const offer of catalog.currentOffers) {
      offersByGroup.get(groupById.get(offer.productId))?.push(offer);
    }
    const currentOffers = [...offersByGroup.values()].flatMap((offers) => {
      const cheapest = distinctOffers(offers);
      const branches = cheapest.filter(({ branch }) => branch).slice(0, 3);
      // Keep the minimum price even when a legacy offer has no assigned branch.
      return [...new Set([cheapest[0], ...branches])];
    });
    const merchantIds = new Set(currentOffers.map(({ merchantId }) => merchantId));
    res.json({
      recommendations: [...selected.values()].map(({ id, viewCount }) => ({ productId: id, viewCount })),
      catalog: { products, currentOffers, categories: catalog.categories,
        merchants: catalog.merchants.filter(({ id }) => merchantIds.has(id)) },
    });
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

  async function resolveProductBranch(req, session = null) {
    const product = readId(req, 'Product');
    const branch = readId(req, 'Branch', 'branchId');
    const listing = await Product.findById(product).select('company').session(session).lean();
    if (!listing?.company || !await Company.exists({ _id: listing.company, ...approvedCompany }).session(session)) {
      throw new HttpError(404, 'Product not found.');
    }
    if (!await Branch.exists({ _id: branch, company: listing.company }).session(session)) {
      throw new HttpError(404, 'Branch not found.');
    }
    return { product, branch, company: listing.company };
  }

  function formatReview(doc, viewerId) {
    const author = doc.user && typeof doc.user === 'object' ? doc.user : null;
    const authorName = author
      ? [author.firstName, author.lastName].filter(Boolean).join(' ') || 'Xaridor'
      : 'Xaridor';
    const userId = author?._id ?? doc.user;
    return {
      id: String(doc._id),
      productId: String(doc.product),
      branchId: String(doc.branch),
      text: doc.text,
      rating: doc.rating ?? null,
      authorName,
      createdAt: doc.createdAt?.toISOString() ?? '',
      isOwn: String(userId) === String(viewerId),
    };
  }

  router.get('/products/:id/branches/:branchId/reviews', async (req, res) => {
    if (req.user.role !== 'customer') throw new HttpError(403, 'A customer account is required.');
    const { product, branch } = await resolveProductBranch(req);
    const filter = { product, branch };
    const { limit, offset } = pagination(req.query);
    const [rows, [summary]] = await Promise.all([
      Comment.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(limit + 1)
        .populate('user', 'firstName lastName')
        .lean(),
      Comment.aggregate([
        { $match: { product, branch, rating: { $gte: 1, $lte: 5 } } },
        { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
    ]);
    res.json({
      reviews: rows.slice(0, limit).map((row) => formatReview(row, req.user._id)),
      averageRating: summary ? Math.round(summary.average * 100) / 100 : null,
      reviewCount: summary?.count ?? 0,
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  router.post('/products/:id/branches/:branchId/reviews', validate(branchReviewInput), async (req, res) => {
    if (req.user.role !== 'customer') throw new HttpError(403, 'A customer account is required.');
    const result = await Product.db.transaction(async (session) => {
      const { product, branch, company } = await resolveProductBranch(req, session);
      await Product.updateOne({ _id: product }, { $inc: { __v: 1 } }, { session, timestamps: false });
      const [created] = await Comment.create([{
        text: req.body.text,
        rating: req.body.rating,
        product,
        branch,
        company,
        user: req.user._id,
      }], { session });
      const companyRating = await recalculateCompanyRating(company, session);
      await created.populate('user', 'firstName lastName');
      return {
        review: formatReview(created.toObject(), req.user._id),
        companyRating,
      };
    });
    res.status(201).json(result);
  });

  router.delete('/products/:id/branches/:branchId/reviews/:reviewId', async (req, res) => {
    if (req.user.role !== 'customer') throw new HttpError(403, 'A customer account is required.');
    const product = readId(req, 'Product');
    const branch = readId(req, 'Branch', 'branchId');
    const reviewId = readId(req, 'Review', 'reviewId');
    const companyRating = await Product.db.transaction(async (session) => {
      const deleted = await Comment.findOneAndDelete(
        { _id: reviewId, product, branch, user: req.user._id },
        { session },
      ).lean();
      if (!deleted) throw new HttpError(404, 'Review not found.');
      return deleted.company ? recalculateCompanyRating(deleted.company, session) : null;
    });
    res.json({ companyRating });
  });

  return router;
}
