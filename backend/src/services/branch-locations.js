import { Branch } from '../models/branch.js';
import { BranchStock } from '../models/branch-stock.js';

const branchIdOf = (listing) => listing.branch?._id ?? listing.branch;

export async function listingBranches(listings, session = null) {
  if (!listings.length) return new Map();
  const stocks = await BranchStock.find({
    product: { $in: listings.map(({ _id }) => _id) }, quantityMilli: { $gt: 0 },
  }).select('product branch').sort('branch').session(session).lean();
  const branchIds = [...new Set([...listings.map(branchIdOf).filter(Boolean), ...stocks.map(({ branch }) => branch)].map(String))];
  const branches = branchIds.length
    ? await Branch.find({ _id: { $in: branchIds } }).select('area company name address coordinates').session(session).lean()
    : [];
  const byId = new Map(branches.map((branch) => [String(branch._id), branch]));
  const stocked = new Map();
  for (const row of stocks) {
    const key = String(row.product);
    const branch = byId.get(String(row.branch));
    if (!branch) continue;
    if (!stocked.has(key)) stocked.set(key, []);
    stocked.get(key).push(branch);
  }
  return new Map(listings.map((listing) => {
    const id = String(listing._id);
    const primary = byId.get(String(branchIdOf(listing)));
    const owned = (branch) => branch?.company.equals(listing.company);
    const available = (stocked.get(id) ?? []).filter(owned);
    const assigned = owned(primary) ? primary : null;
    // Prefer the selected branch for history if it currently offers the product.
    const primaryInStock = available.findIndex((branch) => branch._id.equals(assigned?._id));
    if (primaryInStock > 0) available.unshift(...available.splice(primaryInStock, 1));
    return [id, { assigned, available }];
  }));
}
