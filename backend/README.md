# MarketWatch Backend

## Company Applications

`GET /api/companies` returns approved companies. The signed-in applicant submits new company details through `POST /api/companies` or a join request through `POST /api/companies/:id/join`. The account can track its status with `GET /api/auth/me`.

Administrators review company creation through `GET /api/admin/companies/requests` and `PATCH /api/admin/companies/requests/:id` with `{ "approved": true }` or `false`. Company owners review membership through `PUT` or `DELETE /api/companies/:id/join-requests/:userId`. A customer gains the merchant role only after approval. Approvals update account and company state in a MongoDB transaction. Existing active companies require no new approval.

## Run locally

From `backend/`, run `npm ci` and `npm start`. The server uses dotenv to load `backend/.env` from any working directory. Environment variables already set by the host take precedence. See `.env.example` for settings, including `MONGO_DB_URI`. Use distinct, randomly generated values of at least 32 characters for `JWT_ACCESS_SECRET` and the optional `ADMIN_ENROLLMENT_SECRET`. Keep both server-side. With the enrollment setting absent, admin registration is disabled.

The local server listens on `127.0.0.1:3001` by default. Use a same-origin proxy from the frontend when possible. For separate local origins, configure `CORS_ORIGINS` and enable credentials on the frontend's Axios client. Production cookies require HTTPS.

## API documentation

