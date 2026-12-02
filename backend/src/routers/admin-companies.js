import { Router } from 'express';
import { z } from 'zod';
import { HttpError, requireAdmin, validate } from '../http.js';
import { Company } from '../models/company.js';
import { reviewNewCompany } from '../services/companies.js';
import { demoCompanyIds } from '../services/market-provenance.js';
import { readId } from './catalog-shared.js';

export function createAdminCompaniesRouter(authenticate) {
  const router = Router();
  router.use(authenticate, requireAdmin);

  router.get('/requests', async (req, res) => {
    const requests = await Company.find({ approvalStatus: 'pending', _id: { $nin: demoCompanyIds } })
      .select('name email company_rating ceo createdAt').populate('ceo', 'firstName lastName phoneNumber')
      .sort({ createdAt: 1, _id: 1 });
    res.json({ requests });
  });

  router.patch('/requests/:id', validate(z.strictObject({ approved: z.boolean() })), async (req, res) => {
    const id = readId(req, 'Company');
    if (demoCompanyIds.some((demoId) => demoId.equals(id))) throw new HttpError(404, 'Company application not found.');
    const company = await reviewNewCompany(id, req.body.approved);
    res.json({ company });
  });
  return router;
}
