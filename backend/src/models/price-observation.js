import mongoose from 'mongoose';

const { Schema } = mongoose;
const listingSnapshotSchema = new Schema({
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0.001 },
  area: { type: Schema.Types.ObjectId, ref: 'Area' },
}, { _id: false });
const priceObservationSchema = new Schema({
  merchantId: { type: Schema.Types.ObjectId, required: true },
  productId: { type: Schema.Types.ObjectId, required: true },
  date: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0.001 },
  source: { type: String, required: true, trim: true, maxlength: 150 },
  origin: { type: String, enum: ['import', 'listing'], required: true },
  listing: listingSnapshotSchema,
  reviewStatus: { type: String, enum: ['Open', 'Investigating', 'Closed'] },
}, { timestamps: true, versionKey: false });
priceObservationSchema.index({ productId: 1, merchantId: 1, date: 1 }, { unique: true });

export const PriceObservation = mongoose.model('PriceObservation', priceObservationSchema);
