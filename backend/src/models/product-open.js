import mongoose from 'mongoose';

const { Schema } = mongoose;
const productOpenSchema = new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  countedAt: { type: Date, required: true, expires: 30 * 60 },
}, { versionKey: false });
productOpenSchema.index({ product: 1, customer: 1 }, { unique: true });

export const ProductOpen = mongoose.model('ProductOpen', productOpenSchema);
