import { alertStatus, array, choice, id, int, number, object, page, ref, schemas, score, string, timestamp } from './schemas.js';

const access = [{ accessToken: [] }];
const refresh = [{ refreshCookie: [] }];
const enrollment = [{ adminEnrollment: [] }];
const agent = [{ monitoringToken: [] }];
const bearer = { type: 'http', scheme: 'bearer' };
const json = (schema) => ({ 'application/json': { schema } });
const wrap = (name, schema) => object({ [name]: typeof schema === 'string' ? ref(schema) : schema });
const list = (name, item, paged = false) => paged
  ? object({ [name]: array(ref(item)), nextOffset: { ...int, nullable: true } }, [name])
  : wrap(name, array(ref(item)));
const query = (name, schema, description) => ({ name, in: 'query', schema, description });
const paging = [
  query('limit', { ...int, enum: [20, 50] }, 'Page size. Defaults to 20 when pagination is used.'),
  query('offset', int, 'Number of records to skip. Defaults to zero.'),
];
const compact = [query('compact', choice('1'), 'Use 1 to omit historical data from the response.')];
const branchFilters = [
  query('productId', id, 'Filter by listing ID.'), query('branchId', id, 'Filter by branch ID.'),
  query('since', timestamp, 'Include observations at or after this ISO timestamp.'),
];
const cookieHeader = {
  'Set-Cookie': {
    description: 'Sets, rotates, or clears the HttpOnly marketwatch_refresh cookie scoped to /api/auth.',
    schema: string,
  },
};
const descriptions = {
  200: 'Success', 201: 'Created', 202: 'Accepted for review', 204: 'Success with no response body',
  400: 'Invalid request, identifier, filter, or JSON body', 401: 'Invalid or missing credentials',
  403: 'Access denied', 404: 'Resource or route not found', 409: 'Resource conflict',
  413: 'Request body exceeds the configured limit', 429: 'Too many authentication attempts', 500: 'Internal server error',
  502: 'MarketGuard could not complete the analysis', 503: 'MarketGuard is unavailable', 504: 'MarketGuard analysis timed out',
};

const paths = {};
function add(method, path, tag, operationId, summary, options = {}) {
  const {
    scope = 'public', security = scope === 'public' ? [] : access,
    output, status = 200, body, params = [], errors = [], description, cookie = false, previous,
  } = options;
  const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name, in: 'path', required: true, schema: id, description: 'MongoDB ObjectId.',
  }));
  const errorStatuses = new Set([
    ...(body || pathParams.length || params.length ? [400] : []),
    ...(body ? [413] : []),
    ...(security === access ? [401] : []),
    ...(['merchant', 'active merchant', 'company CEO', 'customer', 'customer or merchant', 'admin'].includes(scope) ? [403] : []),
    ...errors, 500,
  ]);
  const responses = {
    [status]: {
      description: descriptions[status],
      ...(output && { content: json(output) }),
      ...(cookie && { headers: cookieHeader }),
    },
    ...(previous && { 200: { description: previous, content: json(output) } }),
    ...Object.fromEntries([...errorStatuses].map((code) => [
      code, { description: descriptions[code], content: json(ref('Error')) },
    ])),
  };
  paths[path] ??= {};
  paths[path][method] = {
    tags: [tag], operationId, summary,
    description: ['Access: ' + scope + '.', description].filter(Boolean).join(' '),
    security, parameters: [...pathParams, ...params],
    ...(body && { requestBody: { required: true, content: json(ref(body)) } }),
    responses,
  };
}

add('get', '/health', 'Health', 'getHealth', 'Check HTTP service health', {
  output: object({ status: choice('ok') }), description: 'Reports HTTP readiness without querying MongoDB.',
});

