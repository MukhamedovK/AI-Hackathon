import axios from 'axios'
import demo from './demo.json' with { type: 'json' }
import { hashPassword, normalizePhone, validateIdentity, verifyPassword } from './identity.js'
import { applyMerchantChange, startMerchant } from './merchant.js'

export const mode = import.meta.env?.VITE_DATA_MODE === 'api' ? 'api' : 'local'
const dbKey = 'marketwatch-customer-db-v1'
const sessionKey = 'marketwatch-customer-session'
const tokenKey = 'marketwatch-customer-api-token'
const productOpenCooldownMs = 30 * 60 * 1000

function readDatabase() {
  const value = localStorage.getItem(dbKey)
  if (!value) return { version: demo.version, customers: structuredClone(demo.customers) }
  let data
  try {
    data = JSON.parse(value)
  } catch {
    throw new Error('Brauzerda saqlangan demo ma’lumotlarni o‘qib bo‘lmadi.')
  }
  if (data.version !== demo.version || !Array.isArray(data.customers)) {
    throw new Error('Brauzerda saqlangan demo ma’lumotlar formati mos kelmadi.')
  }
  return data
}

function updateDatabase(update) {
  const commit = () => {
    const db = readDatabase()
    const result = update(db)
    localStorage.setItem(dbKey, JSON.stringify(db))
    return result
  }
  // Serialize the read–modify–write cycle across tabs when Web Locks is available.
  return globalThis.navigator?.locks ? navigator.locks.request(dbKey, commit) : commit()
}
const currentCustomer = (data) => data.customers.find(({ id }) => id === sessionStorage.getItem(sessionKey))
const accountView = ({ id, firstName, lastName, phoneNumber, favoriteIds = [], role = 'customer', merchant, merchantProfile }) =>
  ({ id, firstName, lastName, phoneNumber, favoriteIds, role, merchantProfile: merchant?.profile ?? merchantProfile ?? null })

function merchantRecord(db) {
  const account = currentCustomer(db)
  if (account?.role !== 'merchant' || !account.merchant) throw new Error('Sotuvchi hisobi talab qilinadi.')
  return account
}

const localWorkspace = (merchant) => ({ ...merchant, categories: demo.catalog.categories })

function beginLocalSession(customer) {
  sessionStorage.setItem(sessionKey, customer.id)
  return accountView(customer)
}

const local = {
  async restore() {
    const customer = currentCustomer(readDatabase())
    if (!customer) sessionStorage.removeItem(sessionKey)
    return customer ? accountView(customer) : null
  },
  async register({ password, ...identity }) {
    const checkDuplicate = (db) => {
      if (db.customers.some(({ phoneNumber }) => phoneNumber === identity.phoneNumber)) {
        throw new Error('Bu telefon raqami allaqachon ro‘yxatdan o‘tgan.')
      }
    }
    checkDuplicate(readDatabase())
    const passwordHash = await hashPassword(password)
    const customer = await updateDatabase((db) => {
      checkDuplicate(db)
      const account = { ...identity, passwordHash, id: crypto.randomUUID(), role: 'customer', favoriteIds: [] }
      db.customers.push(account)
      return account
    })
    return beginLocalSession(customer)
  },
  async login({ phoneNumber, password }) {
    const customer = readDatabase().customers.find((item) => item.phoneNumber === phoneNumber)
    if (!customer || !await verifyPassword(password, customer.passwordHash)) {
      throw new Error('Telefon raqami yoki parol noto‘g‘ri.')
    }
    return beginLocalSession(customer)
  },
  async logout() { sessionStorage.removeItem(sessionKey) },
  async catalog() { return structuredClone(demo.catalog) },
  async recommendations() {
    const openedProducts = readDatabase().productOpens ?? {}
    const available = new Set(demo.catalog.observations.map(({ productId }) => productId))
    return Object.entries(openedProducts)
      .filter(([productId]) => available.has(productId))
      .map(([productId, { count }]) => ({ productId, viewCount: count }))
      .sort((a, b) => b.viewCount - a.viewCount || a.productId.localeCompare(b.productId))
      .slice(0, 6)
  },
  async recordProductOpen(productId) {
    return updateDatabase((db) => {
      const customer = currentCustomer(db)
      if (!customer || (customer.role ?? 'customer') !== 'customer'
        || !demo.catalog.products.some(({ id }) => id === productId)) return

      const opens = (db.productOpens ??= {})
      const product = (opens[productId] ??= { count: 0, customers: {} })
      const now = Date.now()
      const previous = product.customers[customer.id]
      if (previous !== undefined && now - previous < productOpenCooldownMs) return
      product.customers[customer.id] = now
      product.count++
    })
  },
  async enrollMerchant(profile) {
    return updateDatabase((db) => {
      const account = currentCustomer(db)
      if (!account) throw new Error('Davom etish uchun qayta kiring.')
      if (account.merchant) throw new Error('Sotuvchi profilingiz allaqachon mavjud.')
      account.merchant = startMerchant(profile)
      account.role = 'merchant'
      return accountView(account)
    })
  },
  async merchantWorkspace() {
    return localWorkspace(merchantRecord(readDatabase()).merchant)
  },
  async changeMerchant({ kind, data }) {
    return updateDatabase((db) => {
      const account = merchantRecord(db)
      account.merchant = applyMerchantChange(account.merchant, kind, data, demo.catalog.categories)
      return localWorkspace(account.merchant)
    })
  },
  async favorite({ productId, saved }) {
    return updateDatabase((db) => {
      const customer = currentCustomer(db)
      if (!customer) throw new Error('Davom etish uchun qayta kiring.')
      if (!demo.catalog.products.some(({ id }) => id === productId)) throw new Error('Mahsulot topilmadi.')
      const favorites = new Set(customer.favoriteIds)
      if (saved) favorites.add(productId)
      else favorites.delete(productId)
      customer.favoriteIds = [...favorites]
      return customer.favoriteIds
    })
  },
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  withCredentials: true,
  timeout: 12000,
  headers: { 'Accept-Language': 'uz-Latn-UZ' },
})
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(tokenKey)
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

