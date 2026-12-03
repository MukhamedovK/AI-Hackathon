import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Area } from '../src/models/area.js';
import { Branch } from '../src/models/branch.js';
import { BranchStock } from '../src/models/branch-stock.js';
import { Category } from '../src/models/category.js';
import { Comment } from '../src/models/comment.js';
import { Company } from '../src/models/company.js';
import { MarketEntry } from '../src/models/market-entry.js';
import { PriceObservation } from '../src/models/price-observation.js';
import { Product } from '../src/models/product.js';
import { ProductOpen } from '../src/models/product-open.js';
import { Rating } from '../src/models/rating.js';
import { RefreshSession } from '../src/models/refresh-session.js';
import { User } from '../src/models/user.js';
import { migrateLegacyMerchantProfiles } from '../src/services/companies.js';
import { seedAndLinkAreas } from '../src/services/areas.js';

const uri = process.env.MARKETWATCH_TEST_REPLICA_URI;
const config = {
  secureCookies: false,
  accessSecret: new Uint8Array(32).fill(41),
  adminEnrollmentSecret: 'test-only-enrollment-secret-32-characters',
  corsOrigins: [],
};
const testOptions = { skip: !uri && 'Set MARKETWATCH_TEST_REPLICA_URI to a local MongoDB replica set' };

