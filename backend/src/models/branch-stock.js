import mongoose from 'mongoose';

const { Schema } = mongoose;
const branchStockSchema = new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
  branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, immutable: true },
  // Fixed-point stock mirrors the workspace's three decimal places.
  quantityMilli: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
}, { timestamps: true });

branchStockSchema.index({ product: 1, branch: 1 }, { unique: true });

export const BranchStock = mongoose.model('BranchStock', branchStockSchema);
