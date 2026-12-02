import mongoose from 'mongoose';

const { Schema } = mongoose;
const legacyRatingsSchema = new Schema({
  global: Number,
  local: Number,
}, { _id: false });

const companySchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 150 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  company_rating: { type: Number, required: true, min: 0, max: 5 },
  legacyRatings: { type: legacyRatingsSchema, select: false },
  approvalStatus: { type: String, enum: ['active', 'pending', 'rejected'], default: 'active' },
  products: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
  ceo: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, immutable: true },
  workers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  joinRequests: [{ type: Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true, versionKey: false });
companySchema.index({ name: 1, _id: 1 });
companySchema.index({ approvalStatus: 1, createdAt: 1 });

export const Company = mongoose.model('Company', companySchema);
