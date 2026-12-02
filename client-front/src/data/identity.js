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