function requireAccount(user) {
  if (!user || !['customer', 'merchant'].includes(user.role) || !user.id || !user.phoneNumber) {
    throw new Error('Xaridor yoki sotuvchi hisobi talab qilinadi.')
  }
  return { ...user, favoriteIds: user.favoriteIds ?? [] }
}

function acceptSession(data) {
  const account = requireAccount(data.user)
  if (!data.token) throw new Error('Server kirish sessiyasini qaytarmadi.')
  sessionStorage.setItem(tokenKey, data.token)
  return account
}

function tokenSubject(token) {
  try {
    const payload = token?.split('.')[1]
    return payload && JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))).sub
  } catch {
    return undefined
  }
}

let refreshRequest
api.interceptors.response.use(undefined, async (error) => {
  const request = error.config
  if (error.response?.status !== 401 || !request || request.sessionRetry
    || (request.url?.startsWith('/auth/') && request.url !== '/auth/me')) throw error

  const failedToken = request.headers.get('Authorization')?.replace(/^Bearer /i, '')
  const currentToken = sessionStorage.getItem(tokenKey)
  const accountId = tokenSubject(failedToken)
  if (!accountId || tokenSubject(currentToken) !== accountId) throw error

  if (currentToken === failedToken) {
    try {
      // The refresh cookie rotates, so concurrent requests share one renewal.
      refreshRequest ??= api.post('/auth/refresh').then(({ data }) => data)
        .finally(() => { refreshRequest = undefined })
      const data = await refreshRequest
      if (data.user?.id !== accountId || tokenSubject(sessionStorage.getItem(tokenKey)) !== accountId) throw error
      acceptSession(data)
    } catch {
      throw error
    }
  }

  return api.request({ ...request, sessionRetry: true })
})

function companyFields(fields) {
  const rawRating = String(fields.companyRating ?? '').trim()
  const company_rating = Number(rawRating.replace(',', '.'))
  if (!rawRating || !Number.isFinite(company_rating) || company_rating < 0 || company_rating > 5) {
    throw new Error('Kompaniya reytingini 0 dan 5 gacha kiriting.')
  }
  return { name: fields.companyName, email: fields.companyEmail, company_rating }
}

export const companyApi = {
  async list() {
    return (await api.get('/companies')).data.companies
  },
  async get(id) {
    return (await api.get(`/companies/${encodeURIComponent(id)}`)).data.company
  },
  async enroll(fields) {
    if (fields.companyChoice === 'join') {
      await api.post(`/companies/${encodeURIComponent(fields.companyId)}/join`)
    } else {
      await api.post('/companies', companyFields(fields))
    }
  },
  async decide(id, userId, approved) {
    const path = `/companies/${encodeURIComponent(id)}/join-requests/${encodeURIComponent(userId)}`
    await (approved ? api.put(path) : api.delete(path))
    return companyApi.get(id)
  },
  async register(fields) {
    const phoneNumber = normalizePhone(fields.phoneNumber)
    const enrollment = fields.companyChoice === 'join'
      ? { companyId: fields.companyId }
      : { company: companyFields(fields) }
    const { data } = await api.post('/auth/register/merchant', { phoneNumber, password: fields.password, ...enrollment })
    return data.user
  },
}

