import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { mountSwagger } from './docs/swagger.js';
import { errorHandler } from './http.js';
import { RefreshSession } from './models/refresh-session.js';
import { User } from './models/user.js';
import { createAreaRouter } from './routers/areas.js';
import { createAuthRouter } from './routers/auth.js';
import { createAdminCompaniesRouter } from './routers/admin-companies.js';
import { createAdminDashboardRouter } from './routers/admin-dashboard.js';
import { createCategoryRouter } from './routers/categories.js';
import { createCommentRouter } from './routers/comments.js';
import { createCompanyRouter } from './routers/companies.js';
import { createCustomerRouter } from './routers/customer.js';
import { createMerchantWorkspaceRouter } from './routers/merchant-workspace.js';
import { createMonitoringRouter } from './routers/monitoring.js';
import { createProductRouter } from './routers/products.js';
import { createRatingRouter } from './routers/ratings.js';
import { createSessions } from './sessions.js';

export function createApp(config, { users = User, refreshSessions = RefreshSession } = {}) {
  const app = express();
  const sessions = createSessions({ config, User: users, RefreshSession: refreshSessions });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use('/api/admin/imports', express.json({ limit: '1mb' }));
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.use('/api/auth', createAuthRouter(config, users, sessions));
  app.use('/api/admin/companies', createAdminCompaniesRouter(sessions.authenticate));
  app.use('/api/admin', createAdminDashboardRouter(sessions.authenticate, config.marketguard));
  app.use('/api/monitoring', createMonitoringRouter(config.monitoringAgentToken, config.marketguard));
  app.use('/api/companies', createCompanyRouter(sessions.authenticate));
  app.use('/api/customer', createCustomerRouter(sessions.authenticate));
  app.use('/api/merchants/me', createMerchantWorkspaceRouter(sessions.authenticate));
  app.use('/api/areas', createAreaRouter(sessions.authenticate));
  app.use('/api/products/:productId/comments', createCommentRouter(sessions.authenticate));
  app.use('/api/products', createProductRouter(sessions.authenticate));
  app.use('/api/categories', createCategoryRouter(sessions.authenticate));
  app.use('/api/ratings', createRatingRouter(sessions.authenticate));
  mountSwagger(app);

  app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use(errorHandler);
  return app;
}
