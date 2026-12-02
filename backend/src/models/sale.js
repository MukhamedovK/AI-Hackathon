import mongoose from 'mongoose';

const { Schema } = mongoose;
const saleSchema = new Schema({
  merchant: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true, index: true },
  branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, immutable: true },
  requestId: { type: String, required: true, immutable: true },
  quantityMilli: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  unit: { type: String, required: true, enum: ['item', 'kg', 'l'], immutable: true },
  priceUzs: { type: Number, required: true, min: 0, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });

saleSchema.index({ merchant: 1, requestId: 1 }, { unique: true });

export const Sale = mongoose.model('Sale', saleSchema);
