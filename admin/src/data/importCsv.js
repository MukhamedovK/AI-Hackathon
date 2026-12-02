import { displayName } from './uzbek.js'
import { normalizeName, validDate } from './market.js'

export const sampleCsv = 'merchant,product,price,quantity,date\nChorsu bozori,Kartoshka,7600,1,2026-12-03\nGreen Basket,Sut,12900,1,2026-12-03\nMahalla minimarketi,Noma’lum guruch,15000,1,2026-12-03'

function parseCsv(source) {
  const records = []
  let row = []
  let cell = ''
  let quoted = false
  let closedQuote = false
  const input = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let index = 0; index <= input.length; index++) {
    const character = input[index] ?? '\n'
    if (quoted) {
      if (character !== '"') cell += character
      else if (input[index + 1] === '"') {
        cell += '"'
        index++
      } else {
        quoted = false
        closedQuote = true
      }
    } else if (character === ',' || character === '\n') {
      row.push(cell.trim())
      cell = ''
      closedQuote = false
      if (character === '\n') {
        if (row.some(Boolean)) records.push(row)
        row = []
      }
    } else if (character === '"' && cell === '' && !closedQuote) quoted = true
    else if (character === '"' || closedQuote) throw new Error('CSV faylidagi qo‘shtirnoqlarni tekshiring.')
    else cell += character
  }
  if (quoted) throw new Error('CSV maydonlaridan biridagi qo‘shtirnoq yopilmagan.')
  return records
}

export function previewCsv(db, source) {
  if (!source.trim() || source.length > 300_000) throw new Error('300 000 belgidan oshmaydigan CSV matnini kiriting.')
  const [header, ...rows] = parseCsv(source)
  const required = ['merchant', 'product', 'price', 'quantity', 'date']
  const columns = header?.map(normalizeName) ?? []
  if (required.some((column) => !columns.includes(column)) || new Set(columns).size !== columns.length) {
    throw new Error('CSV ustunlari: merchant, product, price, quantity va date.')
  }
  if (!rows.length || rows.length > 500) throw new Error('1 tadan 500 tagacha qator kiriting.')

  const merchants = new Map(db.merchants.filter(({ active }) => active).flatMap((item) => [item.name, displayName(item)].map((name) => [normalizeName(name), item])))
  const products = new Map(db.products.filter(({ active }) => active).flatMap((item) => [item.name, displayName(item)].map((name) => [normalizeName(name), item])))
  const seen = new Set()

  return rows.map((fields, index) => {
    const value = Object.fromEntries(columns.map((column, position) => [column, fields[position] ?? '']))
    const merchant = merchants.get(normalizeName(value.merchant))
    const product = products.get(normalizeName(value.product))
    const price = /^\d+$/.test(value.price) ? Number(value.price) : 0
    const quantity = /^\d+(\.\d+)?$/.test(value.quantity) ? Number(value.quantity) : 0
    const errors = []
    if (fields.length !== columns.length) errors.push('Ustunlar soni sarlavhaga mos kelmadi.')
    if (!merchant) errors.push('Ro‘yxatdagi faol sotuvchini tanlang.')
    if (!product) errors.push('Katalogdagi faol mahsulotni tanlang.')
    if (!Number.isSafeInteger(price) || price <= 0) errors.push('Narxni so‘mda musbat butun son sifatida kiriting.')
    if (!Number.isFinite(quantity) || quantity < 0.001) errors.push('Miqdor kamida 0,001 bo‘lishi kerak. CSV faylida kasrni nuqta bilan yozing.')
    if (!validDate(value.date)) errors.push('Haqiqiy sanani YYYY-MM-DD formatida kiriting.')
    const key = `${merchant?.id}:${product?.id}:${value.date}`
    if (!errors.length && seen.has(key)) errors.push('Bu sotuvchi, mahsulot va sana faylda takrorlangan.')
    if (!errors.length) seen.add(key)
    return {
      row: index + 1, merchantName: value.merchant, productName: value.product, price, quantity, date: value.date,
      merchantId: merchant?.id, productId: product?.id, errors,
    }
  })
}
