const statuses = {
  All: 'Barchasi', Active: 'Faol', Archived: 'Arxivlangan', Open: 'Ochiq',
  Investigating: 'Tekshirilmoqda', Closed: 'Yopilgan', Ready: 'Tayyor', 'Needs review': 'Tekshirish kerak',
}
const types = { Company: 'Kompaniya', 'Retail chain': 'Savdo tarmog‘i', Market: 'Bozor', 'Local shop': 'Mahalla do‘koni' }
const regions = { Tashkent: 'Toshkent', Samarkand: 'Samarqand' }
const sources = { 'Merchant listing': 'Sotuvchi taklifi' }

export const displayName = (record) => record?.name ?? ''

export const statusLabel = (value) => statuses[value] ?? value
export const typeLabel = (value) => types[value] ?? value
export const regionLabel = (value) => regions[value] ?? value
export const sourceLabel = (value) => sources[value] ?? value
export const unitLabel = (value) => value === 'item' ? 'dona' : value
export function localizeValidation({ target }) {
  const { validity } = target
  if (validity.valueMissing) target.setCustomValidity('Bu maydonni to‘ldiring.')
  else if (validity.typeMismatch) target.setCustomValidity('To‘g‘ri elektron pochta manzilini kiriting.')
  else if (validity.tooShort) target.setCustomValidity('Qiymat juda qisqa.')
  else if (!validity.customError) target.setCustomValidity('Kiritilgan qiymatni tekshiring.')
}

export function clearValidationMessage({ target }) {
  target.setCustomValidity?.('')
}

// Some browser ICU builds lack Uzbek locale data. Keep the output stable.
export function uzbekNumber(options) {
  const formatter = new Intl.NumberFormat('en-US', options)
  return { format: (value) => formatter.format(value).replaceAll(',', '\u00a0').replace('.', ',') }
}

export const decimal = uzbekNumber({ maximumFractionDigits: 3 })
export const tenth = uzbekNumber({ minimumFractionDigits: 1, maximumFractionDigits: 1 })
