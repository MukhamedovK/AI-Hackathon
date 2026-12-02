import { createHash } from 'node:crypto';
import { Types } from 'mongoose';

const seedId = (kind, label) => new Types.ObjectId(createHash('sha256')
  .update('marketwatch-hackathon-demo-dec02-v1:' + kind + ':' + label).digest('hex').slice(0, 24));

// This batch was inserted for the shopper demo. Exclude its known IDs from
// regulator screens without modifying or deleting the underlying fixtures.
export const demoCompanyIds = ['tashkent', 'samarkand', 'fergana', 'bukhara', 'nukus']
  .map((code) => seedId('company', code));
export const demoCategoryIds = new Set(['Produce', 'Dairy', 'Bakery', 'Pantry', 'Beverages']
  .map((name) => String(seedId('category', name))));