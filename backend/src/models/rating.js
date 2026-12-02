import mongoose from 'mongoose';

const { Schema } = mongoose;
const ratingSchema = new Schema({
  value: { type: Number, required: true, min: 0, max: 5 },
  merchant: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true, index: true },
});

export const Rating = mongoose.model('Rating', ratingSchema);