import { Router } from 'express';
import { HttpError, requireMerchant, validate } from '../http.js';
import { Branch } from '../models/branch.js';
import { Company } from '../models/company.js';
import { User } from '../models/user.js';
import { companyInput } from '../schemas.js';
import { approvedCompany, requestCompany, requestNewCompany, resolveRequest } from '../services/companies.js';
import { readId } from './catalog-shared.js';

export function createCompanyRouter(authenticate) {
  const router = Router();

  router.get('/', async (req, res) => {
    const companies = await Company.find(approvedCompany).select('name').sort({ name: 1, _id: 1 });
    res.json({ companies });
  });

  router.use(authenticate, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  function applicant(req, res, next) {
    if (!['customer', 'merchant'].includes(req.user.role)) throw new HttpError(403, 'A customer or merchant account is required.');
    next();
  }

  router.post('/', applicant, validate(companyInput), async (req, res) => {
    const company = await Company.db.transaction((session) => requestNewCompany(req.user._id, req.body, session));
    res.status(202).json({ company, status: 'pending_creation' });
  });

  router.post('/:id/join', applicant, async (req, res) => {
    const id = readId(req, 'Company');
    const company = await Company.db.transaction((session) => requestCompany(req.user._id, id, session));
    res.status(202).json({ company, status: 'pending' });
  });

  router.use(requireMerchant);

  router.get('/:id', async (req, res) => {
    const id = readId(req, 'Company');
    const company = await Company.findOne({
      _id: id,
      $and: [approvedCompany],
      $or: [{ ceo: req.user._id }, { workers: req.user._id }],
    });
    if (!company) throw new HttpError(404, 'Company not found.');
    const isCeo = company.ceo.equals(req.user._id);
    if (isCeo) await company.populate('joinRequests', 'phoneNumber');
    const details = company.toObject();
    if (!isCeo) delete details.joinRequests;
    res.json({ company: details });
  });

  router.patch('/:id', validate(companyInput.partial().refine((body) => Object.keys(body).length > 0)), async (req, res) => {
    const company = await Company.findOneAndUpdate(
      { _id: readId(req, 'Company'), ceo: req.user._id, ...approvedCompany },
      { $set: req.body }, { returnDocument: 'after', runValidators: true },
    );
    if (!company) throw new HttpError(404, 'Company not found.');
    res.json({ company });
  });

  router.delete('/:id', async (req, res) => {
    const id = readId(req, 'Company');
    await Company.db.transaction(async (session) => {
      const company = await Company.findOneAndDelete(
        { _id: id, ceo: req.user._id, ...approvedCompany, products: { $size: 0 }, workers: { $size: 0 }, joinRequests: { $size: 0 } },
        { session },
      );
      if (!company) {
        if (await Company.exists({ _id: id, ceo: req.user._id }).session(session)) {
          throw new HttpError(409, 'A company with products, workers, or join requests cannot be deleted.');
        }
        throw new HttpError(404, 'Company not found.');
      }
      await Branch.deleteMany({ company: company._id }, { session });
      await User.updateOne(
        { _id: req.user._id, company: company._id },
        { $unset: { company: 1, companyStatus: 1 } }, { session },
      );
    });
    res.status(204).end();
  });

  router.put('/:id/join-requests/:userId', async (req, res) => {
    const company = await resolveRequest(req.user._id, readId(req, 'Company'), readId(req, 'User', 'userId'), true);
    res.json({ company });
  });

  router.delete('/:id/join-requests/:userId', async (req, res) => {
    const company = await resolveRequest(req.user._id, readId(req, 'Company'), readId(req, 'User', 'userId'), false);
    res.json({ company });
  });

  return router;
}
