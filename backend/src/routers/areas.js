import { Area } from '../models/area.js';
import { createMerchantRouter } from './catalog-shared.js';

export function createAreaRouter(authenticate) {
  const router = createMerchantRouter(authenticate);
  router.get('/', async (req, res) => {
    const areas = await Area.find().select('name code').sort({ name: 1, _id: 1 });
    res.json({ areas });
  });
  return router;
}