Open [Swagger UI](http://127.0.0.1:3001/api/docs) to browse requests, responses, and role requirements, or download the [OpenAPI document](http://127.0.0.1:3001/api/openapi.json).

To call protected user routes, run `POST /api/auth/login`, then paste the returned `token` into the `accessToken` field under **Authorize**. Swagger UI uses the refresh cookie stored by the browser for refresh and logout. Monitoring agent routes use the separate `monitoringToken` field.

## Frontend data mapping

| Frontend data | MongoDB source |
| --- | --- |
| Admin merchant and product directories | Approved `Company` and `Product` records, plus regulator-only directory entries and overrides in `MarketEntry` |
| Shared categories and regions | `Category` and `Area` |
| Admin observations, review status and import log | `PriceObservation` and `PriceImport`. Reviews are stored with the observation they refer to. |
| Shopper offers and price history | In-stock `Product` listings are the current offers. Public listing snapshots in `PriceObservation` provide history. |
| Favorites, ratings and comments | `User.favoriteIds`, `Rating` and `Comment` |
| Merchant workspace | Company-owned `Branch` records, `BranchStock` balances per listing and branch, and `Sale` events with the unit and price at sale time |

The static datasets in the two frontends are demo fixtures. Their synthetic prices, browser accounts and local stock changes are not imported into the configured database. For a live listing, `price` is expressed in UZS per unit. Admin CSV observations can specify a package quantity, which the dashboard uses to calculate the unit price. A regulator import can replace the monitoring value for a listing on a given day while preserving the public listing snapshot for that day.

## Branch Price Monitoring

- Merchant price or discount changes append an effective unit price with a timestamp to `ProductPriceEvent`, linked to the product. The five most recent changes remain on the product for alert summaries. Repeating the same effective price does not append a new event.
- `GET /api/admin/feed?kind=product-price-history&productId=<listing-id>&days=30` returns individual changes with timestamps, including multiple changes on the same day. It also reads surviving legacy merchant observations and product summaries. The supported periods are 1–90 Tashkent calendar days or `all`.
- The branch chart returns timestamped observations for `days=1`. Longer periods use each Tashkent calendar day’s last observation.

- `POST /api/admin/marketguard/analyze` runs MarketGuard for an authenticated administrator. The monitoring token can run the same scan through `POST /api/monitoring/analyze`. Accepts optional `productId`, `branchId`, `limit` (1–50, default 25) and `offset`. Use the returned `nextOffset` to continue. The backend calculates branch-scoped inputs from MongoDB and saves flagged observations as deduplicated alerts.
- Set `MARKETGUARD_API_URL` to the Python service origin and `MARKETGUARD_API_KEY` to the same secret configured in that service. Both settings are server-side. The admin UI calls the Express route from **Ogohlantirishlar**.
- The public MarketWatch API is `https://ai-hackathon-backend-a5ic.onrender.com/api`. Use that address for the admin UI or the monitoring agent. Set `MARKETGUARD_API_URL` to the separate Python service origin.

- `GET /api/monitoring/branch-prices?productId=...&branchId=...&limit=20&offset=0` returns observations newest first, with `nextOffset`. The product and branch filters are optional. The optional `since` filter accepts an ISO timestamp for incremental reads.
- `POST /api/monitoring/alerts` accepts `{ "previousObservationId": "...", "currentObservationId": "...", "reason": "..." }`. Both observations must belong to the same product and branch. The backend calculates the unit-price change. Repeating a submission for the same current observation returns the existing alert and preserves its review status.
- The monitoring routes require `Authorization: Bearer <MONITORING_AGENT_TOKEN>`. Keep the token in the server and agent deployments. These routes are disabled when the token is unset. The agent itself runs separately.
- An administrator can use `GET /api/admin/branch-prices` and can import a confirmed branch observation with `POST /api/admin/branch-prices`. Send `productId`, `branchId`, `observedAt` (ISO timestamp), `price` (UZS), `quantity` and `source`. Merchant listing writes record new prices for the branches offering the product.
- The admin UI reads persisted alerts and updates their status with `PATCH /api/admin/alerts/:id`. Legacy company-level observations remain in general price monitoring. Import older branch history only when the source identifies the branch.
- `Product.priceHistory` holds up to five effective unit prices from listing edits, oldest to newest, and skips repeated values. The alert detail reads this summary and the product's unit, while the branch timeline loads from its own paginated endpoint.
- For existing demo listings, `node scripts/seed-alerts.mjs EXPECTED_DATABASE` fills missing product summaries and creates up to twelve demo alerts with linked branch evidence. The script uses the configured MongoDB database and keeps the original daily observations.
- `node scripts/seed-alerts.mjs EXPECTED_DATABASE --diversify` adds a repeatable example for each demo retailer brand and rotates explicitly labeled demo source types. It writes separate branch evidence and alerts while preserving existing prices and review statuses.

## Account API

Use JSON with `Content-Type: application/json`. Each account has a unique phone number. International numbers and local nine-digit Uzbek numbers are accepted. Numbers are stored in normalized international format.

| Method and path | Request |
| --- | --- |
| `POST /api/auth/register/customer` | `firstName`, `lastName`, `phoneNumber`, and optional `password` |
| `POST /api/auth/register/merchant` | `phoneNumber`, `password`, and optionally either `company: { name, email }` or `companyId`. New companies default to a rating of 0. |
| `POST /api/auth/register/admin` | `phoneNumber`, `password`, and the server-configured secret in `X-Admin-Enrollment-Secret`. For operator use. |
| `POST /api/auth/login` | `phoneNumber` and `password`. Returns `token`, `expiresIn`, and `user`, and sets the refresh cookie. |
| `POST /api/auth/refresh` | Refresh cookie. Replaces it and returns a new access token. |
| `POST /api/auth/logout` | Refresh cookie. Revokes the session and clears the cookie. |
| `GET /api/auth/me` | `Authorization: Bearer <token>`. Shopper accounts include their saved product IDs as `favoriteIds`. |
| `GET /api/health` | Process health |

Merchant and admin registration requires a password of at least 12 characters. A merchant who creates a company becomes its CEO. Selecting an existing company sends a pending request. An account registered with just a phone and password can finish enrollment after signing in. Merchant responses include `companyId`, `companyStatus`, and `onboardingComplete`.

Customer registration without a password returns the public profile. A customer who supplies a password of at least eight characters receives a session and can sign in with their phone number and password.

Access tokens expire after 24 hours. Refresh sessions have a seven-day total lifetime. The database stores refresh token hashes, and each successful refresh replaces the previous token. Browser clients should send one refresh at a time.

## Companies API

Companies store their own `name`, `email`, self-reported `company_rating` from 0 to 5, CEO, workers, and product IDs. Products also reference their company. The API allows one active membership or pending request per merchant. Startup migrates legacy embedded merchant profiles, links existing products, and averages the old local and global ratings.

| Method and path | Access and behavior |
| --- | --- |
| `GET /api/companies` | Public selection list with company IDs and names |
| `POST /api/companies` | Signed-in merchant creates a company and becomes its CEO |
| `GET /api/companies/:id` | CEO or approved worker views company details. Pending requests are visible only to the CEO. |
| `PATCH /api/companies/:id` | CEO updates `name`, `email`, or `company_rating` |
| `POST /api/companies/:id/join` | Signed-in merchant requests to join |
| `PUT /api/companies/:id/join-requests/:userId` | CEO approves a pending request |
| `DELETE /api/companies/:id/join-requests/:userId` | CEO rejects a pending request |
| `DELETE /api/companies/:id` | CEO deletes a company with no products, workers, or pending requests |

Company onboarding and management use MongoDB transactions and require a replica set.

## Merchant catalog API

Send a merchant access token in `Authorization: Bearer <token>` for every catalog request. The three resources support `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, and `DELETE /:id` under their respective base paths.

| Base path | Payload |
| --- | --- |
| `/api/categories` | `name`. Categories are shared across merchant accounts. |
| `/api/ratings` | `value`, a merchant-entered score from 0 to 5. |
| `/api/products` | `name`, `stock`, `description`, `price`, `branch`, and `category`. Optional fields are `unit` on creation, a `rating` ID, and `discount` from 0 to 100. |

Use `GET /api/merchants/me/workspace` to find company branch IDs. A product's initial stock is assigned to the selected branch. Product responses include the selected branch, category name, and rating value if one exists. Existing listings without a unit use `item`. Listings measured in `kg` or `l` support three decimal places in stock. Listings measured in `item` require integer stock. Send `"discount": null` in a product patch to clear it.

Startup seeds Uzbekistan's 14 top-level areas, including *Toshkent shahri* and *Toshkent viloyati*, and links older unassigned listings whose location matches an area alias. The storefront can still show a legacy listing's region until the merchant selects a branch. [Uzbekistan Statistics Agency](https://siat.stat.uz/data/3541/?lang=uz)

Merchants can access only the products and ratings they own. Creating a product requires an active company membership and adds its ID to the company's products. Deleting a category or rating referenced by a product returns 409. The catalog uses MongoDB transactions to keep these links valid during concurrent requests, so use a replica set such as MongoDB Atlas.

## Merchant workspace API

These routes require an active merchant account. Branches belong to the company. Stock and sales operate on listings owned by the signed-in merchant.

| Method and path | Behavior |
| --- | --- |
| `GET /api/merchants/me/workspace` | Returns areas, categories, products, branches, balances and sales |
| `POST /api/merchants/me/branches` | Adds a branch using `{ name, area, address, coordinates: { latitude, longitude } }` |
| `PATCH /api/merchants/me/branches/:id` | Edits those fields on a company branch |
| `PUT /api/merchants/me/inventory` | Sets an absolute balance using `{ productId, branchId, quantity }` |
| `POST /api/merchants/me/sales` | Records a sale using `{ productId, branchId, quantity, requestId }`. Use the same UUID when retrying the same sale. |

Assigning an older listing to a branch carries over its standalone stock. Changing the selected branch of a managed listing keeps its existing balances at their original branches. The shopper catalog uses the areas of in-stock branches. Updates and stock reductions commit with the listing stock and sale record in a single transaction. A sale is rejected if the branch lacks stock. Listings with recorded sales remain available for historical references.

## Customer recommendations API

| Method and path | Behavior |
| --- | --- |
| `GET /api/customer/catalog` | Signed-in shoppers receive the catalog, current offers from approved companies, and all areas as `{ code, name }`. Merchants in the catalog include `areaCode` when their offer has a linked area. |
| `PUT /api/customer/favorites/:id` | Save or unsave a product with `{ "saved": true }` or `{ "saved": false }`. Returns the current user's `favoriteIds`. |
| `POST /api/customer/products/:id/open` | Records an opened product page for the signed-in customer. Repeat opens of the same product by the same customer count once per 30 minutes. |
| `GET /api/customer/recommendations` | Returns up to six in-stock products from approved companies ordered by total counted opens across customers. |

The recommendation list remains empty until a customer opens a product. Tracking keeps the total on the product and expires individual cooldown records after 30 minutes. Deleting a product removes its tracking records.

## Product comments API

Use a signed-in user's bearer token for `GET` and `POST` at `/api/products/:productId/comments`, and for `GET`, `PATCH`, and `DELETE` at `/api/products/:productId/comments/:id`. Create or edit a comment with a JSON body containing `text` of up to 2,000 characters. The API takes the author from the access token and the product from the URL.

Signed-in users can browse and post comments. Only the author can edit or delete their comment. Deleting a product also deletes its comments in the same transaction. Customers can use these endpoints once phone sign-in is available.

## Verify

Run `npm test` to exercise the account endpoints with an in-memory test store. Set `MARKETWATCH_TEST_MONGO=1` to run the same checks against MongoDB on `127.0.0.1:27017` using a disposable test database.

Set `MARKETWATCH_TEST_REPLICA_URI` to a local replica-set URI on `127.0.0.1` to run the catalog and comments integration test against a separate disposable database.

## Synthetic market data

The storefront requests `GET /api/customer/catalog?limit=20&offset=0` for grouped products, or includes `productId` to page a product's branch offers. Admin data tables use `GET /api/admin/feed?kind=history&limit=20&offset=0`. Merchant products and admin company requests accept the same pagination parameters. Use a limit of 20 or 50 and follow `nextOffset` until it is null. The shopper UI does not request price observations. The admin dashboard requests a compact snapshot and loads chart history only for the selected product.

Run `node scripts/seed-market.mjs --inspect` to see the configured database and record counts. The reset command is `node scripts/seed-market.mjs --apply ABSOLUTE_BACKUP_DIRECTORY EXPECTED_DATABASE`. It requires a replica set, writes and verifies a BSON Extended JSON backup outside the repository, and replaces the listed market collections in one transaction. Existing user documents and refresh sessions are preserved. Company links and saved listing IDs are carried over. Added fixture accounts have no passwords.

The same run writes a CSV with price histories and labels for spikes, drops and level shifts. Its chronological train, validation and test splits keep future observations out of model training. The dashboard receives synthetic observations through the normal API. Anomaly labels stay in the CSV. The frontend JSON fixtures remain in the repository.
