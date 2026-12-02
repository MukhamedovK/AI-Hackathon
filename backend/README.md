# MarketWatch Backend

## Company Applications

`GET /api/companies` returns approved companies. The signed-in applicant submits new company details through `POST /api/companies` or a join request through `POST /api/companies/:id/join`. The account can track its status with `GET /api/auth/me`.

Administrators review company creation through `GET /api/admin/companies/requests` and `PATCH /api/admin/companies/requests/:id` with `{ "approved": true }` or `false`. Company owners review membership through `PUT` or `DELETE /api/companies/:id/join-requests/:userId`. A customer gains the merchant role only after approval. Approvals update account and company state in a MongoDB transaction. Existing active companies require no new approval.

## Run locally

From `backend/`, run `npm ci` and `npm start`. The server uses dotenv to load `backend/.env` from any working directory. Environment variables already set by the host take precedence. See `.env.example` for settings, including `MONGO_DB_URI`. Use distinct, randomly generated values of at least 32 characters for `JWT_ACCESS_SECRET` and the optional `ADMIN_ENROLLMENT_SECRET`. Keep both server-side. With the enrollment setting absent, admin registration is disabled.

The local server listens on `127.0.0.1:3001` by default. Use a same-origin proxy from the frontend when possible. For separate local origins, configure `CORS_ORIGINS` and enable credentials on the frontend's Axios client. Production cookies require HTTPS.

## Account API

Use JSON with `Content-Type: application/json`. Each account has a unique phone number. International numbers and local nine-digit Uzbek numbers are accepted. Numbers are stored in normalized international format.

| Method and path | Request |
| --- | --- |
| `POST /api/auth/register/customer` | `firstName`, `lastName`, `phoneNumber` |
| `POST /api/auth/register/merchant` | `phoneNumber`, `password`, and optionally either `company: { name, email, company_rating }` or `companyId` |
| `POST /api/auth/register/admin` | `phoneNumber`, `password`, and the server-configured secret in `X-Admin-Enrollment-Secret`. For operator use. |
| `POST /api/auth/login` | Merchant or admin `phoneNumber` and `password`. Returns `token`, `expiresIn`, and `user`, and sets the refresh cookie. |
| `POST /api/auth/refresh` | Refresh cookie. Replaces it and returns a new access token. |
| `POST /api/auth/logout` | Refresh cookie. Revokes the session and clears the cookie. |
| `GET /api/auth/me` | `Authorization: Bearer <token>`. Shopper accounts include their saved product IDs as `favoriteIds`. |
| `GET /api/health` | Process health |

Merchant and admin registration requires a password of at least 12 characters. A merchant who creates a company becomes its CEO. Selecting an existing company sends a pending request. An account registered with just a phone and password can finish enrollment after signing in. Merchant responses include `companyId`, `companyStatus`, and `onboardingComplete`.

Customer registration creates a profile and returns its public fields. Customer sign-in requires a future phone verification flow. The API issues tokens only after merchant or admin password authentication.

Access tokens expire after 15 minutes. Refresh sessions have a seven-day total lifetime. The database stores refresh token hashes, and each successful refresh replaces the previous token. Browser clients should send one refresh at a time.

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
| `/api/products` | `name`, `stock`, `image`, `description`, `price`, `area`, and `category`. Optional fields are `rating` (a rating ID), `location` (an address or location note), and `discount` (a percentage from 0 to 100). |

Use `GET /api/areas` with a merchant token to list the Area records. Pass the selected `_id` as `area`, alongside the category ID. Product responses include the area name and code, category name, and rating value if one exists. Stock is a nonnegative integer, image is an HTTP or HTTPS URL, and price is a positive amount in UZS. Send `"discount": null` in a product patch to clear it.

Startup seeds Uzbekistan's 14 top-level areas, including *Toshkent shahri* and *Toshkent viloyati*, and links older listings whose location matches an area alias. Listings with ambiguous locations retain their existing text. [Uzbekistan Statistics Agency](https://siat.stat.uz/data/3541/?lang=uz)

Merchants can access only the products and ratings they own. Creating a product requires an active company membership and adds its ID to the company's products. Deleting a category or rating referenced by a product returns 409. The catalog uses MongoDB transactions to keep these links valid during concurrent requests, so use a replica set such as MongoDB Atlas.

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
