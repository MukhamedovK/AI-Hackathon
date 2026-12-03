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
- Node.js sends bounded histories from `BranchPriceObservation` to the Python service. Each series belongs to one listing and branch.
- The **AI bilan tekshirish** action is available on the existing Admin Alerts page. Signals are saved in the existing `Alert` collection.
- Exact comparisons use the MarketWatch listing ID. Optional Isolation Forest features require dated comparisons from another branch with the same listing and region.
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

The Python app also accepts `MARKETGUARD_API_KEY` from this directory’s `.env` for local development. When running both services locally, set the Node process’s `MARKETGUARD_API_URL` to `http://127.0.0.1:8000` and give it the same key. In production, set those values in the respective Render environment settings.

This package includes the Isolation Forest implementation and fit methods. No pre-fitted artifact is bundled. For a branch with at least ten valid earlier feature rows, the integrated scan fits an isolated model from that branch's history. Statistical price screening can run separately with five earlier observations from distinct dates within 30 days. Sparse input can produce an unknown result.

