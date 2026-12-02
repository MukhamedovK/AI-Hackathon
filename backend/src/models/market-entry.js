import mongoose from 'mongoose';

const marketEntrySchema = new mongoose.Schema({
  kind: { type: String, enum: ['merchant', 'product'], required: true },
  linked: { type: Boolean, required: true, default: false },
  name: { type: String, required: true, trim: true, maxlength: 150 },
  active: { type: Boolean, required: true },
  type: String,
  region: String,
  rating: Number,
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
  unit: { type: String, enum: ['kg', 'l', 'item'] },
}, { timestamps: true });

export const MarketEntry = mongoose.model('MarketEntry', marketEntrySchema);