const auth = (method, path, operationId, summary, options) => add(method, '/auth' + path, 'Auth', operationId, summary, options);
const userResponse = wrap('user', 'User');
auth('post', '/register/customer', 'registerCustomer', 'Register a customer', {
  body: 'CustomerRegistration', status: 201, cookie: true, errors: [409, 429],
  output: { oneOf: [ref('Session'), { ...userResponse, additionalProperties: false }] },
  description: 'Supplying a password issues a session and refresh cookie. Otherwise only the user is returned.',
});
auth('post', '/register/merchant', 'registerMerchant', 'Register a merchant applicant', {
  body: 'MerchantRegistration', status: 201, errors: [404, 409, 429],
  output: object({ user: ref('User'), company: { oneOf: [ref('Company'), ref('CompanyListItem')] } }, ['user']),
  description: 'Supply company to request creation, or companyId to request membership. Such applicants keep the customer role until approval.',
});
auth('post', '/register/admin', 'registerAdmin', 'Enroll an administrator', {
  scope: 'admin enrollment secret', security: enrollment, body: 'PasswordRegistration', status: 201,
  output: userResponse, errors: [403, 409, 429],
});
auth('post', '/login', 'login', 'Log in with phone and password', {
  body: 'Login', output: ref('Session'), cookie: true, errors: [401, 403, 429],
  description: 'Copy token into the accessToken authorization field. The browser stores the refresh cookie.',
});
auth('post', '/refresh', 'refreshSession', 'Rotate the refresh cookie and issue an access token', {
  scope: 'refresh cookie', security: refresh, output: ref('Session'), cookie: true, errors: [401, 403],
  description: 'Swagger UI uses the cookie already stored by the browser. HTTP clients send it as a Cookie header.',
});
auth('post', '/logout', 'logout', 'Revoke the session and clear the refresh cookie', {
  security: [...refresh, {}], status: 204, cookie: true, errors: [403],
  description: 'The call succeeds without a refresh cookie. With a valid cookie it revokes the server-side session.',
});
auth('get', '/me', 'getCurrentUser', 'Read the authenticated user', { scope: 'authenticated user', output: userResponse });

const companies = (method, path, operationId, summary, options) => add(method, '/companies' + path, 'Companies', operationId, summary, options);
const company = wrap('company', 'Company');
companies('get', '', 'listCompanies', 'List approved companies', { output: list('companies', 'CompanyListItem') });
companies('post', '', 'requestCompanyCreation', 'Request company creation', {
  scope: 'customer or merchant', body: 'CompanyInput', status: 202,
  output: object({ company: ref('Company'), status: choice('pending_creation') }), errors: [409],
});
companies('post', '/{id}/join', 'requestCompanyMembership', 'Request membership in a company', {
  scope: 'customer or merchant', status: 202,
  output: object({ company: ref('CompanyListItem'), status: choice('pending') }), errors: [404, 409],
});
companies('get', '/{id}', 'getCompany', 'Read a company you belong to', {
  scope: 'merchant', output: company, errors: [404], description: 'Only the CEO receives the pending join requests.',
});
companies('patch', '/{id}', 'updateCompany', 'Update company details', {
  scope: 'company CEO', body: 'CompanyUpdate', output: company, errors: [404],
});
companies('delete', '/{id}', 'deleteCompany', 'Delete a company', {
  scope: 'company CEO', status: 204, errors: [404, 409],
});
companies('put', '/{id}/join-requests/{userId}', 'approveMembershipRequest', 'Approve a membership request', {
  scope: 'company CEO', output: company, errors: [404, 409],
});
companies('delete', '/{id}/join-requests/{userId}', 'rejectMembershipRequest', 'Reject a membership request', {
  scope: 'company CEO', output: company, errors: [404, 409],
});