test('catalog, comments and recommendations enforce role, ownership and reference integrity', testOptions, async (t) => {
  const parsed = new URL(uri);
  assert.equal(parsed.hostname, '127.0.0.1', 'Catalog tests use a local MongoDB instance.');
  const dbName = 'marketwatch_catalog_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all([Area, Branch, BranchStock, Category, Comment, Company, MarketEntry, PriceObservation, Product, ProductOpen, Rating, RefreshSession, User]
    .map((Model) => Model.init()));
  assert.deepEqual(await seedAndLinkAreas(), { canonical: 14, linked: 0, unresolved: 0 });
  const server = createApp(config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  async function request(method, path, { body, token, headers = {} } = {}) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: response.status,
      body: response.status === 204 ? null : await response.json(),
    };
  }

  async function loginAs(role, phoneNumber, enrollment) {
    const body = { phoneNumber, password: 'password used in a test' };
    const headers = role === 'admin' ? { 'x-admin-enrollment-secret': config.adminEnrollmentSecret } : {};
    assert.equal((await request('POST', '/auth/register/' + role, { body: { ...body, ...enrollment }, headers })).status, 201);
    const response = await request('POST', '/auth/login', { body });
    assert.equal(response.status, 200);
    return response.body.token;
  }

  const admin = await loginAs('admin', '900000013');
  const companyDetails = { name: 'Fruit Market', email: 'owner@example.test' };
  const owner = await loginAs('merchant', '900000011', { company: companyDetails });
  let ownerAccount = (await request('GET', '/auth/me', { token: owner })).body.user;
  assert.equal(ownerAccount.role, 'customer');
  assert.equal(ownerAccount.companyStatus, 'pending_creation');
  assert.deepEqual((await request('GET', '/companies')).body.companies, []);
  assert.equal((await request('GET', '/admin/companies/requests', { token: owner })).status, 403);
  assert.equal((await request('GET', '/products', { token: owner })).status, 403);
  const reviewPath = '/admin/companies/requests/' + ownerAccount.companyId;
  const [application] = (await request('GET', '/admin/companies/requests', { token: admin })).body.requests;
  assert.equal(application._id, ownerAccount.companyId);
  assert.equal(application.company_rating, 0);
  assert.equal((await request('PATCH', reviewPath, { token: admin, body: { approved: true } })).status, 200);
  assert.equal((await request('PATCH', reviewPath, { token: admin, body: { approved: true } })).status, 404);
  ownerAccount = (await request('GET', '/auth/me', { token: owner })).body.user;
  assert.equal(ownerAccount.role, 'merchant');
  assert.equal(ownerAccount.onboardingComplete, true);
  const companyId = ownerAccount.companyId;
  const companyPath = '/companies/' + companyId;
  assert.deepEqual((await request('GET', '/companies')).body.companies, [{ _id: companyId, name: 'Fruit Market' }]);
  const rejectedSignup = await request('POST', '/auth/register/merchant', {
    body: { phoneNumber: '900000014', password: 'password used in a test', companyId: String(new mongoose.Types.ObjectId()) },
  });
  assert.equal(rejectedSignup.status, 404);
  assert.equal(await User.exists({ phoneNumber: '+998900000014' }), null);
  const other = await loginAs('merchant', '900000012', { companyId });
  const otherAccount = (await request('GET', '/auth/me', { token: other })).body.user;
  assert.equal(otherAccount.companyStatus, 'pending');
  assert.equal(otherAccount.role, 'customer');
  assert.equal((await request('GET', companyPath, { token: other })).status, 403);
  const approvePath = companyPath + '/join-requests/' + otherAccount.id;
  assert.equal((await request('PUT', approvePath, { token: other })).status, 403);
  assert.equal((await request('DELETE', companyPath, { token: owner })).status, 409);
  const pending = await request('GET', companyPath, { token: owner });
  assert.equal(pending.body.company.ceo, ownerAccount.id);
  assert.equal(pending.body.company.joinRequests[0]._id, otherAccount.id);
  assert.equal(pending.body.company.joinRequests[0].phoneNumber, '+998900000012');
  assert.equal((await request('POST', '/products', { token: other, body: {} })).status, 403);
  assert.equal((await request('PUT', approvePath, { token: owner })).status, 200);
  const applicant = await loginAs('merchant', '900000014');
  assert.equal((await request('POST', companyPath + '/join', { token: applicant })).status, 202);
  const applicantId = (await request('GET', '/auth/me', { token: applicant })).body.user.id;
  assert.equal((await request('DELETE', companyPath + '/join-requests/' + applicantId, { token: owner })).status, 200);
  assert.equal((await request('GET', '/auth/me', { token: applicant })).body.user.companyId, null);
  const ownCompany = await request('POST', '/companies', {
    token: applicant, body: { ...companyDetails, name: 'Another Market' },
  });
  assert.equal(ownCompany.status, 202);
  const declinedPath = '/admin/companies/requests/' + ownCompany.body.company._id;
  assert.equal((await request('PATCH', declinedPath, { token: admin, body: { approved: false } })).status, 200);
  assert.equal((await request('GET', '/auth/me', { token: applicant })).body.user.companyStatus, 'rejected');
  const retry = await request('POST', '/companies', { token: applicant, body: { ...companyDetails, name: 'Another Market' } });
  assert.equal(retry.status, 202);
  assert.equal(retry.body.company._id, ownCompany.body.company._id);
  assert.equal((await request('PATCH', declinedPath, { token: admin, body: { approved: false } })).status, 200);
  for (const resource of ['/products', '/categories', '/ratings']) {
    assert.equal((await request('GET', resource)).status, 401);
    assert.equal((await request('GET', resource, { token: admin })).status, 403);
    assert.equal((await request('POST', resource, { token: admin, body: {} })).status, 403);
  }

  const categoryResponse = await request('POST', '/categories', { token: owner, body: { name: ' Fruit ' } });
  assert.equal(categoryResponse.status, 201);
  const category = categoryResponse.body.category;
  assert.equal(category.name, 'Fruit');
  assert.deepEqual(Object.keys(category).sort(), ['_id', 'name']);
  assert.equal((await request('POST', '/categories', { token: other, body: { name: 'fruit' } })).status, 409);
  const categoryPath = '/categories/' + category._id;
  assert.equal((await request('GET', categoryPath, { token: other })).status, 200);
  assert.equal((await request('GET', '/categories', { token: owner })).body.categories.length, 1);
  assert.equal((await request('PATCH', categoryPath, { token: owner, body: { name: 'Fresh Fruit' } })).status, 200);

  async function createRating(token, value) {
    const result = await request('POST', '/ratings', { token, body: { value } });
    assert.equal(result.status, 201);
    return result.body.rating;
  }
  assert.equal((await request('POST', '/ratings', { token: owner, body: { value: 6 } })).status, 400);
  const rating = await createRating(owner, 4.5);
  const ratingPath = '/ratings/' + rating._id;
  const foreignRating = await createRating(other, 3);
  assert.equal((await request('GET', ratingPath, { token: owner })).body.rating.value, 4.5);
  assert.equal((await request('GET', ratingPath, { token: other })).status, 404);
  assert.equal((await request('PATCH', ratingPath, { token: other, body: { value: 5 } })).status, 404);
  assert.equal((await request('DELETE', ratingPath, { token: other })).status, 404);
  assert.deepEqual((await request('GET', '/ratings', { token: other })).body.ratings, [foreignRating]);

  const areaList = await request('GET', '/areas', { token: owner });
  assert.equal(areaList.status, 200);
  assert.equal(areaList.body.areas.length, 14);
  assert.equal((await request('GET', '/areas')).status, 401);
  assert.equal((await request('GET', '/areas', { token: admin })).status, 403);
  const cityArea = areaList.body.areas.find(({ code }) => code === 'tashkent-city');
  const provinceArea = areaList.body.areas.find(({ code }) => code === 'tashkent-region');
  assert.notEqual(cityArea._id, provinceArea._id);
  const coordinates = { latitude: 41.3111, longitude: 69.2401 };
  const branchBody = { name: 'City shop', area: cityArea._id, address: 'Market street', coordinates };
  assert.equal((await request('POST', '/merchants/me/branches', {
    token: owner, body: { ...branchBody, coordinates: undefined },
  })).status, 400);
  const branchResult = await request('POST', '/merchants/me/branches', { token: owner, body: branchBody });
  assert.equal(branchResult.status, 201);
  const branch = branchResult.body.branches[0];
  assert.deepEqual(branch.coordinates, coordinates);
  const setStock = (productId, token) => request('PUT', '/merchants/me/inventory', {
    token, body: { branchId: branch.id, productId, quantity: 0 },
  });
  const listing = {
    name: 'Apples',
    category: category._id,
    rating: rating._id,
    stock: 12,
    description: 'Local apples',
    price: 12000,
    branch: branch.id,
  };
  const create = (body) => request('POST', '/products', { token: owner, body });
  const approvedWorker = (await request('GET', '/auth/me', { token: other })).body.user;
  assert.equal(approvedWorker.companyStatus, 'active');
  assert.equal(approvedWorker.role, 'merchant');
  const memberDetails = (await request('GET', companyPath, { token: other })).body.company;
  assert.deepEqual(memberDetails.workers, [otherAccount.id]);
  assert.equal(memberDetails.joinRequests, undefined);
  assert.equal((await create({ ...listing, stock: -1 })).status, 400);
  assert.equal((await create({ ...listing, image: 'file:///tmp/apple.jpg' })).status, 400);
  assert.equal((await create({ ...listing, category: String(new mongoose.Types.ObjectId()) })).status, 400);
  assert.equal((await create({ ...listing, area: cityArea._id })).status, 400);
  assert.equal((await create({ ...listing, branch: String(new mongoose.Types.ObjectId()) })).status, 400);
  assert.equal((await create({ ...listing, branch: undefined })).status, 400);
  assert.equal((await create({ ...listing, rating: foreignRating._id })).status, 400);
  const added = await create(listing);
  assert.equal(added.status, 201);
  const product = added.body.product;
  assert.equal(product.branch._id, branch.id);
  assert.equal(product.area, undefined);
  assert.equal((await BranchStock.findOne({ product: product._id, branch: branch.id })).quantityMilli, 12000);
  assert.equal(product.company, companyId);
  assert.deepEqual((await request('GET', companyPath, { token: owner })).body.company.products, [product._id]);
  const workerProduct = await request('POST', '/products', { token: other, body: { ...listing, rating: foreignRating._id } });
  assert.equal(workerProduct.status, 201);
  const alternateProduct = workerProduct.body.product;
  assert.equal(alternateProduct.company, companyId);

  const buyer = await loginAs('customer', '900000015', { firstName: 'Ali', lastName: 'Karimov' });
  const secondBuyer = await loginAs('customer', '900000016', { firstName: 'Samira', lastName: 'Karimova' });
  const favorite = (id, saved, token) => request('PUT', '/customer/favorites/' + id, { body: { saved }, token });
  assert.equal((await favorite(product._id, true)).status, 401);
  assert.equal((await favorite(product._id, true, admin)).status, 403);
  assert.equal((await favorite(product._id, 'true', buyer)).status, 400);
  assert.equal((await favorite('invalid', true, buyer)).status, 400);
  assert.equal((await favorite(String(new mongoose.Types.ObjectId()), true, buyer)).status, 404);
  const savedTwice = await Promise.all([favorite(product._id, true, buyer), favorite(product._id, true, buyer)]);
  for (const response of savedTwice) {
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.favoriteIds, [product._id]);
  }
  assert.deepEqual((await request('GET', '/auth/me', { token: buyer })).body.user.favoriteIds, [product._id]);
  assert.deepEqual((await request('GET', '/auth/me', { token: secondBuyer })).body.user.favoriteIds, []);
  assert.deepEqual((await favorite(product._id, false, buyer)).body.favoriteIds, []);
  assert.deepEqual((await favorite(product._id, true, buyer)).body.favoriteIds, [product._id]);
  const open = (id, token) => request('POST', '/customer/products/' + id + '/open', { token });
  const recommendations = async (token) => {
    const response = await request('GET', '/customer/recommendations', { token });
    assert.equal(response.status, 200);
    return response.body.recommendations;
  };
  const shop = await request('GET', '/customer/catalog', { token: buyer });
  assert.equal(shop.status, 200);
  assert.ok(shop.body.products.some(({ id }) => id === product._id));
  assert.ok(shop.body.currentOffers.some(({ productId, price }) => productId === product._id && price === product.price));
  assert.deepEqual(shop.body.areas, areaList.body.areas.map(({ code, name }) => ({ code, name })));
  assert.equal(shop.body.merchants[0].region, cityArea.name);
  assert.equal(shop.body.merchants[0].areaCode, cityArea.code);
  assert.deepEqual(shop.body.currentOffers.find(({ productId }) => productId === product._id).branch,
    { id: branch.id, name: branchBody.name, address: branchBody.address, coordinates });
  const secondShop = await request('POST', '/merchants/me/branches', {
    token: owner, body: { ...branchBody, name: 'Second city shop' },
  });
  const otherBranch = secondShop.body.branches.find(({ name }) => name === 'Second city shop');
  assert.equal((await request('PUT', '/merchants/me/inventory', {
    token: owner, body: { productId: product._id, branchId: otherBranch.id, quantity: 1 },
  })).status, 200);
  const branches = (await request('GET', '/customer/catalog', { token: buyer })).body.currentOffers
    .filter(({ productId }) => productId === product._id).map((offer) => offer.branch.id).sort();
  assert.deepEqual(branches, [branch.id, otherBranch.id].sort());
  const grouped = await request('GET', '/customer/catalog?limit=20', { token: buyer });
  assert.equal(grouped.body.total, 1);
  assert.deepEqual(grouped.body.observations, []);
  const geoRecommendations = await request('GET', '/customer/recommendations?lat='
    + coordinates.latitude + '&lng=' + coordinates.longitude, { token: buyer });
  assert.equal(geoRecommendations.status, 200);
  assert.equal(geoRecommendations.body.recommendations.length, 1);
  assert.deepEqual(new Set(geoRecommendations.body.catalog.currentOffers.map(({ branch: pin }) => pin.id)),
    new Set([branch.id, otherBranch.id]));
  assert.ok(geoRecommendations.body.catalog.currentOffers.every(({ distanceKm }) => distanceKm === 0));
  assert.equal((await request('GET', '/customer/recommendations?lat=100&lng=0', { token: buyer })).status, 400);
  const detailPage = await request('GET', '/customer/catalog?limit=50&productId=' + product._id, { token: buyer });
  assert.equal(detailPage.body.total, 2);
  assert.equal(detailPage.body.mapOffers.length, 2);
  assert.ok(detailPage.body.mapOffers.every(({ coordinates: pin, unitPrice }) =>
    pin.latitude === coordinates.latitude && pin.longitude === coordinates.longitude && unitPrice === product.price));
  const laterPage = await request('GET', '/customer/catalog?limit=20&offset=20&productId=' + product._id, { token: buyer });
  assert.equal(laterPage.body.mapOffers, undefined);
  assert.equal((await request('PUT', '/merchants/me/inventory', {
    token: owner, body: { productId: product._id, branchId: otherBranch.id, quantity: 0 },
  })).status, 200);
  assert.ok(shop.body.observations.some(({ productId, price, source }) =>
    productId === product._id && price === product.price && source === 'Merchant listing'));
  assert.equal(shop.body.merchants[0].email, undefined);
  assert.deepEqual(await recommendations(buyer), []);
  assert.equal((await request('GET', '/customer/recommendations')).status, 401);
  assert.equal((await open(product._id, owner)).status, 403);
  assert.equal((await open(String(new mongoose.Types.ObjectId()), buyer)).status, 404);
  const rapidOpens = await Promise.all([open(product._id, buyer), open(product._id, buyer)]);
  assert.deepEqual(rapidOpens.map(({ status }) => status), [204, 204]);
  assert.equal((await open(product._id, secondBuyer)).status, 204);
  assert.equal((await open(alternateProduct._id, buyer)).status, 204);
  const ranked = [{ productId: product._id, viewCount: 2 }];
  assert.deepEqual(await recommendations(buyer), ranked);
  assert.deepEqual(await recommendations(secondBuyer), ranked);
  assert.deepEqual(await recommendations(owner), ranked);
  const extra = await Product.insertMany(['Pear', 'Plum', 'Peach'].map((name) => ({
    ...listing, name, merchant: product.merchant, company: companyId, branch: branch.id, viewCount: 1,
  })));
  const recommendationResponse = await request('GET', '/customer/recommendations', { token: owner });
  assert.equal(recommendationResponse.body.recommendations.length, 2);
  assert.equal(recommendationResponse.body.recommendations[0].productId, product._id);
  assert.ok(recommendationResponse.body.catalog.products.some(({ id }) => id === alternateProduct._id));
  assert.ok(recommendationResponse.body.catalog.currentOffers.every((offer) => offer.branch.id === branch.id));
  await Product.deleteMany({ _id: { $in: extra.map(({ _id }) => _id) } });
  await ProductOpen.updateMany({ product: product._id }, { $set: { countedAt: new Date(Date.now() - 31 * 60_000) } });
  assert.equal((await open(product._id, buyer)).status, 204);
  assert.equal((await recommendations(buyer))[0].viewCount, 3);

  const alternatePath = '/products/' + alternateProduct._id;
  assert.equal((await setStock(alternateProduct._id, other)).status, 200);
  assert.deepEqual(await recommendations(buyer), [{ productId: product._id, viewCount: 3 }]);
  assert.equal((await request('DELETE', alternatePath, { token: other })).status, 204);
  assert.equal(await ProductOpen.countDocuments({ product: alternateProduct._id }), 0);
  assert.equal(product.category.name, 'Fresh Fruit');
  assert.equal(product.rating.value, 4.5);
  assert.equal(product.discount, undefined);
  const productPath = '/products/' + product._id;
  const commentsPath = productPath + '/comments';
  assert.equal((await request('GET', commentsPath)).status, 401);
  assert.equal((await request('POST', commentsPath, {
    token: admin, body: { text: ' ', user: product.merchant },
  })).status, 400);
  const newComment = await request('POST', commentsPath, { token: admin, body: { text: '  Good apples.  ' } });
  assert.equal(newComment.status, 201);
  const comment = newComment.body.comment;
  assert.equal(comment.product, product._id);
  assert.equal(comment.text, 'Good apples.');
  assert.notEqual(comment.user, product.merchant);
  assert.equal((await Product.findById(product._id).populate('comments')).comments.length, 1);
  assert.deepEqual((await request('GET', commentsPath, { token: other })).body.comments, [comment]);
  const commentPath = commentsPath + '/' + comment._id;
  assert.equal((await request('GET', commentPath, { token: owner })).body.comment._id, comment._id);
  assert.equal((await request('PATCH', commentPath, { token: owner, body: { text: 'Replacement' } })).status, 404);
  assert.equal((await request('DELETE', commentPath, { token: owner })).status, 404);
  assert.equal((await request('PATCH', commentPath, { token: admin, body: { text: 'Fresh apples' } })).body.comment.text, 'Fresh apples');
  const ownComment = await request('POST', commentsPath, { token: other, body: { text: 'Another comment' } });
  assert.equal(ownComment.status, 201);
  assert.equal((await request('DELETE', commentsPath + '/' + ownComment.body.comment._id, { token: other })).status, 204);
  assert.equal((await request('GET', commentsPath + '/' + ownComment.body.comment._id, { token: other })).status, 404);

  const branchReviewsPath = '/customer/products/' + product._id + '/branches/' + branch.id + '/reviews';
  const otherBranchReviewsPath = '/customer/products/' + product._id + '/branches/' + otherBranch.id + '/reviews';
  assert.equal((await request('POST', branchReviewsPath, { token: admin, body: { text: 'Admin test', rating: 5 } })).status, 403);
  assert.equal((await request('POST', branchReviewsPath, { token: owner, body: { text: 'Merchant test', rating: 5 } })).status, 403);
  assert.equal((await request('POST', branchReviewsPath, { token: buyer, body: { text: 'Bad score', rating: 6 } })).status, 400);
  const firstReview = await request('POST', branchReviewsPath, {
    token: buyer, body: { text: 'Crisp apples at this branch', rating: 5 },
  });
  assert.equal(firstReview.status, 201);
  assert.equal(firstReview.body.review.rating, 5);
  assert.equal(firstReview.body.review.authorName, 'Ali Karimov');
  assert.equal(firstReview.body.companyRating, 5);
  const secondReview = await request('POST', otherBranchReviewsPath, {
    token: secondBuyer, body: { text: 'Average service here', rating: 3 },
  });
  assert.equal(secondReview.status, 201);
  assert.equal(secondReview.body.companyRating, 4);
  assert.equal((await Company.findById(companyId)).company_rating, 4);
  assert.equal((await request('GET', branchReviewsPath, { token: owner })).status, 403);
  const listedBranchReviews = await request('GET', branchReviewsPath + '?limit=20&offset=0', { token: buyer });
  assert.equal(listedBranchReviews.status, 200);
  assert.equal(listedBranchReviews.body.averageRating, 5);
  assert.equal(listedBranchReviews.body.reviewCount, 1);
  assert.equal(listedBranchReviews.body.reviews[0].isOwn, true);
  const reviewedCatalog = await request('GET', '/customer/catalog?limit=50&productId=' + product._id, { token: buyer });
  const reviewedOffer = reviewedCatalog.body.currentOffers.find((offer) => offer.branch?.id === branch.id);
  assert.equal(reviewedOffer.rating, 5);
  assert.equal(reviewedOffer.reviewCount, 1);
  assert.equal(reviewedCatalog.body.merchants[0].rating, 4);
  const deletedReview = await request('DELETE', branchReviewsPath + '/' + firstReview.body.review.id, { token: buyer });
  assert.equal(deletedReview.status, 200);
  assert.equal(deletedReview.body.companyRating, 3);
  assert.equal((await Company.findById(companyId)).company_rating, 3);
  assert.equal((await request('GET', productPath, { token: owner })).status, 200);
  assert.deepEqual((await request('GET', '/products', { token: other })).body.products, []);
  assert.equal((await request('GET', productPath, { token: other })).status, 404);
  assert.equal((await request('PATCH', productPath, { token: other, body: { stock: 0 } })).status, 404);
  assert.equal((await request('DELETE', productPath, { token: other })).status, 404);
  assert.equal((await request('PATCH', ratingPath, { token: owner, body: { value: 5 } })).status, 200);
  assert.equal((await request('GET', productPath, { token: owner })).body.product.rating.value, 5);
  const discounted = await request('PATCH', productPath, { token: owner, body: { discount: 10 } });
  assert.equal(discounted.body.product.discount, 10);
  assert.equal((await setStock(product._id, owner)).status, 200);
  const cleared = await request('PATCH', productPath, { token: owner, body: { discount: null } });
  assert.equal(cleared.body.product.stock, 0);
  assert.equal(cleared.body.product.discount, undefined);
  assert.equal((await request('DELETE', ratingPath, { token: owner })).status, 409);
  assert.equal((await request('DELETE', categoryPath, { token: owner })).status, 409);

  const alternate = await request('POST', '/categories', { token: owner, body: { name: 'Seasonal Fruit' } });
  const alternateRating = await createRating(owner, 3.5);
  const moved = await request('PATCH', productPath, {
    token: owner,
    body: { category: alternate.body.category._id, rating: alternateRating._id },
  });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.product.category.name, 'Seasonal Fruit');
  assert.equal(moved.body.product.rating.value, 3.5);

  const [concurrentProduct, concurrentRemoval] = await Promise.all([
    create(listing),
    request('DELETE', categoryPath, { token: owner }),
  ]);
  if (concurrentProduct.status === 201) {
    assert.equal(concurrentRemoval.status, 409);
    assert.equal((await request('DELETE', '/products/' + concurrentProduct.body.product._id, { token: owner })).status, 204);
    assert.equal((await request('DELETE', categoryPath, { token: owner })).status, 204);
  } else {
    assert.equal(concurrentProduct.status, 400);
    assert.equal(concurrentRemoval.status, 204);
  }
  assert.equal((await request('DELETE', ratingPath, { token: owner })).status, 204);
  const [finalComment, removedProduct] = await Promise.all([
    request('POST', commentsPath, { token: admin, body: { text: 'Concurrent comment' } }),
    request('DELETE', productPath, { token: owner }),
  ]);
  assert.equal(removedProduct.status, 204);
  assert.ok([201, 404].includes(finalComment.status));
  assert.equal(await Comment.countDocuments({ product: product._id }), 0);
  assert.equal(await ProductOpen.countDocuments({ product: product._id }), 0);
  assert.deepEqual((await request('GET', '/auth/me', { token: buyer })).body.user.favoriteIds, []);
  assert.deepEqual(await recommendations(buyer), []);
  assert.equal((await request('GET', commentsPath, { token: admin })).status, 404);
  assert.equal((await request('GET', productPath, { token: owner })).status, 404);
  assert.deepEqual((await request('GET', companyPath, { token: owner })).body.company.products, []);

  const legacy = await User.create({ phoneNumber: '+998900000018', role: 'merchant' });
  await User.collection.updateOne({ _id: legacy._id }, {
    $set: { merchantProfile: { companyName: 'Legacy Shop', email: 'legacy@example.test', globalRating: 5, localRating: 3 } },
  });
  const legacyRating = await Rating.create({ merchant: legacy._id, value: 4 });
  const legacyProduct = await Product.create({
    ...listing, branch: undefined, location: 'Samarkand', merchant: legacy._id,
    rating: legacyRating._id, category: alternate.body.category._id,
  });
  const ambiguousProduct = await Product.create({
    ...listing, branch: undefined, location: 'Tashkent', merchant: legacy._id,
    rating: legacyRating._id, category: alternate.body.category._id,
  });
  assert.equal(await migrateLegacyMerchantProfiles(), 1);
  assert.equal(await migrateLegacyMerchantProfiles(), 0);
  const migrated = await Company.findOne({ ceo: legacy._id });
  assert.equal(migrated.name, 'Legacy Shop');
  assert.equal(migrated.company_rating, 4);
  assert.equal(migrated.legacyRatings, undefined);
  const historicalRatings = await Company.findById(migrated._id).select('+legacyRatings');
  assert.deepEqual(historicalRatings.legacyRatings.toObject(), { global: 5, local: 3 });
  assert.deepEqual(new Set(migrated.products.map(String)), new Set([String(legacyProduct._id), String(ambiguousProduct._id)]));
  assert.equal(String((await Product.findById(legacyProduct._id)).company), String(migrated._id));
  assert.deepEqual(await seedAndLinkAreas(), { canonical: 14, linked: 1, unresolved: 1 });
  assert.deepEqual(await seedAndLinkAreas(), { canonical: 14, linked: 0, unresolved: 1 });
  const linked = await Product.findById(legacyProduct._id).populate('area');
  assert.equal(linked.area.code, 'samarkand');
  assert.equal(linked.location, 'Samarkand');
  assert.equal((await Product.findById(ambiguousProduct._id)).area, undefined);
  const migratedUser = await User.collection.findOne({ _id: legacy._id });
  assert.equal(migratedUser.merchantProfile, undefined);
  assert.equal(migratedUser.companyStatus, 'active');
});
