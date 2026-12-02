const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']

export const number = (value, digits = 0) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value).replaceAll(',', '\u00a0').replace('.', ',')

export const money = (value) => `${number(value)} so‘m`
export const unit = (value) => value === 'item' ? 'dona' : value
export const unitPrice = ({ price, quantity }) => price / quantity
export const searchText = (value) => value.normalize('NFKC').replace(/[‘’ʻʼ]/gu, "'").toLowerCase().trim()
export const dateText = (iso) => {
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) ? `${date.getUTCDate()}-${months[date.getUTCMonth()]}` : '—'
}

export function phoneText(phone) {
  return phone.replace(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/, '+998 $1 $2 $3 $4')
}

export function regionOptions(catalog, merchants = catalog.merchants) {
  return catalog.areas ?? [...new Set(merchants.map(({ region }) => region))]
    .sort()
    .map((region) => ({ code: region, name: region }))
}

export function selectedRegion(regions, value) {
  // URLs from before Area integration stored the display name.
  return regions.find(({ code }) => code === value)
    ?? regions.find(({ name }) => searchText(name) === searchText(value))
    ?? (value ? { code: value, name: value } : null)
}

export function matchesRegion(merchant, region) {
  return !region || (merchant.areaCode ? merchant.areaCode === region.code : searchText(merchant.region) === searchText(region.name))
}

export function catalogIndex(catalog) {
  const { categories, products, merchants, observations, currentOffers } = catalog
  const merchantById = new Map(merchants.map((item) => [item.id, item]))
  const categoryById = new Map(categories.map((item) => [item.id, item.name]))
  const histories = new Map()
  const latest = new Map()
  for (const observation of observations) {
    const merchant = merchantById.get(observation.merchantId)
    if (!merchant || !Number.isFinite(observation.quantity) || observation.quantity <= 0
      || !Number.isFinite(observation.price) || observation.price <= 0) continue
    const offer = { ...observation, merchant, unitPrice: unitPrice(observation) }
    if (!histories.has(offer.productId)) histories.set(offer.productId, [])
    histories.get(offer.productId).push(offer)
    const key = JSON.stringify([offer.productId, offer.merchantId])
    if (!currentOffers && (!latest.has(key) || latest.get(key).date < offer.date)) latest.set(key, offer)
  }
  for (const offer of currentOffers ?? []) {
    const merchant = merchantById.get(offer.merchantId)
    if (!merchant || !Number.isFinite(offer.price) || offer.price < 0
      || !Number.isFinite(offer.quantity) || offer.quantity <= 0) continue
    latest.set(JSON.stringify([offer.productId, offer.merchantId]), { ...offer, merchant, unitPrice: unitPrice(offer) })
  }

  return products.map((product) => ({
    ...product,
    category: categoryById.get(product.categoryId) ?? 'Boshqa',
    offers: [...latest.values()].filter((item) => item.productId === product.id).sort((a, b) => a.unitPrice - b.unitPrice),
    history: (histories.get(product.id) ?? []).sort((a, b) => b.date.localeCompare(a.date)),
  }))
}