const customer = (method, path, operationId, summary, options) => add(method, '/customer' + path, 'Customer', operationId, summary, options);
customer('get', '/catalog', 'getCustomerCatalog', 'Browse the shopper catalog', {
  scope: 'authenticated user', output: ref('CustomerCatalog'),
  description: 'Supply limit or offset to enable filtering and pagination. A productId selects a single listing group and pages its offers.',
  params: [...paging, query('productId', id), query('area', string, 'Area code or name.'), query('category', id),
    query('q', string), query('sort', choice('cheapest', 'nearest')), query('lat', number), query('lng', number),
    query('saved', choice('1'), 'Use 1 to include only groups with a saved listing.')],
});
customer('get', '/recommendations', 'getRecommendations', 'List products ranked by counted customer opens', {
  scope: 'authenticated user', output: ref('Recommendations'),
});
customer('put', '/favorites/{id}', 'setFavorite', 'Save or remove a product favorite', {
  scope: 'customer or merchant', body: 'FavoriteInput', output: wrap('favoriteIds', array(id)), errors: [404],
});
customer('post', '/products/{id}/open', 'recordProductOpen', 'Record a product open', {
  scope: 'customer', status: 204, errors: [404], description: 'Repeated opens by the same customer within the cooldown do not count again.',
});
customer('get', '/products/{id}/branches/{branchId}/reviews', 'listBranchReviews', 'List reviews for a product at a branch', {
  scope: 'customer', params: paging, output: ref('BranchReviewsPage'), errors: [404],
});
customer('post', '/products/{id}/branches/{branchId}/reviews', 'createBranchReview', 'Leave a comment and rating for a product at a branch', {
  scope: 'customer', body: 'BranchReviewInput', status: 201,
  output: object({ review: ref('BranchReview'), companyRating: { ...score, nullable: true } }), errors: [404],
});
customer('delete', '/products/{id}/branches/{branchId}/reviews/{reviewId}', 'deleteBranchReview', 'Delete your branch review', {
  scope: 'customer',
  output: object({ companyRating: { ...score, nullable: true } }), errors: [404],
});

const workspace = (method, path, operationId, summary, options) => add(method, '/merchants/me' + path, 'Merchant workspace',
  operationId, summary, { scope: 'active merchant', ...options });
const workspaceResult = { output: ref('Workspace'), params: compact };
workspace('get', '/workspace', 'getMerchantWorkspace', 'Read listings, branches, balances, and sales', workspaceResult);
workspace('get', '/sales', 'listSales', 'List sales recorded by the merchant', { params: paging, output: page(ref('Sale')) });
workspace('post', '/sales', 'recordSale', 'Record a sale and reduce branch stock', {
  ...workspaceResult, body: 'SaleInput', status: 201, errors: [404, 409],
  description: 'Reuse requestId when retrying the same sale.',
});
workspace('post', '/branches', 'createBranch', 'Create a company branch', {
  ...workspaceResult, body: 'BranchInput', status: 201, errors: [409],
});
workspace('patch', '/branches/{id}', 'updateBranch', 'Replace branch details', {
  ...workspaceResult, body: 'BranchInput', errors: [404, 409],
});
workspace('put', '/inventory', 'setBranchInventory', 'Set a listing’s stock at a branch', {
  ...workspaceResult, body: 'InventoryInput', errors: [404, 409],
});

add('get', '/areas', 'Areas', 'listAreas', 'List areas available for company branches', {
  scope: 'merchant', output: list('areas', 'Area'),
});
function catalogCrud({ path, tag, name, plural, entity, create = entity + 'Input', update = create, scope = 'merchant',
  createScope = scope, paged = false, writeErrors = [], updateErrors = [], deleteErrors = [], parentErrors = [], ownership = '' }) {
  const addRoute = (method, suffix, action, summary, options) =>
    add(method, path + suffix, tag, action + entity, summary, { scope, ...options });
  const output = wrap(name, entity);
  addRoute('get', '', 'list', 'List ' + plural, {
    output: list(plural, entity, paged), params: paged ? paging : [], errors: parentErrors,
  });
  addRoute('post', '', 'create', 'Create a ' + name, {
    scope: createScope, output, body: create, status: 201, errors: [...parentErrors, ...writeErrors],
  });
  addRoute('get', '/{id}', 'get', 'Read a ' + name, { output, errors: [404] });
  addRoute('patch', '/{id}', 'update', 'Update a ' + name, {
    output, body: update, errors: [404, ...writeErrors, ...updateErrors], description: ownership,
  });
  addRoute('delete', '/{id}', 'delete', 'Delete a ' + name, {
    status: 204, errors: [404, ...deleteErrors], description: ownership,
  });
}
catalogCrud({ path: '/products', tag: 'Products', name: 'product', plural: 'products', entity: 'Product',
  update: 'ProductUpdate', createScope: 'active merchant', paged: true, updateErrors: [409], deleteErrors: [409],
  ownership: 'The listing must belong to the authenticated merchant.' });
