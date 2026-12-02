# MarketWatch Customer Frontend

This Uzbek-language frontend (Latin script) is the customer side of MarketWatch. It uses the same React, Redux Toolkit, React Router, Tailwind CSS, and daisyUI stack as the admin dashboard.

## Run locally

```sh
cd client-front
npm ci
npm run dev
```

Before starting Vite, set `API_URL` in `client-front/.env` to the backend origin or its `/api` URL. Use `.env.example` as a template. Vite proxies requests to that backend. The application redirects guests to `/kirish`. A new customer registers with first name, surname, phone number, and a password of at least eight characters.

## Data

The storefront and merchant workspace read and write through the backend. The catalog ranks available offers by price per canonical unit (kg, litre, or item). Price history and favorites also come from the API. The browser stores the active shopper access token in session storage.

## Merchant Workspace

From `/profil`, select **Sotuvchi bo‘lish**. **Kompaniya ochish** submits the company name, email, and a self-reported rating to the regulator. **Kompaniyaga qo‘shilish** lists approved companies and submits a request to the company owner. The account keeps shopper access until the relevant reviewer approves. Use **Holatni yangilash** to recheck the application.

## API Mode

For production, provide `client-front/.env` in the build directory and run `npm run build`. The build requires a valid `API_URL` and uses it for direct API requests. Add the frontend origin to backend `CORS_ORIGINS` for production and preview. Rewrite client routes to `index.html`. Rebuild after changing the URL. Keep server credentials out of frontend environment files.

An approved merchant signs in directly to `/sotuvchi`. The overview shows the rating stored for the company, and the CEO can approve or reject membership requests. Pending applicants can refresh their approval status. The **Mahsulotlar** page lists the signed-in merchant’s own products with stock, category, branch, rating, and comments. The merchant can add and edit listings. A new listing appears as unrated until it has a rating record.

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
| POST / PATCH | `/products[/:id]` | Create or update a product with its category, branch, and price |
| GET | `/merchants/me/workspace`, `/categories` | Company branch and category options for the product form |
| GET | `/products/:id/comments` | Comments on the selected product |

In **Filiallar**, choose the area, enter the address, and place a pin on the map. Existing branches can be edited to add or move the pin. Create products after creating a branch. The selected branch receives the initial stock. Update stock in **Filiallar** and record sales against that balance in **Sotuvlar**. Shopper history shows recorded listing prices. The map uses [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/).
