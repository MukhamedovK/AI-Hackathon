import mongoose from 'mongoose';

const { Schema } = mongoose;
const coordinates = new Schema({
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
}, { _id: false });
const branchSchema = new Schema({
  company: { type: Schema.Types.ObjectId, ref: 'Company', required: true, immutable: true },
  area: { type: Schema.Types.ObjectId, ref: 'Area', required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  address: { type: String, required: true, trim: true, maxlength: 180 },
  coordinates,
}, { timestamps: true });

branchSchema.index({ company: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Branch = mongoose.model('Branch', branchSchema);
