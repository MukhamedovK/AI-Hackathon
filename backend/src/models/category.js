import mongoose from 'mongoose';

export const categoryCollation = { locale: 'en', strength: 2 };

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
});
categorySchema.index({ name: 1 }, { unique: true, collation: categoryCollation });

export const Category = mongoose.model('Category', categorySchema);