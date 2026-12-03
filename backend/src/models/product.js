import mongoose from 'mongoose';

const { Schema } = mongoose;
const pricePointSchema = new Schema({
  price: { type: Number, required: true, min: 0 },
  observedAt: { type: Date, required: true },
}, { _id: false });
const productSchema = new Schema({
  merchant: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  company: { type: Schema.Types.ObjectId, ref: 'Company' },
  name: { type: String, required: true, trim: true, maxlength: 150 },
  rating: { type: Schema.Types.ObjectId, ref: 'Rating', index: true },
  unit: { type: String, enum: ['item', 'kg', 'l'], default: 'item' },
  stock: { type: Number, required: true, min: 0 },
  inventoryManaged: { type: Boolean, default: false },
  branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  price: { type: Number, required: true, max: Number.MAX_SAFE_INTEGER, validate: (value) => value > 0 },
  discount: { type: Number, min: 0, max: 100 },
  // Latest five unit price changes, in chronological order.
  priceHistory: { type: [pricePointSchema], default: undefined, validate: (rows) => rows.length <= 5 },
  // Legacy location fields keep older unassigned listings readable until a branch is selected.
  area: { type: Schema.Types.ObjectId, ref: 'Area' },
  location: { type: String, trim: true, maxlength: 250 },
  category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
  viewCount: { type: Number, min: 0, select: false },
}, { timestamps: true, toJSON: {
  versionKey: false,
  transform(_document, result) {
    delete result.image;
    delete result.area;
    delete result.location;
  },
} });
productSchema.index({ merchant: 1, createdAt: -1, _id: -1 });
productSchema.index({ viewCount: -1, _id: 1 });
productSchema.virtual('comments', {
  ref: 'Comment',
  localField: '_id',
  foreignField: 'product',
});

export const Product = mongoose.model('Product', productSchema);
