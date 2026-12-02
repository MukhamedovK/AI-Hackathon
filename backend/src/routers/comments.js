import { Router } from 'express';
import { pagination } from '../pagination.js';
import { z } from 'zod';
import { HttpError, validate } from '../http.js';
import { Comment } from '../models/comment.js';
import { Product } from '../models/product.js';
import { nonemptyText, readId } from './catalog-shared.js';

const commentInput = z.strictObject({ text: nonemptyText(2000) });

function productId(req) {
  return readId(req, 'Product', 'productId');
}

function commentFilter(req) {
  return { _id: readId(req, 'Comment'), product: productId(req) };
}

export function createCommentRouter(authenticate) {
  const router = Router({ mergeParams: true });
  router.use(authenticate, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const product = productId(req);
    if (!await Product.exists({ _id: product })) throw new HttpError(404, 'Product not found.');
    const query = Comment.find({ product }).sort({ createdAt: -1, _id: -1 });
    if (req.query.limit === undefined && req.query.offset === undefined) return res.json({ comments: await query });
    const { limit, offset } = pagination(req.query);
    const rows = await query.skip(offset).limit(limit + 1);
    return res.json({ comments: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null });
  });

  router.post('/', validate(commentInput), async (req, res) => {
    const product = productId(req);
    const comment = await Product.db.transaction(async (session) => {
      // Updating the parent coordinates concurrent comment creation and product deletion.
      const result = await Product.updateOne(
        { _id: product }, { $inc: { __v: 1 } }, { session, timestamps: false },
      );
      if (!result.matchedCount) throw new HttpError(404, 'Product not found.');
      const [created] = await Comment.create([{ text: req.body.text, product, user: req.user._id }], { session });
      return created;
    });
    res.status(201).json({ comment });
  });

  router.get('/:id', async (req, res) => {
    const comment = await Comment.findOne(commentFilter(req));
    if (!comment) throw new HttpError(404, 'Comment not found.');
    res.json({ comment });
  });

  router.patch('/:id', validate(commentInput), async (req, res) => {
    const comment = await Comment.findOneAndUpdate(
      { ...commentFilter(req), user: req.user._id },
      { $set: req.body },
      { returnDocument: 'after', runValidators: true },
    );
    if (!comment) throw new HttpError(404, 'Comment not found.');
    res.json({ comment });
  });

  router.delete('/:id', async (req, res) => {
    const { deletedCount } = await Comment.deleteOne({ ...commentFilter(req), user: req.user._id });
    if (!deletedCount) throw new HttpError(404, 'Comment not found.');
    res.status(204).end();
  });

  return router;
}
