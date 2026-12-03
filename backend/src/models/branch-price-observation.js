import mongoose from 'mongoose';

const { Schema } = mongoose;
const requiredId = { type: Schema.Types.ObjectId, required: true, immutable: true };
const schema = new Schema({
  productId: requiredId,
  branchId: requiredId,
  companyId: requiredId,
  observedAt: { type: Date, required: true, immutable: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0.001 },
  source: { type: String, required: true, maxlength: 150 },
}, { versionKey: false });
schema.index({ productId: 1, branchId: 1, observedAt: -1, _id: -1 });
schema.index({ productId: 1, source: 1, observedAt: -1 });
schema.index({ observedAt: -1, _id: -1 });

export const BranchPriceObservation = mongoose.model('BranchPriceObservation', schema);
