import axios from 'axios'
import { catalogIndex } from './catalog.js'
import { normalizePhone, validateIdentity } from './identity.js'
import { trackRequests } from './requestActivity.js'

const tokenKey = 'marketwatch-customer-api-token'

const api = axios.create({
  baseURL: import.meta.env.API_URL,
  withCredentials: true,
  timeout: 12000,
  headers: { 'Accept-Language': 'uz-Latn-UZ' },
})
trackRequests(api)
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(tokenKey)
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

function requireAccount(user) {
  if (!user || !['customer', 'merchant'].includes(user.role) || !user.id || !user.phoneNumber) {
    throw new Error('Xaridor yoki sotuvchi hisobi talab qilinadi.')
  }
  return user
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
  return { name: fields.companyName, email: fields.companyEmail }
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
  async list(offset, signal) {
    return (await api.get('/products', { params: { limit: 20, offset }, signal })).data
  },
  async choices(signal) {
    const [categories, workspace] = await Promise.all([
      api.get('/categories', { signal }),
      api.get('/merchants/me/workspace?compact=1', { signal }),
    ])
    return { categories: categories.data.categories, branches: workspaceSnapshot(workspace).branches }
  },
  async createCategory(name) {
    return (await api.post('/categories', { name })).data.category
  },
  async save(fields, id) {
    const { name, category, branch, description, price, stock, discount, unit } = fields
    // Existing ratings are preserved. New listings remain unrated until there is a rating record.
    const product = { name, category, branch, description, price: Number(price) }
    if (stock !== undefined) product.stock = Number(stock)
    if (!id) product.unit = unit
    if (discount !== '') product.discount = Number(discount)
    else if (id) product.discount = null
    const response = id
      ? await api.patch(`/products/${encodeURIComponent(id)}`, product)
      : await api.post('/products', product)
    return response.data.product
  },
  async comments(id, offset, signal) {
    return (await api.get(`/products/${encodeURIComponent(id)}/comments`, { params: { limit: 20, offset }, signal })).data
  },
}

export function companyError(error) {
  return error.response?.data?.details?.[0]?.message ?? error.response?.data?.error ?? messageFor(error)
}

function workspaceSnapshot({ data }) {
  if (!['areas', 'categories', 'products', 'branches', 'balances', 'sales'].every((key) => Array.isArray(data?.[key]))) {
    throw new Error('Server qaytargan sotuvchi paneli ma’lumotlari formati mos kelmadi.')
  }
  return data
}

export const repository = {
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
    return acceptSession((await api.post('/auth/login', validateIdentity(credentials, false))).data)
  },
  async logout() {
    try {
      if (sessionStorage.getItem(tokenKey)) await api.post('/auth/logout')
    } finally {
      sessionStorage.removeItem(tokenKey)
    }
  },
  async catalog(params, signal) {
    const { data } = await api.get('/customer/catalog', { params, signal })
    if (!['areas', 'categories', 'products', 'merchants', 'observations', 'currentOffers'].every((key) => Array.isArray(data?.[key]))) {
      throw new Error('Server qaytargan katalog formati mos kelmadi.')
    }
    if (params?.limit && data.nextOffset !== null && !Number.isSafeInteger(data.nextOffset)) {
      throw new Error('Server katalogni sahifalashni qo‘llamayapti.')
    }
    if (params?.productId && data.products.length && !data.products.some(({ id }) => id === params.productId)) {
      throw new Error('Server so‘ralgan mahsulotni qaytarmadi.')
    }
    return data
  },
  async recommendations(position, signal) {
    const params = position ? { lat: position.latitude, lng: position.longitude } : undefined
    const { data } = await api.get('/customer/recommendations', { params, signal })
    const products = data.catalog ? catalogIndex(data.catalog) : []
    const byListing = new Map(products.flatMap((product) => product.listingIds.map((id) => [id, product])))
    return [...new Set(data.recommendations.map(({ productId }) => byListing.get(productId)).filter(Boolean))].slice(0, 2)
  },
  async recordProductOpen(productId) {
    await api.post(`/customer/products/${encodeURIComponent(productId)}/open`)
  },
  async listBranchReviews(productId, branchId, offset = 0, signal) {
    const { data } = await api.get(
      `/customer/products/${encodeURIComponent(productId)}/branches/${encodeURIComponent(branchId)}/reviews`,
      { params: { limit: 20, offset }, signal },
    )
    return data
  },
  async createBranchReview(productId, branchId, payload) {
    const { data } = await api.post(
      `/customer/products/${encodeURIComponent(productId)}/branches/${encodeURIComponent(branchId)}/reviews`,
      payload,
    )
    return data
  },
  async deleteBranchReview(productId, branchId, reviewId) {
    const { data } = await api.delete(
      `/customer/products/${encodeURIComponent(productId)}/branches/${encodeURIComponent(branchId)}/reviews/${encodeURIComponent(reviewId)}`,
    )
    return data
  },
  async merchantWorkspace() {
    return workspaceSnapshot(await api.get('/merchants/me/workspace?compact=1'))
  },
  async sales(offset, signal) {
    return (await api.get('/merchants/me/sales', { params: { limit: 20, offset }, signal })).data
  },
  async changeMerchant({ kind, data }) {
    const base = '/merchants/me'
    if (kind === 'branch') {
      const { id, name, area, address, coordinates } = data
      try {
        const fields = { name, area, address, coordinates }
        const response = id
          ? await api.patch(base + '/branches/' + encodeURIComponent(id) + '?compact=1', fields)
          : await api.post(base + '/branches?compact=1', fields)
        return workspaceSnapshot(response)
      } catch (error) {
        if (error.response?.status === 409) throw new Error('Bu nomdagi filial kompaniyada mavjud.', { cause: error })
        throw error
      }
    }
    const { productId, branchId, requestId } = data
    const input = String(data.quantity ?? '').trim().replace(',', '.')
    if (!/^\d+(\.\d{1,3})?$/.test(input)) throw new Error('Miqdorni to‘g‘ri kiriting.')
    const fields = { productId, branchId, quantity: Number(input) }
    if (kind === 'stock') return workspaceSnapshot(await api.put(base + '/inventory?compact=1', fields))
    if (kind === 'sale') {
      try {
        return workspaceSnapshot(await api.post(base + '/sales?compact=1', { ...fields, requestId }))
      } catch (error) {
        if (error.response?.data?.error === 'There is not enough stock at this branch.') {
          throw new Error('Sotuv miqdori filialdagi qoldiqdan oshmasligi kerak.', { cause: error })
        }
        throw error
      }
    }
    throw new Error('Bu amalni bajarib bo‘lmaydi.')
  },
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
