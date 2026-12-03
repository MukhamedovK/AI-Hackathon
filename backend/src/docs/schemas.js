export const ref = (name) => ({ $ref: '#/components/schemas/' + name });
export const array = (items, constraints) => ({ type: 'array', items, ...constraints });
export const object = (properties, required = Object.keys(properties)) => ({
  type: 'object', properties, ...(required.length ? { required } : {}),
});
const strict = (properties, required, constraints) => ({
  ...object(properties, required), additionalProperties: false, ...constraints,
});
export const string = { type: 'string' };
export const bool = { type: 'boolean' };
export const int = { type: 'integer', minimum: 0 };
export const number = { type: 'number' };
export const id = { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '507f1f77bcf86cd799439011' };
export const date = { type: 'string', format: 'date' };
export const timestamp = { type: 'string', format: 'date-time' };
export const choice = (...values) => ({ ...string, enum: values });
export const page = (item, total = true) => object({
  rows: array(item), ...(total && { total: int }), nextOffset: { ...int, nullable: true },
});
const text = (maxLength, minLength = 1) => ({ ...string, minLength, maxLength });
const range = (minimum, maximum) => ({ ...number, minimum, maximum });
const phoneNumber = { ...text(32), description: 'International number or nine-digit Uzbek number.', example: '+998901234567' };
const password = (minLength) => ({ ...text(128, minLength), format: 'password' });
const unit = choice('item', 'kg', 'l');
const merchantType = choice('Company', 'Retail chain', 'Market', 'Local shop');
export const alertStatus = choice('Open', 'Investigating', 'Closed');
const discount = range(0, 100);
const stock = { ...number, minimum: 0 };
export const score = range(0, 5);
const coordinates = { latitude: range(-90, 90), longitude: range(-180, 180) };
const companyFields = { name: text(150), email: { ...text(254), format: 'email' }, company_rating: score };
const productFields = {
  name: text(150), rating: id, stock, unit, description: text(2000),
  price: { ...number, minimum: 0, exclusiveMinimum: true, maximum: Number.MAX_SAFE_INTEGER },
  discount, branch: id, category: id,
};
const { unit: immutableUnit, ...productPatchFields } = productFields;
const branchFields = { name: text(100), area: id, address: text(180), coordinates: strict(coordinates) };
const inventoryFields = { productId: id, branchId: id, quantity: range(0, 1_000_000) };
const branchObservationFields = {
  productId: id, branchId: id, observedAt: timestamp,
  price: range(0, Number.MAX_SAFE_INTEGER), quantity: range(0.001, Number.MAX_SAFE_INTEGER), source: text(150),
};
const priceRow = {
  productId: id, merchantId: id, date,
  price: { ...int, minimum: 1, maximum: Number.MAX_SAFE_INTEGER }, quantity: { ...number, minimum: 0.001 },
};
const stamps = { createdAt: timestamp, updatedAt: timestamp };
const entity = { id, name: string };
const location = { address: string, coordinates: ref('Coordinates') };
const listing = { ...entity, categoryId: id, unit };
const catalogMerchant = {
  id: string, companyId: id, name: string, type: string, region: string, areaCode: { ...string, nullable: true }, rating: score,
};
const catalogOffer = {
  id: string, productId: id, merchantId: string, quantity: number, price: number,
  date: { ...string, description: 'ISO timestamp for a current offer, or YYYY-MM-DD for a historical observation.' },
};
const catalogCore = {
  categories: array(ref('NamedItem')), products: array(ref('CatalogProduct')),
  merchants: array(ref('CatalogMerchant')), currentOffers: array(ref('CatalogOffer')),
};
const adminMerchant = { ...entity, type: merchantType, region: string, rating: { ...score, nullable: true }, active: bool };
const adminProduct = { ...listing, active: bool, linked: bool, merchantId: id };
const pricePoint = object({ price: number, observedAt: timestamp });
const alertEvidence = object({ id: string, date, observedAt: timestamp, price: number, quantity: number, source: string },
  ['id', 'date', 'price', 'quantity', 'source']);
const alertFields = {
  id, product: object({ ...listing }, ['id', 'name', 'unit']), merchant: ref('NamedItem'),
  branch: object({ ...entity, ...location }, ['id', 'name', 'address']),
  previous: alertEvidence, current: alertEvidence, change: number, reason: string, status: alertStatus,
};

