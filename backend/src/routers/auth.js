import { timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError, validate } from '../http.js';
import { customerRegistration, login, merchantRegistration, passwordRegistration } from '../schemas.js';
import { requestCompany, requestNewCompany } from '../services/companies.js';
import { digest } from '../sessions.js';

const dummyPasswordHash = await argon2.hash('marketwatch-dummy-login-password');

export function serializeUser(user) {
  const result = { id: String(user._id), role: user.role, phoneNumber: user.phoneNumber };
  if (user.role === 'customer' || user.firstName || user.lastName) {
    result.firstName = user.firstName;
    result.lastName = user.lastName;
  }
  if (user.role === 'customer' || user.role === 'merchant') {
    result.favoriteIds = (user.favoriteIds ?? []).map(String);
  }
  if (user.role === 'merchant' || user.companyStatus) {
    result.companyId = user.company ? String(user.company) : null;
    result.companyStatus = user.companyStatus ?? null;
    result.onboardingComplete = user.companyStatus === 'active';
  }
  return result;
}

export function createAuthRouter(config, users, sessions) {
  const auth = Router();
  const credentialLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Try again later.' },
  });

  function allowCookieRequest(req, res, next) {
    const origin = req.get('origin');
    if (origin && req.get('sec-fetch-site') !== 'same-origin' && !config.corsOrigins.includes(origin)) {
      throw new HttpError(403, 'Origin is not allowed.');
    }
    next();
  }

  function allowAdminEnrollment(req, res, next) {
    if (!config.adminEnrollmentSecret) throw new HttpError(403, 'Admin enrollment is disabled.');
    const supplied = req.get('x-admin-enrollment-secret') ?? '';
    const expectedHash = Buffer.from(digest(config.adminEnrollmentSecret), 'hex');
    const suppliedHash = Buffer.from(digest(supplied), 'hex');
    if (!timingSafeEqual(expectedHash, suppliedHash)) {
      throw new HttpError(403, 'Admin enrollment is not authorized.');
    }
    next();
  }

  function registerWithPassword(role) {
    return async (req, res) => {
      const { phoneNumber, password } = req.body;
      const passwordHash = await argon2.hash(password);
      const user = await users.create({ role, phoneNumber, passwordHash });
      return res.status(201).json({ user: serializeUser(user) });
    };
  }

  auth.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  auth.post('/register/customer', credentialLimit, validate(customerRegistration), async (req, res) => {
    const { password, ...identity } = req.body;
    const user = await users.create({ ...identity, role: 'customer', ...(password ? { passwordHash: await argon2.hash(password) } : {}) });
    if (password) return sessions.issue(res, user, 201, serializeUser);
    return res.status(201).json({ user: serializeUser(user) });
  });
  auth.post('/register/merchant', credentialLimit, validate(merchantRegistration), async (req, res) => {
    const { phoneNumber, password, company, companyId } = req.body;
    const passwordHash = await argon2.hash(password);
    const fields = { role: company || companyId ? 'customer' : 'merchant', phoneNumber, passwordHash };
    if (!company && !companyId) {
      const user = await users.create(fields);
      return res.status(201).json({ user: serializeUser(user) });
    }
    const registration = await users.db.transaction(async (session) => {
      const [user] = await users.create([fields], { session });
      const business = company
        ? await requestNewCompany(user._id, company, session)
        : await requestCompany(user._id, companyId, session);
      user.company = business._id;
      user.companyStatus = company ? 'pending_creation' : 'pending';
      return { user: serializeUser(user), company: business };
    });
    return res.status(201).json(registration);
  });
  auth.post('/register/admin', credentialLimit, allowAdminEnrollment, validate(passwordRegistration), registerWithPassword('admin'));

  auth.post('/login', credentialLimit, allowCookieRequest, validate(login), async (req, res) => {
    const { phoneNumber, password } = req.body;
    const user = await users.findOne({ phoneNumber, role: { $in: ['customer', 'merchant', 'admin'] } }).select('+passwordHash');
    const valid = await argon2.verify(user?.passwordHash ?? dummyPasswordHash, password);
    if (!user?.passwordHash || !valid) throw new HttpError(401, 'Invalid phone number or password.');
    return sessions.issue(res, user, 200, serializeUser);
  });

  auth.post('/refresh', allowCookieRequest, (req, res) => sessions.refresh(req, res, serializeUser));
  auth.post('/logout', allowCookieRequest, sessions.logout);
  auth.get('/me', sessions.authenticate, (req, res) => res.json({ user: serializeUser(req.user) }));
  return auth;
}
