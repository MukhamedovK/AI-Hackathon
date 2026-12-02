import mongoose from 'mongoose';

const { Schema } = mongoose;
const userSchema = new Schema({
  role: { type: String, enum: ['customer', 'merchant', 'admin'], required: true, immutable: true },
  phoneNumber: { type: String, required: true, unique: true },
  firstName: String,
  lastName: String,
  passwordHash: { type: String, select: false },
  favoriteIds: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
  company: { type: Schema.Types.ObjectId, ref: 'Company' },
  companyStatus: { type: String, enum: ['active', 'pending', 'pending_creation', 'rejected'] },
}, { timestamps: true });
userSchema.index({ favoriteIds: 1 }, { sparse: true });

export const User = mongoose.model('User', userSchema);