catalogCrud({ path: '/categories', tag: 'Categories', name: 'category', plural: 'categories', entity: 'Category',
  writeErrors: [409], deleteErrors: [409] });
catalogCrud({ path: '/ratings', tag: 'Ratings', name: 'rating', plural: 'ratings', entity: 'Rating', deleteErrors: [409],
  ownership: 'The rating must belong to the authenticated merchant.' });
catalogCrud({ path: '/products/{productId}/comments', tag: 'Comments', name: 'comment', plural: 'comments', entity: 'Comment',
  scope: 'authenticated user', paged: true, parentErrors: [404], ownership: 'Only the comment author can make this change.' });

const admin = (method, path, operationId, summary, options) =>
  add(method, '/admin' + path, 'Administration', operationId, summary, { scope: 'admin', ...options });
const snapshot = { output: ref('AdminSnapshot'), params: compact };
admin('get', '/companies/requests', 'listCompanyCreationRequests', 'List companies awaiting creation approval', {
  output: list('requests', 'CompanyApplication', true), params: paging,
});
admin('patch', '/companies/requests/{id}', 'reviewCompanyCreationRequest', 'Approve or reject a company application', {
  body: 'CompanyCreationDecision', output: company, errors: [404, 409],
});
admin('get', '/snapshot', 'getAdminSnapshot', 'Read the administration dashboard snapshot', snapshot);
const feedKinds = ['overview', 'products', 'merchants', 'categories', 'offers', 'history', 'chart', 'imports',
  'alerts', 'competition-signals', 'alert-detail', 'branch-directory', 'branch-options', 'branch-prices', 'branch-chart', 'product-price-history'];
