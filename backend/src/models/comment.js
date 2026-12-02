import mongoose from 'mongoose';

const { Schema } = mongoose;
const commentSchema = new Schema({
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
}, { timestamps: true, versionKey: false });
commentSchema.index({ product: 1, createdAt: -1, _id: -1 });

export const Comment = mongoose.model('Comment', commentSchema);