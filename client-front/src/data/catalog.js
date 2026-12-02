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

export function selectedRegion(regions, value) {
  // URLs from before Area integration stored the display name.
  return regions.find(({ code }) => code === value)
    ?? regions.find(({ name }) => searchText(name) === searchText(value))
    ?? (value ? { code: value, name: value } : null)
}

export function matchesRegion(merchant, region) {
  return !region || (merchant.areaCode ? merchant.areaCode === region.code : searchText(merchant.region) === searchText(region.name))
}

export function distanceKm(from, to) {
  if (!from || !Number.isFinite(to?.latitude) || !Number.isFinite(to?.longitude)) return null
  const radians = (value) => value * Math.PI / 180
  const halfLat = radians(to.latitude - from.latitude) / 2
  const halfLng = radians(to.longitude - from.longitude) / 2
  const arc = Math.sin(halfLat) ** 2 + Math.cos(radians(from.latitude))
    * Math.cos(radians(to.latitude)) * Math.sin(halfLng) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, arc)))
}

export function catalogIndex(catalog) {
  const { categories, products, merchants, currentOffers } = catalog
  const merchantById = new Map(merchants.map((item) => [item.id, item]))
  const categoryById = new Map(categories.map((item) => [item.id, item.name]))
  const groups = new Map()
  const byListing = new Map()
  for (const product of products) {
    const key = JSON.stringify([searchText(product.name).replace(/`/g, "'").replace(/\s+/g, ' '), product.categoryId, product.unit])
    if (!groups.has(key)) groups.set(key, {
      ...product, category: categoryById.get(product.categoryId) ?? 'Boshqa', listingIds: [], offers: [],
    })
    const group = groups.get(key)
    group.listingIds.push(product.id)
    byListing.set(product.id, group)
  }
  for (const offer of currentOffers) {
    const merchant = merchantById.get(offer.merchantId)
    if (!merchant || !Number.isFinite(offer.price) || offer.price < 0
      || !Number.isFinite(offer.quantity) || offer.quantity <= 0) continue
    byListing.get(offer.productId)?.offers.push({ ...offer, merchant, unitPrice: unitPrice(offer) })
  }

  for (const group of groups.values()) {
    group.listingIds.sort()
    group.id = group.listingIds[0]
    group.offers.sort((a, b) => a.unitPrice - b.unitPrice)
    // Multiple listings from one branch use that branch's best available price.
    const byBranch = new Set()
    group.offers = group.offers.filter((offer) => {
      const key = offer.branch?.id ?? offer.merchant.id
      if (byBranch.has(key)) return false
      byBranch.add(key)
      return true
    })
  }
  return [...groups.values()]
}
