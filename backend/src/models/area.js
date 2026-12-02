import mongoose from 'mongoose';

const areaSchema = new mongoose.Schema({
  code: { type: String, required: true, trim: true, unique: true, immutable: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
}, { versionKey: false });

export const Area = mongoose.model('Area', areaSchema);