export const merchantProductApi = {
  async list(signal) {
    return (await api.get('/products', { signal })).data.products
  },
  async choices(signal) {
    const [categories, areas] = await Promise.all([
      api.get('/categories', { signal }),
      api.get('/areas', { signal }),
    ])
    return { categories: categories.data.categories, areas: areas.data.areas }
  },
  async createCategory(name) {
    return (await api.post('/categories', { name })).data.category
  },
  async save(fields, id) {
    const { name, category, area, image, description, price, stock, discount, unit } = fields
    // Existing ratings are preserved. New listings remain unrated until there is a rating record.
    const product = { name, category, area, image, description, price: Number(price) }
    if (stock !== undefined) product.stock = Number(stock)
    if (!id) product.unit = unit
    if (discount !== '') product.discount = Number(discount)
    else if (id) product.discount = null
    const response = id
      ? await api.patch(`/products/${encodeURIComponent(id)}`, product)
      : await api.post('/products', product)
    return response.data.product
  },
  async comments(id, signal) {
    return (await api.get(`/products/${encodeURIComponent(id)}/comments`, { signal })).data.comments
  },
}

export function companyError(error) {
  return error.response?.data?.details?.[0]?.message ?? error.response?.data?.error ?? messageFor(error)
}

const remote = {
  async restore() {
    if (!sessionStorage.getItem(tokenKey)) return null
    try {
      const { data } = await api.get('/auth/me')
      return requireAccount(data.user)
    } catch (error) {
      if (error.response?.status !== 401) throw error
      sessionStorage.removeItem(tokenKey)
      return null
    }
  },
  async register(credentials) {
    if (credentials.role === 'merchant') return companyApi.register(credentials)
    const { data } = await api.post('/auth/register/customer', validateIdentity(credentials, true))
    return acceptSession(data)
  },
  async login(credentials) {
    return acceptSession((await api.post('/auth/login', credentials)).data)
  },
  async logout() {
    try {
      if (sessionStorage.getItem(tokenKey)) await api.post('/auth/logout')
    } finally {
      sessionStorage.removeItem(tokenKey)
    }
  },
  async catalog() {
    const { data } = await api.get('/customer/catalog')
    if (!['categories', 'products', 'merchants', 'observations'].every((key) => Array.isArray(data?.[key]))) {
      throw new Error('Server qaytargan katalog formati mos kelmadi.')
    }
    return data
  },
  async recommendations() {
    return (await api.get('/customer/recommendations')).data.recommendations
  },
  async recordProductOpen(productId) {
    await api.post(`/customer/products/${encodeURIComponent(productId)}/open`)
  },
  async enrollMerchant(profile) {
    await companyApi.enroll(profile)
    return requireAccount((await api.get('/auth/me')).data.user)
  },
  async merchantWorkspace() {
    return (await api.get('/merchants/me/workspace')).data
  },
  async changeMerchant({ kind, data }) {
    const base = '/merchants/me'
    if (kind === 'branch') {
      const { name, area, address } = data
      try {
        return (await api.post(base + '/branches', { name, area, address })).data
      } catch (error) {
        if (error.response?.status === 409) throw new Error('Bu nomdagi filial kompaniyada mavjud.', { cause: error })
        throw error
      }
    }
    const { productId, branchId, requestId } = data
    const input = String(data.quantity ?? '').trim().replace(',', '.')
    if (!/^\d+(\.\d{1,3})?$/.test(input)) throw new Error('Miqdorni to‘g‘ri kiriting.')
    const fields = { productId, branchId, quantity: Number(input) }
    if (kind === 'stock') return (await api.put(base + '/inventory', fields)).data
    if (kind === 'sale') {
      try {
        return (await api.post(base + '/sales', { ...fields, requestId })).data
      } catch (error) {
        if (error.response?.data?.error === 'There is not enough stock at this branch.') {
          throw new Error('Sotuv miqdori filialdagi qoldiqdan oshmasligi kerak.', { cause: error })
        }
        throw error
      }
    }
    throw new Error('Bu amalni bajarib bo‘lmaydi.')
  },
  async favorite({ productId, saved }) {
    const { data } = await api.put(`/customer/favorites/${encodeURIComponent(productId)}`, { saved })
    if (!Array.isArray(data?.favoriteIds)) throw new Error('Server saralanganlar ro‘yxatini qaytarmadi.')
    return data.favoriteIds
  },
}
const adapter = mode === 'api' ? remote : local
export const repository = {
  ...adapter,
  login: (credentials) => adapter.login(validateIdentity(credentials, false)),
  register: (credentials) => adapter.register(mode === 'local' ? validateIdentity(credentials, true) : credentials),
}

export function messageFor(error) {
  if (!axios.isAxiosError(error)) return error.message || 'Amal bajarilmadi.'
  if (error.response?.status === 401) {
    sessionStorage.removeItem(tokenKey)
    return 'Telefon raqami yoki parolni tekshiring yoki qayta kiring.'
  }
  if (error.response?.status === 409) return 'Bu telefon raqami allaqachon ro‘yxatdan o‘tgan.'
  return 'Server bilan bog‘lanib bo‘lmadi yoki so‘rov bajarilmadi.'
}
