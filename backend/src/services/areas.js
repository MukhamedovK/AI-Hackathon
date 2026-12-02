import canonicalAreas from '../config/areas.json' with { type: 'json' };
import { Area } from '../models/area.js';
import { Product } from '../models/product.js';

const areaKey = (name) => name.normalize('NFKC').toLowerCase()
  .replace(/[‘’ʻʼ`]/gu, "'").replace(/\s+/gu, ' ').trim();

export async function seedAndLinkAreas() {
  await Area.bulkWrite(canonicalAreas.map(({ code, name }) => ({
    updateOne: { filter: { code }, update: { $setOnInsert: { code, name } }, upsert: true },
  })));
  const records = await Area.find({ code: { $in: canonicalAreas.map(({ code }) => code) } }).lean();
  const byCode = new Map(records.map(({ code, _id }) => [code, _id]));
  const byAlias = new Map(canonicalAreas.flatMap(({ code, name, aliases }) =>
    [name, ...aliases].map((alias) => [areaKey(alias), byCode.get(code)])));
  const unassigned = { branch: null, area: null };
  const locations = await Product.distinct('location', { ...unassigned, location: { $type: 'string' } });
  let linked = 0;
  for (const location of locations) {
    const area = byAlias.get(areaKey(location));
    if (!area) continue;
    const result = await Product.updateMany({ ...unassigned, location }, { $set: { area } }, { timestamps: false });
    linked += result.modifiedCount;
  }
  return { canonical: records.length, linked, unresolved: await Product.countDocuments(unassigned) };
}
