import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { Alert } from './models/alert.js';
import { Area } from './models/area.js';
import { Branch } from './models/branch.js';
import { BranchPriceObservation } from './models/branch-price-observation.js';
import { BranchStock } from './models/branch-stock.js';
import { Category } from './models/category.js';
import { Comment } from './models/comment.js';
import { Company } from './models/company.js';
import { MarketEntry } from './models/market-entry.js';
import { PriceImport } from './models/price-import.js';
import { PriceObservation } from './models/price-observation.js';
import { Product } from './models/product.js';
import { ProductOpen } from './models/product-open.js';
import { ProductPriceEvent } from './models/product-price-event.js';
import { Rating } from './models/rating.js';
import { RefreshSession } from './models/refresh-session.js';
import { Sale } from './models/sale.js';
import { User } from './models/user.js';
import { migrateLegacyMerchantProfiles } from './services/companies.js';
import { seedAndLinkAreas } from './services/areas.js';

async function start() {
  const { error: dotenvError } = loadDotenv({
    path: fileURLToPath(new URL('../.env', import.meta.url)),
    quiet: true,
  });
  if (dotenvError && dotenvError.code !== 'ENOENT') {
    throw new Error(`Could not load backend/.env (${dotenvError.code ?? dotenvError.name}).`);
  }

  const config = loadConfig();

  // Connect to MongoDB
  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 10_000,
    });
  } catch (error) {
    const details = [error.code, error.syscall].filter(Boolean).join(' ');
    throw new Error(`MongoDB connection failed (${details || error.name}).`);
  }

  console.log('MongoDB connected successfully');

  // Initialize database models
  await Promise.all([
    User.init(),
    RefreshSession.init(),
    Area.init(),
    Alert.init(),
    Branch.init(),
    BranchPriceObservation.init(),
    BranchStock.init(),
    Category.init(),
    Comment.init(),
    Company.init(),
    MarketEntry.init(),
    PriceImport.init(),
    PriceObservation.init(),
    Product.init(),
    ProductOpen.init(),
    ProductPriceEvent.init(),
    Rating.init(),
    Sale.init(),
  ]);
  await migrateLegacyMerchantProfiles();
  const areas = await seedAndLinkAreas();
  console.log(`Area catalog ready (${areas.canonical} canonical areas, ${areas.linked} products linked, ${areas.unresolved} without an area)`);

  console.log('Database models initialized');

  // Start Express server
  const app = createApp(config);

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Backend listening at http://localhost:${config.port}`);
  });

  server.on('error', async (error) => {
    console.error('HTTP startup failed:', error);
    await mongoose.disconnect();
    process.exitCode = 1;
  });

  // Graceful shutdown
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(async () => {
        await mongoose.disconnect();
      });
    });
  }
}

start().catch(async (error) => {
  console.error('Backend startup failed:', error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
