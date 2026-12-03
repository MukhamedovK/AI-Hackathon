import mongoose from 'mongoose';

const { Schema } = mongoose;
const schema = new Schema({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
  observedAt: { type: Date, required: true, immutable: true },
  price: { type: Number, required: true, min: 0, immutable: true },
}, { versionKey: false });
schema.index({ productId: 1, observedAt: -1 });

export const ProductPriceEvent = mongoose.model('ProductPriceEvent', schema);
