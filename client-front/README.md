# MarketWatch Customer Frontend

This Uzbek-language frontend (Latin script) is the customer side of MarketWatch. It uses the same React, Redux Toolkit, React Router, Tailwind CSS, and daisyUI stack as the admin dashboard.

## Run locally

```sh
cd client-front
npm ci
npm run dev
```

Open the URL printed by Vite. The default is `http://localhost:5174`. The application redirects guests to `/kirish`. Create a demo account with first name, surname, phone number, and a password of at least eight characters. For a production build, run `npm run build`. A static host must rewrite client routes to `index.html`.

## Demo Data

`src/data/demo.json` contains an empty account list and a public-facing snapshot of the synthetic admin seed. The snapshot carries product IDs, categories, merchants, regions, package prices, quantities, dates, and sources. The client ranks current offers by price per canonical unit (kg, litre, or item). It also shows historical observations and supports account-specific saved items.

Demo customer records and saved items are persisted as JSON in browser local storage, under `marketwatch-customer-db-v1`. Passwords use salted PBKDF2 through Web Crypto. Use localhost or HTTPS for the local demo. The active session is stored in session storage. This browser-only authentication is for demonstration. Use test identities and passwords. Demo accounts, saved items, and admin catalog edits are independent of the future server.

## Merchant Workspace

From `/profil`, select **Sotuvchi bo‘lish**. **Kompaniya ochish** submits the company name, email, and a self-reported rating to the regulator. **Kompaniyaga qo‘shilish** lists approved companies and submits a request to the company owner. The account keeps shopper access until the relevant reviewer approves. Use **Holatni yangilash** to recheck the application. The browser-only mode can demonstrate the company form and merchant inventory workspace. Company directory and approvals use API mode.

In the local demo, the merchant adds branches with an address and region, then creates categorized products and enters their balances by branch. Recording a sale subtracts from the selected branch. The demo data remains in browser storage.

## API Mode

Copy `.env.example` to `.env`. Set `API_URL` to the backend origin (default `http://127.0.0.1:3001`) and `VITE_DATA_MODE=api` to use the server. Run the backend before starting the frontend. Vite proxies `/api` in development. Production builds call `API_URL` plus `/api` directly from the browser. Add the frontend origin to backend `CORS_ORIGINS` for production and preview. Restart Vite or rebuild after changing the URL. Keep server credentials out of frontend environment variables.

In API mode, an approved merchant signs in directly to `/sotuvchi`. The overview shows the rating stored for the company, and the CEO can approve or reject membership requests. Pending applicants can refresh their approval status. The **Mahsulotlar** page lists the signed-in merchant’s own products with stock, category, area, rating, and comments. The merchant can add and edit listings. A new listing appears as unrated until it has a rating record.

The Axios adapter owns endpoint paths and session handling. It sends the bearer token and `Accept-Language: uz-Latn-UZ`.

| Method | Path relative to API base | Contract |
| --- | --- | --- |
| POST | `/auth/register/customer` | Accepts `firstName`, `lastName`, `phoneNumber`, and `password`. Returns `{ token, user }` for password registration. |
| POST | `/auth/register/merchant` | Accepts `phoneNumber`, `password`, and either a new `company` or a `companyId`. |
| GET | `/companies` | Returns company names and IDs for the registration selector. |
| POST | `/auth/login` | Accepts E.164 `phoneNumber` and `password`. Returns `{ token, user }` |
| GET | `/auth/me` | Returns `{ user }` for the active session |
| POST | `/auth/refresh` | Renews the access token with the refresh cookie so a protected request can be retried once. |
| POST | `/auth/logout` | Revokes the active session |
| GET | `/customer/catalog` | Returns categories, products, merchants, observations, current offers, and all areas. Region filters use area codes, including areas with no current offers. |
| GET | `/customer/recommendations` | Returns the most-opened in-stock listings. |
| POST | `/customer/products/:productId/open` | Records a customer opening a product page. |
| PUT | `/customer/favorites/:productId` | Accepts `{ saved }`. Returns `{ favoriteIds: string[] }` |

The live merchant dashboard uses:

| Method | Path relative to API base | Contract |
| --- | --- | --- |
| GET | `/companies/:id` | Company rating and membership details |
| GET | `/products` | Listings owned by the signed-in merchant |
| POST / PATCH | `/products[/:id]` | Create or update a product with its category, area, price, and stock |
| GET | `/areas`, `/categories` | Options for the product form |
| GET | `/products/:id/comments` | Comments on the selected product |

In API mode, **Filiallar** and **Sotuvlar** use `/merchants/me/workspace`. Add a branch with a backend area, set a branch balance, and then record sales against that balance. The first branch balance becomes the listing's total stock. After that, the listing shows total stock across branches and stock edits belong in **Filiallar**. Shopper history shows recorded listing prices.
