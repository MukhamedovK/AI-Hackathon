const iterations = 600_000
const encoder = new TextEncoder()

export function normalizePhone(value) {
  let phone = String(value ?? '').trim().replace(/[\s()-]/g, '')
  if (/^\d{9}$/.test(phone)) phone = '+998' + phone
  else if (/^998\d{9}$/.test(phone)) phone = '+' + phone
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error('Telefon raqamini xalqaro formatda kiriting, masalan, +998 90 123 45 67.')
  }
  return phone
}

export function validateIdentity(input, register) {
  const phoneNumber = normalizePhone(input.phoneNumber)
  const password = input.password
  if (typeof password !== 'string' || password.length < (register ? 8 : 1) || password.length > 128) {
    throw new Error(register ? 'Parol 8–128 ta belgidan iborat bo‘lishi kerak.' : 'Parolingizni kiriting.')
  }
  if (!register) return { phoneNumber, password }
  const firstName = String(input.firstName ?? '').trim().replace(/\s+/g, ' ')
  const lastName = String(input.lastName ?? '').trim().replace(/\s+/g, ' ')
  if ([firstName, lastName].some((name) => !name || name.length > 60 || !/\p{L}/u.test(name))) {
    throw new Error('Ism va familiyangizni kiriting.')
  }
  return { firstName, lastName, phoneNumber, password }
}

async function derive(password, salt) {
  if (!globalThis.crypto?.subtle) throw new Error('Kirish uchun sahifani localhost yoki HTTPS orqali oching.')
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const buffer = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
}

// Local demo only. Keep server-side credential storage and verification in the future API.
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { salt: btoa(String.fromCharCode(...salt)), digest: await derive(password, salt) }
}

export async function verifyPassword(password, hash) {
  if (!hash?.salt || !hash?.digest) return false
  const salt = Uint8Array.from(atob(hash.salt), (character) => character.charCodeAt(0))
  const actual = await derive(password, salt)
  if (actual.length !== hash.digest.length) return false
  let difference = 0
  for (let index = 0; index < actual.length; index++) difference |= actual.charCodeAt(index) ^ hash.digest.charCodeAt(index)
  return difference === 0
}