admin('get', '/feed', 'getAdminFeed', 'Read one administration dashboard feed', {
  params: [
    query('kind', { ...choice(...feedKinds), default: 'offers' }, 'The feed determines the columns and filters.'),
    ...paging, query('q', string, 'Search directory, offers, or history.'), query('category', id, 'Directory category filter.'),
    query('type', string, 'Directory merchant type filter.'), query('product', id, 'Listing ID for offers, history, chart, or branch options.'),
    query('merchant', id, 'Merchant ID for offers, history, or chart.'),
    query('group', id, 'Listing ID within a product group for branch options, prices, or charts.'),
    query('days', { oneOf: [{ type: 'integer', minimum: 1, maximum: 90 }, choice('all')], default: 30 },
      'Tashkent calendar days or all dates for branch-chart and product-price-history. A one-day branch chart shows timestamped events.'),
    query('focus', id, 'Alert ID. Required for alert-detail.'), query('status', alertStatus, 'Filter the alert feed by status.'),
    query('open', choice('1'), 'Use 1 to show open and investigating alerts.'),
    ...branchFilters.map((parameter) => parameter.name === 'productId'
      ? { ...parameter, description: 'Listing ID for branch prices. Required for product-price-history.' } : parameter),
  ],
  output: ref('AdminFeed'), errors: [404],
  description: 'The branch directory returns all branch filter labels. Branch charts page over branches linked to the selected product and return empty points where no prices match. Branch prices and branch charts omit total. The chart may return rows alone.',
});
for (const [path, entity, name] of [
  ['/merchants', 'AdminMerchant', 'merchant'], ['/products', 'AdminProduct', 'product'],
  ['/categories', 'AdminCategory', 'category'],
]) {
  admin('post', path, 'create' + entity, 'Create a monitoring ' + name, {
    ...snapshot, body: entity + 'Input', status: 201, errors: [409],
  });
  admin('patch', path + '/{id}', 'update' + entity, 'Update a monitoring ' + name, {
    ...snapshot, body: entity + 'Input', errors: [404, 409],
  });
}
admin('post', '/imports/preview', 'previewPriceImport', 'Validate CSV price observations before publishing', {
  body: 'CsvPreviewInput', output: wrap('rows', array(ref('CsvPreviewRow'))),
  description: 'CSV must have merchant, product, price, quantity, and date columns. Row-level issues appear in errors.',
});
admin('post', '/imports/publish', 'publishPriceImport', 'Publish validated price observations', {
  ...snapshot, body: 'CsvPublishInput', errors: [409],
});
const history = { params: [...paging, ...branchFilters], output: page(ref('BranchObservation'), false) };
const postAlert = {
  body: 'AlertInput', status: 201, output: wrap('alert', 'Alert'), previous: 'Existing alert for the current observation',
  errors: [404],
  description: 'The observations must describe the same listing and branch in chronological order.',
};
const scan = {
  body: 'MarketGuardScanInput', output: ref('MarketGuardScan'), errors: [502, 503, 504],
  description: 'Analyzes a bounded batch of branch price changes and persists novel alert signals.',
};
admin('post', '/marketguard/analyze', 'scanAdminMarketPrices', 'Analyze branch prices with MarketGuard AI', scan);
admin('get', '/branch-prices', 'listAdminBranchPrices', 'List monitored branch price observations', history);
admin('post', '/branch-prices', 'createBranchObservation', 'Record a price observation for a branch listing', {
  body: 'BranchObservationInput', status: 201, output: wrap('observation', 'BranchObservation'),
});
admin('post', '/alerts', 'createAdminAlert', 'Create a price-change alert', postAlert);
admin('patch', '/alerts/{id}', 'reviewAlert', 'Set the status of an alert', {
  body: 'AlertReviewInput', output: wrap('alert', 'Alert'), errors: [404],
});

const monitoring = (method, path, operationId, summary, options) =>
  add(method, '/monitoring' + path, 'Monitoring agent', operationId, summary, {
    ...options, scope: 'monitoring agent token', security: agent, errors: [401, 404, ...(options.errors ?? [])],
    description: ['Requires the backend monitoring token to be configured.', options.description].filter(Boolean).join(' '),
  });
monitoring('get', '/branch-prices', 'listAgentBranchPrices', 'Read branch price observations as the monitoring agent', history);
monitoring('post', '/alerts', 'createAgentAlert', 'Submit a price-change alert as the monitoring agent', postAlert);
monitoring('post', '/analyze', 'scanAgentMarketPrices', 'Analyze branch prices as the monitoring agent', scan);

export const openapi = {
  openapi: '3.0.3',
  info: { title: 'MarketWatch API', version: '0.1.0', description: 'MarketWatch backend API for shoppers, merchants, analysts, and the monitoring agent.' },
  servers: [{ url: '/api' }],
  tags: [...new Set(Object.values(paths).flatMap((path) => Object.values(path).flatMap(({ tags }) => tags)))].map((name) => ({ name })),
  paths,
  components: {
    schemas,
    securitySchemes: {
      accessToken: { ...bearer, bearerFormat: 'JWT', description: 'User access token returned by login or refresh.' },
      refreshCookie: { type: 'apiKey', in: 'cookie', name: 'marketwatch_refresh', description: 'HttpOnly cookie set by the authentication endpoints.' },
      adminEnrollment: { type: 'apiKey', in: 'header', name: 'X-Admin-Enrollment-Secret' },
      monitoringToken: { ...bearer, description: 'Configured monitoring agent token. Authorize it separately from the user JWT.' },
    },
  },
};
