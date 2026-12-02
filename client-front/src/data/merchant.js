import { number, searchText, unit } from './catalog.js'
import demoAreas from './demo-areas.json' with { type: 'json' }

export const units = ['item', 'kg', 'l']
const maxQuantity = 1_000_000
const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ')
const rounded = (quantity) => Math.round(quantity * 1000) / 1000

function text(value, label, max) {
  const result = clean(value)
  if (result.length < 2 || result.length > max) throw new Error(`${label} 2–${max} ta belgidan iborat bo‘lishi kerak.`)
  return result
}

function numeric(value) {
  const input = String(value ?? '').trim().replace(',', '.')
  return /^\d+(\.\d{1,3})?$/.test(input) ? Number(input) : NaN
}

function rating(value, optional = false) {
  if (optional && !clean(value)) return null
  const score = numeric(value)
  if (!(score >= 0 && score <= 5) || Math.abs(score * 10 - Math.round(score * 10)) > 0.00001) {
    throw new Error('Reyting 0 dan 5 gacha, ko‘pi bilan bitta kasr xonasi bilan kiritiladi.')
  }
  return score
}

export function validateCompany(input) {
  const company_name = text(input.company_name, 'Kompaniya nomi', 100)
  const email = String(input.email ?? '').trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('To‘g‘ri elektron pochta manzilini kiriting.')
  }
  return { company_name, email, rating: rating(input.rating) }
}

export function startMerchant(profile) {
  return { profile: validateCompany(profile), products: [], branches: [], balances: [], sales: [] }
}

function ensureDistinct(records, name, currentId) {
  if (records.some((item) => item.id !== currentId && searchText(item.name) === searchText(name))) {
    throw new Error('Bu nom allaqachon ishlatilgan.')
  }
}

function addBranch(workspace, data) {
  const name = text(data.name, 'Filial nomi', 100)
  ensureDistinct(workspace.branches, name)
  workspace.branches.push({
    id: crypto.randomUUID(),
    name,
    region: text(data.region, 'Hudud', 100),
    address: text(data.address, 'Manzil', 180),
  })
}

function saveProduct(workspace, data, categories) {
  const original = data.id ? workspace.products.find(({ id }) => id === data.id) : null
  if (data.id && !original) throw new Error('Mahsulot topilmadi.')
  const name = text(data.name, 'Mahsulot nomi', 100)
  ensureDistinct(workspace.products, name, data.id)
  if (!categories.some(({ id }) => id === data.categoryId)) throw new Error('Mahsulot toifasini tanlang.')
  if (!demoAreas.some(({ code }) => code === data.area)) throw new Error('Hududni tanlang.')
  if (!units.includes(data.unit)) throw new Error('O‘lchov birligini tanlang.')
  if (original && original.unit !== data.unit && [...workspace.balances, ...workspace.sales].some(({ productId }) => productId === original.id)) {
    throw new Error('Qoldig‘i yoki sotuv tarixi bor mahsulotning o‘lchov birligini o‘zgartirib bo‘lmaydi.')
  }
  const priceUzs = numeric(data.priceUzs)
  if (!Number.isSafeInteger(priceUzs) || priceUzs < 1 || priceUzs > 1_000_000_000) {
    throw new Error('Birlik narxini so‘mda musbat butun son sifatida kiriting.')
  }
  const product = { name, categoryId: data.categoryId, areaCode: data.area, unit: data.unit, priceUzs, rating: rating(data.rating, true) }
  if (original) Object.assign(original, product)
  else workspace.products.push({ ...product, id: crypto.randomUUID() })
}

function changeInventory(workspace, data, kind) {
  const product = workspace.products.find(({ id }) => id === data.productId)
  const branch = workspace.branches.find(({ id }) => id === data.branchId)
  if (!product || !branch) throw new Error('Mahsulot va filialni tanlang.')
  const quantity = numeric(data.quantity)
  const minimum = kind === 'sale' ? 0.001 : 0
  if (!(quantity >= minimum && quantity <= maxQuantity) || (product.unit === 'item' && !Number.isInteger(quantity))) {
    throw new Error('Miqdorni tekshiring. Donadagi mahsulotlar uchun butun son kiriting.')
  }

  let balance = workspace.balances.find(({ productId, branchId }) => productId === product.id && branchId === branch.id)
  const before = balance?.quantity ?? 0
  if (kind === 'sale' && quantity > before) throw new Error('Sotuv miqdori shu filialdagi qoldiqdan oshmasligi kerak.')

  if (!balance) {
    balance = { productId: product.id, branchId: branch.id, quantity: 0 }
    workspace.balances.push(balance)
  }
  // Update the balance and append the sale in a single JSON snapshot write.
  balance.quantity = kind === 'sale' ? rounded(before - quantity) : quantity
  if (kind === 'sale') {
    workspace.sales.unshift({
      id: crypto.randomUUID(), productId: product.id, branchId: branch.id, quantity,
      unit: product.unit, priceUzs: product.priceUzs, createdAt: new Date().toISOString(),
    })
  }
}

export function applyMerchantChange(current, kind, data, categories = []) {
  const next = structuredClone(current)
  if (kind === 'branch') addBranch(next, data)
  else if (kind === 'product') saveProduct(next, data, categories)
  else if (kind === 'stock' || kind === 'sale') changeInventory(next, data, kind)
  else throw new Error('Bu amalni bajarib bo‘lmaydi.')
  return next
}

export function quantityLabel(records, products) {
  const totals = new Map()
  for (const row of records) {
    const measure = row.unit ?? products.find(({ id }) => id === row.productId)?.unit
    if (measure && row.quantity > 0) totals.set(measure, (totals.get(measure) ?? 0) + row.quantity)
  }
  return units.filter((measure) => totals.has(measure))
    .map((measure) => `${number(totals.get(measure), 3)} ${unit(measure)}`).join(' · ')
}

export function totalFor(records, productId) {
  return rounded(records.filter((record) => record.productId === productId).reduce((sum, { quantity }) => sum + quantity, 0))
}