export const schemas = {
  Error: object({ error: string, details: array(object({ field: string, message: string })) }, ['error']),
  CustomerRegistration: strict({
    firstName: text(80), lastName: text(80), phoneNumber, password: password(8),
  }, ['firstName', 'lastName', 'phoneNumber']),
  PasswordRegistration: strict({ phoneNumber, password: password(12) }),
  MerchantRegistration: strict({
    phoneNumber, password: password(12), company: ref('CompanyInput'), companyId: id,
  }, ['phoneNumber', 'password'], {
    not: { type: 'object', required: ['company', 'companyId'] },
  }),
  Login: strict({ phoneNumber, password: password(1) }),
  User: object({
    id, role: choice('customer', 'merchant', 'admin'), phoneNumber, firstName: string, lastName: string,
    favoriteIds: array(id), companyId: { ...id, nullable: true },
    companyStatus: { ...string, nullable: true, enum: ['pending_creation', 'pending', 'active', 'rejected', null] },
    onboardingComplete: bool,
  }, ['id', 'role', 'phoneNumber']),
  Session: object({ token: string, expiresIn: { ...int, description: 'Access token lifetime in seconds.' }, user: ref('User') }),
  CompanyInput: strict({ ...companyFields, company_rating: { ...score, default: 0 } }, ['name', 'email']),
  CompanyUpdate: strict(companyFields, [], { minProperties: 1 }),
  Company: object({
    _id: id, ...companyFields, approvalStatus: choice('pending', 'active', 'rejected'), ceo: id,
    products: array(id), workers: array(id), joinRequests: array({
      oneOf: [id, object({ _id: id, phoneNumber })],
    }), ...stamps,
  }, ['_id', 'name', 'email', 'company_rating', 'ceo']),
  CompanyListItem: object({ _id: id, name: string }),
  CompanyApplication: object({
    _id: id, ...companyFields, createdAt: timestamp,
    ceo: { ...object({ _id: id, phoneNumber, firstName: string, lastName: string }, ['_id', 'phoneNumber']), nullable: true },
  }),
  CompanyCreationDecision: strict({ approved: bool }),
  NamedItem: object(entity),
  Area: object({ _id: id, name: string, code: string }),
  CategoryInput: strict({ name: text(100) }),
  Category: object({ _id: id, name: string }),
  RatingInput: strict({ value: score }),
  Rating: object({ _id: id, value: score }),
  ProductInput: strict(productFields, ['name', 'stock', 'description', 'price', 'branch', 'category']),
  ProductUpdate: strict({ ...productPatchFields, discount: { ...discount, nullable: true } }, [], { minProperties: 1 }),
  Product: object({
    _id: id, merchant: id, company: id, ...productFields, inventoryManaged: bool, priceHistory: array(pricePoint),
    branch: { ...object({ _id: id, name: string, area: id, address: string }), nullable: true },
    category: { ...object({ _id: id, name: string }), nullable: true },
    rating: { ...object({ _id: id, value: score }), nullable: true }, ...stamps,
  }, ['_id', 'merchant', 'name', 'stock', 'description', 'price', 'category']),
  CommentInput: strict({ text: text(2000) }),
  Comment: object({ _id: id, text: string, user: id, product: id, branch: id, company: id, rating: range(1, 5), ...stamps }),
  BranchReviewInput: strict({ text: text(2000), rating: range(1, 5) }),
  BranchReview: object({
    id, productId: id, branchId: id, text: string, rating: { ...range(1, 5), nullable: true },
    authorName: string, createdAt: timestamp, isOwn: bool,
  }),
  BranchReviewsPage: object({
    reviews: array(ref('BranchReview')),
    averageRating: { ...score, nullable: true },
    reviewCount: int,
    nextOffset: { ...int, nullable: true },
  }),
  FavoriteInput: strict({ saved: bool }),
  Coordinates: object(coordinates),
  CatalogProduct: object({ ...listing, offerCount: int, viewCount: int }, Object.keys(listing)),
  CatalogMerchant: object(catalogMerchant),
  CatalogOffer: object({
    ...catalogOffer, branch: { ...object({ ...entity, ...location }, ['id', 'name', 'address']), nullable: true },
    rating: { ...score, nullable: true }, reviewCount: int,
  }, Object.keys(catalogOffer)),
  CustomerCatalog: object({
    ...catalogCore, areas: array(object({ code: string, name: string })),
    observations: array(object({ ...catalogOffer, source: string })),
    mapOffers: array(object({ id: string, branch: string, ...location, merchant: string, unitPrice: number })),
    total: int, nextOffset: { ...int, nullable: true },
  }, [...Object.keys(catalogCore), 'areas', 'observations']),
  Recommendations: object({
    recommendations: array(object({ productId: id, viewCount: int })), catalog: object(catalogCore),
  }),
  BranchInput: strict(branchFields),
  InventoryInput: strict(inventoryFields),
  SaleInput: strict({ ...inventoryFields, quantity: range(0.001, 1_000_000), requestId: { ...string, format: 'uuid' } }),
  Sale: object({ id, productId: id, branchId: id, quantity: number, unit, priceUzs: number, createdAt: timestamp }),
  Workspace: object({
    areas: array(ref('Area')), categories: array(ref('NamedItem')),
    products: array(object({ ...listing, stock, inventoryManaged: bool, branchId: { ...id, nullable: true } })),
    branches: array(object({ ...entity, ...location, areaId: id, region: string }, ['id', 'name', 'address'])),
    balances: array(object({ productId: id, branchId: id, quantity: number })), sales: array(ref('Sale')),
  }),
  AdminMerchantInput: strict({ name: text(150, 2), active: bool, type: merchantType, region: text(300), rating: { ...score, nullable: true } }),
  AdminProductInput: strict({ name: text(150, 2), active: bool, categoryId: id, unit }),
  AdminCategoryInput: strict({ name: text(100, 2) }),
  AdminMerchant: object({ ...adminMerchant, linked: bool }),
  AdminProduct: object(adminProduct, Object.keys(adminProduct).filter((field) => field !== 'merchantId')),
  AdminProductGroup: object({ ...adminProduct, listingIds: array(id) },
    [...Object.keys(adminProduct).filter((field) => field !== 'merchantId'), 'listingIds']),
  AdminPrice: object({ id: string, ...priceRow, source: string }),
  AdminImport: object({ id, source: string, createdAt: timestamp, added: int, updated: int }),
  AdminSnapshot: object({
    version: int, merchants: array(ref('AdminMerchant')), products: array(ref('AdminProduct')),
    productGroups: array(ref('AdminProductGroup')), categories: array(ref('NamedItem')), currentOffers: array(ref('AdminPrice')),
    observations: array(ref('AdminPrice')), reviews: { type: 'object', additionalProperties: string }, imports: array(ref('AdminImport')),
  }),
  AdminOverview: object({
    offers: array(ref('AdminPrice')), offerCount: int, observationCount: int,
    latestDate: { ...date, nullable: true }, alerts: array(ref('Alert')), alertCount: int,
    regionalAlerts: object({ days: int,
      areas: array(object({ code: string, name: string, maxChange: { ...number, nullable: true }, count: int })) }),
  }),
  BranchOption: object({ ...entity, branchId: id, ...location, company: string }, ['id', 'name', 'branchId', 'address']),
  BranchDirectoryEntry: object({ id, name: string, company: string }),
  CsvPreviewInput: strict({
    source: text(150), sourceText: { ...text(300_000), example: 'merchant,product,price,quantity,date\nExample Market,Apples,12000,1,2026-12-03' },
  }),
  CsvPreviewRow: object({
    row: int, merchantName: string, productName: string, price: number, quantity: number,
    date: string, merchantId: id, productId: id, errors: array(string),
  }, ['row', 'merchantName', 'productName', 'price', 'quantity', 'date', 'errors']),
  CsvPublishInput: strict({
    source: text(150), rows: array(object({ ...priceRow, errors: array(string, { maxItems: 0 }) }, Object.keys(priceRow)), {
      minItems: 1, maxItems: 500,
    }),
  }),
  BranchObservationInput: strict(branchObservationFields),
  BranchObservation: object({ id, companyId: id, date, ...branchObservationFields }),
  AlertInput: strict({ previousObservationId: id, currentObservationId: id, reason: text(2000) }),
  MarketGuardScanInput: strict({ productId: id, branchId: id,
    limit: { ...int, minimum: 1, maximum: 50, default: 25 }, offset: { ...int, maximum: 100000, default: 0 } }, []),
  MarketGuardScan: object({
    summary: object({ examined: int, analyzed: int, insufficientHistory: int, mlScored: int, alertsCreated: int, alertsExisting: int }),
    results: array(object({ observationId: id, product: string, branch: string, currentPrice: number, previousPrice: number,
      baseline: { ...number, nullable: true }, risk: choice('high', 'medium', 'low', 'review', 'unknown'),
      alertId: { ...id, nullable: true } })),
    nextOffset: { ...int, nullable: true },
  }),
  AlertReviewInput: strict({ status: alertStatus }),
  Alert: object(alertFields),
  CompetitionSignal: object({
    id, product: string, startDate: date, endDate: date, chainCount: int, minChange: number, maxChange: number,
    branches: array(object({ id, day: date, merchant: string, name: string, change: number })),
    localSellers: array(string), localIncreases: array(object({ name: string, change: number })),
    status: choice('review', 'insufficient', 'local-increase'), synthetic: { type: 'boolean' },
  }),
  AlertDetail: object({
    ...alertFields, description: string, priceHistory: array(pricePoint), category: string, region: string,
  }, Object.keys(alertFields)),
  ProductPriceEvent: object({ observedAt: timestamp, price: number }),
  BranchChart: object({ id, name: string, company: string, points: array(object({ date, price: number, observedAt: timestamp }, ['date', 'price'])) }),
  AdminFeed: object({
    rows: {
      anyOf: ['AdminOverview', 'AdminProductGroup', 'AdminMerchant', 'NamedItem', 'AdminPrice',
        'AdminImport', 'Alert', 'CompetitionSignal', 'AlertDetail', 'BranchOption', 'BranchDirectoryEntry', 'BranchObservation', 'BranchChart',
        'ProductPriceEvent'].map((name) => array(ref(name))),
    },
    total: int, nextOffset: { ...int, nullable: true },
  }, ['rows']),
};
