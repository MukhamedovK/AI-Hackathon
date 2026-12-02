import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { Rating } from '../models/rating.js';
import { createMerchantRouter, deleteCatalogReference, readId } from './catalog-shared.js';

const ratingInput = z.strictObject({ value: z.number().min(0).max(5) });

function ownRating(req) {
  return { _id: readId(req, 'Rating'), merchant: req.user._id };
}

export function createRatingRouter(authenticate) {
  const router = createMerchantRouter(authenticate);

  router.get('/', async (req, res) => {
    const ratings = await Rating.find({ merchant: req.user._id }).select('value').sort('_id');
    res.json({ ratings });
  });

  router.post('/', validate(ratingInput), async (req, res) => {
    const { _id, value } = await Rating.create({ ...req.body, merchant: req.user._id });
    res.status(201).json({ rating: { _id, value } });
  });

  router.get('/:id', async (req, res) => {
    const rating = await Rating.findOne(ownRating(req)).select('value');
    if (!rating) throw new HttpError(404, 'Rating not found.');
    res.json({ rating });
  });

  router.patch('/:id', validate(ratingInput), async (req, res) => {
    const rating = await Rating.findOneAndUpdate(
      ownRating(req), { $set: req.body }, { returnDocument: 'after', runValidators: true },
    ).select('value');
    if (!rating) throw new HttpError(404, 'Rating not found.');
    res.json({ rating });
  });

  router.delete('/:id', async (req, res) => {
    await deleteCatalogReference(Rating, ownRating(req), 'rating', 'Rating');
    res.status(204).end();
  });

  return router;
}