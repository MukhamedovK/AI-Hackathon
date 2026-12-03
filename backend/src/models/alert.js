import mongoose from 'mongoose';

const { Schema } = mongoose;
export const alertStatuses = ['Open', 'Investigating', 'Closed'];
const evidence = new Schema({
  id: { type: String, required: true },
  date: { type: String, required: true },
  observedAt: Date,
  price: { type: Number, required: true },
  quantity: { type: Number, required: true },
  source: { type: String, required: true },
}, { _id: false });
const schema = new Schema({
  productId: { type: Schema.Types.ObjectId, required: true },
  branchId: { type: Schema.Types.ObjectId, required: true },
  companyId: { type: Schema.Types.ObjectId, required: true },
  product: { id: String, name: String, unit: String, categoryId: String },
  merchant: { id: String, name: String },
  branch: { id: String, name: String, address: String, coordinates: { latitude: Number, longitude: Number } },
  previous: { type: evidence, required: true },
  current: { type: evidence, required: true },
  change: { type: Number, required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: alertStatuses, default: 'Open', required: true },
}, { timestamps: true, versionKey: false });

// A retried agent call must never create duplicates or reset an admin decision.
schema.index({ 'current.id': 1 }, { unique: true });
schema.index({ 'current.observedAt': -1, _id: -1 });
schema.index({ status: 1, 'current.observedAt': -1, _id: -1 });
export const Alert = mongoose.model('Alert', schema);
