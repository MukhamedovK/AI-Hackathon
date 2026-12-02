# MarketWatch Admin Dashboard

MarketWatch is the regulator workspace for live seller listings, price observations, alerts, imports, and company applications. All dashboard screens use the backend and require an administrator account.

## Run locally

Set `API_URL` in `admin/.env` to the backend origin or its `/api` URL. Use `.env.example` as a template. In `admin/`, run `npm ci` and `npm run dev`. Vite proxies `/api` to the backend configured in that file. Sign in with the administrator phone number and password.

For a production build, provide `admin/.env` in the build directory and run `npm run build`. The build requires a valid `API_URL` and uses it for direct API requests. Include the deployed frontend origin in backend `CORS_ORIGINS` and rewrite client routes to `index.html`. Rebuild after changing the URL.

## Dashboard workflow

- **Umumiy ko‘rinish** and **Narxlar monitoringi** read approved merchant listings and recorded observations. Live offers show current listing prices. Charts and forecasts use recorded price history.
- **Sotuvchilar** and **Katalog** maintain the monitoring directory. Monitoring-only entries support sellers and products outside the shopper marketplace. Changes to linked directory labels and activity are for regulator monitoring.
- **Narxlar importi** accepts `merchant,product,price,quantity,date` columns. Use active names shown in the dashboard. The API validates the CSV preview, validates again on publication, and persists both observations and the import record. Repeating an identical price row is idempotent.
- **Ogohlantirishlar** shows price increases of at least 12% over the previous observation for the same seller and product. Reviews persist in MongoDB. Forecasts require at least five observations.
- **Kompaniya arizalari** approves or rejects pending company applications.

Previously seeded demo companies, their listings, and their applications stay out of the regulator dashboard. Historical prices come from recorded listing events or published imports.

## API

| Method | Path | Result |
| --- | --- | --- |
| GET | `/admin/snapshot` | Directory, current offers, history, reviews, and imports |
| POST and PATCH | `/admin/merchants`, `/admin/products`, `/admin/categories` | Creates or edits a monitoring entry. Updates use `/:id`. |
| POST | `/admin/imports/preview` | Returns validated rows and row-level errors. |
| POST | `/admin/imports/publish` | Persists selected observations and returns the updated snapshot. |
| PATCH | `/admin/alerts/:id` | Persists the review status and returns the updated snapshot. |
| GET and PATCH | `/admin/companies/requests` | Lists pending applications. Decisions use `/:id`. |

Shared authentication uses `/auth/login`, `/auth/me`, `/auth/refresh`, and `/auth/logout`.
