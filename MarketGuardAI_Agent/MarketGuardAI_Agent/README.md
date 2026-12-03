# MarketWatch + MarketGuard AI — integration package

This release keeps the existing architecture:
- Admin frontend: Vercel (`ai-hackathon-indol.vercel.app`)
- Customer frontend: Vercel (`ai-hackathon-client.vercel.app`)
- Existing Node.js backend: Render
- Existing MongoDB database: unchanged
- New MarketGuard AI Python service: separate Render Web Service

## What is included

### MarketWatch project
- Admin-only `POST /api/admin/marketguard/analyze` route in the existing admin dashboard router.
- Existing `authenticate` + `requireAdmin` middleware protects the route.
- Node.js reads existing `PriceObservation` records and active listings from MongoDB.
- Node.js sends a bounded set of current offers and historical unit prices to the Python service.
- Admin React page at `/marketguard`, linked in the existing sidebar.
- Shared Admin CSS refresh for the dashboard shell, cards, tables, controls and MarketGuard page.
- Exact-product comparison includes the MarketWatch category ID in matching attributes to avoid grouping identical names from unrelated categories.
- No separate price database, no changes to customer frontend and no public browser-side AI key.

### API authentication

`GET /health` is intentionally public for Render health checks.
`POST /analyze` and `POST /train/anomaly` require `x-marketguard-key`.
The expected value is read from `MARKETGUARD_API_KEY`. Requests with missing
or incorrect credentials are rejected.

## Local test

```powershell
python -m pip install -r requirements.txt
$env:MARKETGUARD_API_KEY = "replace-with-a-random-secret-of-32-or-more-characters"
python -m uvicorn api.app:app --host 127.0.0.1 --port 8000
```

In another PowerShell window:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

The Node.js backend must call `/analyze` with the `x-marketguard-key` header.
Do not put this key in Vercel frontend variables or browser JavaScript.

