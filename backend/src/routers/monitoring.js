import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { HttpError, validate } from '../http.js';
import { pagination } from '../pagination.js';
import { alertInput, branchHistory, createAlert } from '../services/alerts.js';
import { marketguardScanInput, scanMarketPrices } from '../services/marketguard.js';

export async function postAlert(req, res) {
  const { alert, created } = await createAlert(req.body);
  res.status(created ? 201 : 200).json({ alert });
}

export function createMonitoringRouter(secret, marketguard) {
  const router = Router();
  const digest = (value) => createHash('sha256').update(value).digest();
  const expected = secret ? digest(secret) : null;
  router.use((req, res, next) => {
    if (!expected) throw new HttpError(404, 'Route not found.');
    const token = req.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token || !timingSafeEqual(digest(token), expected)) throw new HttpError(401, 'Invalid monitoring credential.');
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/branch-prices', async (req, res) => res.json(await branchHistory(req.query, pagination(req.query))));
  router.post('/alerts', validate(alertInput), postAlert);
  router.post('/analyze', validate(marketguardScanInput), async (req, res) => {
    res.json(await scanMarketPrices(marketguard, req.body, req.get('host')));
  });
  return router;
}
