import { number, unit } from './catalog.js'

export const units = ['item', 'kg', 'l']

export function quantityLabel(records, products) {
  const totals = new Map()
  for (const row of records) {
    const measure = row.unit ?? products.find(({ id }) => id === row.productId)?.unit
    if (measure && row.quantity > 0) totals.set(measure, (totals.get(measure) ?? 0) + row.quantity)
  }
  return units.filter((measure) => totals.has(measure))
    .map((measure) => `${number(totals.get(measure), 3)} ${unit(measure)}`).join(' · ')
}
