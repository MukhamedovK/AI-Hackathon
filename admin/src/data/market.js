import { displayName, uzbekNumber } from './uzbek.js'

export const merchantTypes = ['Company', 'Retail chain', 'Market', 'Local shop']
export const units = ['kg', 'l', 'item']
export const money = uzbekNumber({ maximumFractionDigits: 0 })
export const asMoney = (value) => `${money.format(value)} so‘m`
export const unitPrice = (observation) => observation.price / observation.quantity

export function normalizeName(value) {
  return value.normalize('NFKC').replace(/[‘’ʻʼ]/gu, "'").trim().replace(/\s+/gu, ' ').toLowerCase()
}

const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const shortMonths = ['yan', 'fev', 'mart', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sent', 'okt', 'noy', 'dek']

export function dateLabel(value, { month = 'short', year, hour } = {}) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  const monthName = (month === 'long' ? months : shortMonths)[date.getUTCMonth()]
  const day = `${date.getUTCDate()}-${monthName}`
  const fullDate = year ? `${date.getUTCFullYear()}-yil ${day}` : day
  const pad = (part) => String(part).padStart(2, '0')
  return hour ? `${fullDate}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}` : fullDate
}

export function latestOffers(db) {
  const merchants = new Set(db.merchants.filter(({ active }) => active).map(({ id }) => id))
  const products = new Set(db.products.filter(({ active }) => active).map(({ id }) => id))
  const listingSellers = new Map(db.products.filter(({ linked }) => linked).map(({ id, merchantId }) => [id, merchantId]))
  // The API omits out-of-stock listings from currentOffers. Keep imported prices for independently tracked sellers.
  const monitored = db.observations.filter(({ productId, merchantId }) => listingSellers.get(productId) !== merchantId)
  return [...offerHistories([...monitored, ...db.currentOffers]).values()].map((history) => history.at(-1))
    .filter(({ merchantId, productId }) => merchants.has(merchantId) && products.has(productId))
    .sort((a, b) => b.date.localeCompare(a.date) || a.productId.localeCompare(b.productId))
}

function offerHistories(observations) {
  const groups = new Map()
  for (const offer of observations) {
    const key = `${offer.productId}:${offer.merchantId}`
    const group = groups.get(key) ?? []
    group.push(offer)
    groups.set(key, group)
  }
  for (const history of groups.values()) history.sort((a, b) => a.date.localeCompare(b.date))
  return groups
}

export function detectAlerts(db) {
  const products = new Map(db.products.filter((product) => product.active).map((product) => [product.id, product]))
  const merchants = new Map(db.merchants.filter((merchant) => merchant.active).map((merchant) => [merchant.id, merchant]))
  const alerts = []
  for (const history of offerHistories(db.observations).values()) {
    for (let index = 1; index < history.length; index++) {
      const previous = history[index - 1]
      const current = history[index]
      const product = products.get(current.productId)
      const merchant = merchants.get(current.merchantId)
      if (!product || !merchant) continue
      const previousPrice = unitPrice(previous)
      const ratio = unitPrice(current) / previousPrice
      if (previousPrice <= 0 || ratio < 1.12) continue
      const change = (ratio - 1) * 100
      alerts.push({ id: current.id, product, merchant, current, previous, change, status: db.reviews[current.id] ?? 'Open' })
    }
  }
  return alerts.sort((a, b) => b.current.date.localeCompare(a.current.date) || b.change - a.change)
}

export function productObservations(db, productId) {
  const group = db.productGroups?.find(({ listingIds }) => listingIds.includes(productId))
  const ids = new Set(group?.listingIds ?? [productId])
  const daily = new Map()
  for (const row of db.observations) {
    if (!ids.has(row.productId)) continue
    const key = JSON.stringify([row.merchantId, row.date])
    if (!daily.has(key) || unitPrice(row) < unitPrice(daily.get(key))) daily.set(key, row)
  }
  return [...daily.values()]
}

export function chartSeries(db, productId, range, merchantId = '') {
  const observations = productObservations(db, productId)
  if (!observations.length) return []
  const latest = observations.reduce((max, item) => item.date > max ? item.date : max, observations[0].date)
  const start = new Date(latest)
  start.setUTCDate(start.getUTCDate() - range + 1)
  const min = start.toISOString().slice(0, 10)
  // Compare the same canonical product and unit across locations.
  return db.merchants.filter((merchant) => merchant.active && (!merchantId || merchant.id === merchantId))
    .map((merchant) => ({
      id: merchant.id,
      name: displayName(merchant),
      points: observations.filter((item) => item.merchantId === merchant.id && item.date >= min)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((item) => ({ date: item.date, value: unitPrice(item) })),
    })).filter(({ points }) => points.length)
}

export function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
}
