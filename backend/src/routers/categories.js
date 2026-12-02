import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { Category, categoryCollation } from '../models/category.js';
import { createMerchantRouter, deleteCatalogReference, nonemptyText, readId } from './catalog-shared.js';

const categoryInput = z.strictObject({ name: nonemptyText(100) });

export function createCategoryRouter(authenticate) {
  const router = createMerchantRouter(authenticate);

  router.get('/', async (req, res) => {
    const categories = await Category.find().select('name').collation(categoryCollation).sort('name');
    res.json({ categories });
  });

  router.post('/', validate(categoryInput), async (req, res) => {
    try {
      const { _id, name } = await Category.create(req.body);
      res.status(201).json({ category: { _id, name } });
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'Category name already exists.');
      throw error;
    }
  });

  router.get('/:id', async (req, res) => {
    const category = await Category.findById(readId(req, 'Category')).select('name');
    if (!category) throw new HttpError(404, 'Category not found.');
    res.json({ category });
  });

  router.patch('/:id', validate(categoryInput), async (req, res) => {
    try {
      const category = await Category.findByIdAndUpdate(
        readId(req, 'Category'), { $set: req.body }, { returnDocument: 'after', runValidators: true },
      ).select('name');
      if (!category) throw new HttpError(404, 'Category not found.');
      res.json({ category });
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'Category name already exists.');
      throw error;
    }
  });

  router.delete('/:id', async (req, res) => {
    await deleteCatalogReference(Category, { _id: readId(req, 'Category') }, 'category', 'Category');
    res.status(204).end();
  });

  return router;
}