import mongoose from 'mongoose';

const { Schema } = mongoose;
const refreshSessionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

export const RefreshSession = mongoose.model('RefreshSession', refreshSessionSchema);