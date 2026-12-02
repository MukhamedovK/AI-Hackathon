import mongoose from 'mongoose';

const priceImportSchema = new mongoose.Schema({
  source: { type: String, required: true, trim: true, maxlength: 150 },
  added: { type: Number, required: true, min: 0 },
  updated: { type: Number, required: true, min: 0 },
  publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true, versionKey: false });

export const PriceImport = mongoose.model('PriceImport', priceImportSchema);