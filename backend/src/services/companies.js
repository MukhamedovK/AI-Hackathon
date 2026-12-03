import { Types } from 'mongoose';
import { HttpError } from '../http.js';
import { Comment } from '../models/comment.js';
import { Company } from '../models/company.js';
import { Product } from '../models/product.js';
import { User } from '../models/user.js';

async function claimMembership(userId, company, companyStatus, session) {
  const result = await User.updateOne(
    { _id: userId, role: { $in: ['customer', 'merchant'] }, company: { $exists: false } },
    { $set: { company, companyStatus } },
    { session },
  );
  if (!result.matchedCount) throw new HttpError(409, 'A company membership or join request already exists.');
}

async function linkExistingProducts(userId, company, session) {
  const filter = { merchant: userId, company: { $exists: false } };
  const products = await Product.find(filter).select('_id').session(session).lean();
  if (!products.length) return;
  const ids = products.map(({ _id }) => _id);
  await Product.updateMany({ _id: { $in: ids } }, { $set: { company } }, { session });
  await Company.updateOne({ _id: company }, { $addToSet: { products: { $each: ids } } }, { session });
}

export async function createCompany(userId, details, session) {
  const company = new Company({ ...details, ceo: userId });
  await claimMembership(userId, company._id, 'active', session);
  await company.save({ session });
  await linkExistingProducts(userId, company._id, session);
  return Company.findById(company._id).session(session);
}

// Existing company documents without this field were active before approval was introduced.
export const approvedCompany = { $or: [{ approvalStatus: 'active' }, { approvalStatus: { $exists: false } }] };

export async function requestNewCompany(userId, details, session) {
  const rejected = await Company.findOne({ ceo: userId, approvalStatus: 'rejected' }).session(session);
  const company = rejected ?? new Company({ ceo: userId });
  company.set({ ...details, approvalStatus: 'pending' });
  await claimMembership(userId, company._id, 'pending_creation', session);
  await company.save({ session });
  return company;
}

export async function reviewNewCompany(companyId, approved) {
  return Company.db.transaction(async (session) => {
    const company = await Company.findOneAndUpdate(
      { _id: companyId, approvalStatus: 'pending' },
      { $set: { approvalStatus: approved ? 'active' : 'rejected' } },
      { session, returnDocument: 'after' },
    );
    if (!company) throw new HttpError(404, 'Company application is no longer pending.');

    // Approval is the only path that can promote a customer account to merchant.
    const update = approved
      ? { $set: { role: 'merchant', companyStatus: 'active', updatedAt: new Date() } }
      : { $set: { companyStatus: 'rejected', updatedAt: new Date() }, $unset: { company: 1 } };
    const result = await User.collection.updateOne(
      { _id: company.ceo, role: { $in: ['customer', 'merchant'] }, company: company._id, companyStatus: 'pending_creation' },
      update, { session },
    );
    if (!result.matchedCount) throw new HttpError(409, 'The applicant is no longer awaiting approval.');
    if (approved) await linkExistingProducts(company.ceo, company._id, session);
    return company;
  });
}

export async function requestCompany(userId, companyId, session) {
  const company = await Company.findOneAndUpdate(
    { _id: companyId, ...approvedCompany }, { $addToSet: { joinRequests: userId } },
    { session, returnDocument: 'after', projection: { name: 1 } },
  );
  if (!company) throw new HttpError(404, 'Company not found.');
  await claimMembership(userId, companyId, 'pending', session);
  return company;
}

export async function resolveRequest(ceoId, companyId, userId, approve) {
  return Company.db.transaction(async (session) => {
    const changes = { $pull: { joinRequests: userId } };
    if (approve) changes.$addToSet = { workers: userId };
    const company = await Company.findOneAndUpdate(
      { _id: companyId, ceo: ceoId, joinRequests: userId, ...approvedCompany },
      changes, { session, returnDocument: 'after' },
    );
    if (!company) throw new HttpError(404, 'Company join request not found.');

    const membership = approve
      ? { $set: { role: 'merchant', companyStatus: 'active', updatedAt: new Date() } }
      : { $set: { companyStatus: 'rejected', updatedAt: new Date() }, $unset: { company: 1 } };
    const result = await User.collection.updateOne(
      { _id: new Types.ObjectId(userId), role: { $in: ['customer', 'merchant'] }, company: company._id, companyStatus: 'pending' },
      membership, { session },
    );
    if (!result.matchedCount) throw new HttpError(409, 'This merchant no longer has a pending request.');
    if (!approve) return company;

    await linkExistingProducts(userId, companyId, session);
    return Company.findById(companyId).session(session);
  });
}

export async function migrateLegacyMerchantProfiles() {
  const filter = { role: { $in: ['customer', 'merchant'] }, company: { $exists: false }, merchantProfile: { $type: 'object' } };
  const records = User.collection.find(filter, { projection: { _id: 1 } });
  let migrated = 0;
  for await (const { _id } of records) {
    const changed = await User.db.transaction(async (session) => {
      const record = await User.collection.findOne({ ...filter, _id }, { session });
      if (!record) return false;
      const { companyName, email, globalRating, localRating } = record.merchantProfile;
      await createCompany(_id, {
        name: companyName,
        email,
        company_rating: (globalRating + localRating) / 2,
        legacyRatings: { global: globalRating, local: localRating },
      }, session);
      await User.collection.updateOne({ _id }, { $unset: { merchantProfile: 1 } }, { session });
      return true;
    });
    if (changed) migrated++;
  }
  return migrated;
}

export async function recalculateCompanyRating(companyId, session = null) {
  if (!companyId) return 0;
  const [summary] = await Comment.aggregate([
    { $match: { company: new Types.ObjectId(companyId), rating: { $gte: 1, $lte: 5 } } },
    { $group: { _id: null, average: { $avg: '$rating' } } },
  ]).session(session);
  const company_rating = summary ? Math.round(summary.average * 100) / 100 : 0;
  await Company.updateOne({ _id: companyId }, { $set: { company_rating } }, { session });
  return company_rating;
}
