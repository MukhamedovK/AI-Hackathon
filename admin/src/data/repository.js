import axios from 'axios'
import { trackRequests } from './requestActivity.js'
import { branchObservationSeries } from './branchCharts.js'

const tokenKey = 'marketwatch-api-session'
const client = axios.create({
  baseURL: import.meta.env.API_URL,
  withCredentials: true,
  timeout: 12000,
  headers: { 'Accept-Language': 'uz-Latn-UZ' },
})

trackRequests(client)
client.interceptors.request.use((config) => {
  const token = localStorage.getItem(tokenKey)
  if (token) config.headers.set('Authorization', 'Bearer ' + token)
  return config
})

function subject(token) {
  try {
    const payload = token?.split('.')[1]
    return payload && JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))).sub
  } catch {
    return undefined
  }
}

let renewal
client.interceptors.response.use(undefined, async (error) => {
  const request = error.config
  if (error.response?.status !== 401 || !request || request.sessionRetry
    || (request.url?.startsWith('/auth/') && request.url !== '/auth/me')) throw error

  const failedToken = request.headers.get('Authorization')?.replace(/^Bearer /i, '')
  const current = localStorage.getItem(tokenKey)
  const adminId = subject(failedToken)
  if (!adminId || subject(current) !== adminId) throw error
  if (current === failedToken) {
    try {
      renewal ??= client.post('/auth/refresh').then(({ data }) => data)
        .finally(() => { renewal = undefined })
      const data = await renewal
      if (!data.token || data.user?.role !== 'admin' || data.user.id !== adminId
        || subject(localStorage.getItem(tokenKey)) !== adminId) throw error
      localStorage.setItem(tokenKey, data.token)
    } catch {
      throw error
    }
  }
  return client.request({ ...request, sessionRetry: true })
})

export function clearAdminSession() {
  localStorage.removeItem(tokenKey)
}

export async function restoreAdminSession(signal) {
  const token = localStorage.getItem(tokenKey)
  if (!token) return false
  try {
    const { data } = await client.get('/auth/me', { signal })
    if (data.user?.role === 'admin') return true
  } catch (error) {
    if (![401, 403].includes(error.response?.status)) throw error
  }
  if (localStorage.getItem(tokenKey) === token) clearAdminSession()
  return false
}

export async function signIn(phoneNumber, password) {
  const { data } = await client.post('/auth/login', { phoneNumber, password })
  if (!data.token || data.user?.role !== 'admin') {
    await client.post('/auth/logout')
    throw new Error('Administrator hisobi talab qilinadi.')
  }
  localStorage.setItem(tokenKey, data.token)
}

export async function signOut() {
  try {
    await client.post('/auth/logout')
  } finally {
    clearAdminSession()
  }
}

export const companyRequests = {
  list: async (offset, signal) => (await client.get('/admin/companies/requests', { params: { limit: 20, offset }, signal })).data,
  decide: async (id, approved) => client.patch('/admin/companies/requests/' + encodeURIComponent(id), { approved }),
}

export function apiError(error) {
  const status = error.response?.status ?? 0
  if (!axios.isAxiosError(error)) return { message: error.message || 'Amal bajarilmadi.', status }
  const serverMessage = error.response?.data?.details?.[0]?.message ?? error.response?.data?.error
  const message = status === 401 ? 'Kirish uchun telefon raqami va parolni tekshiring.'
    : status === 403 ? 'Bu amal uchun ruxsat yo‘q.'
      : status >= 400 && status < 500 && serverMessage
        ? serverMessage
        : 'Server so‘rovni bajara olmadi.'
  return { message, status }
}

function isCompetitionSignal(row) {
  return Array.isArray(row?.branches) && row.branches.length > 0
    && row.branches.every((branch) => typeof branch?.id === 'string')
    && ['review', 'local-increase', 'insufficient'].includes(row.status)
    && (row.status !== 'review' || (Array.isArray(row.localSellers) && row.localSellers.length > 0))
    && (row.status !== 'local-increase' || (Array.isArray(row.localIncreases)
      && row.localIncreases.length > 0 && row.localIncreases.every((seller) => typeof seller?.name === 'string')))
}

function snapshot({ data }) {
  if (data?.version !== 1 || !['merchants', 'categories', 'products', 'observations', 'currentOffers', 'imports']
    .every((key) => Array.isArray(data[key]))
    || !data.reviews || typeof data.reviews !== 'object' || Array.isArray(data.reviews)) {
    throw new Error('API javobi panel kutgan formatga mos kelmadi.')
  }
  return data
}

let branchFeeds
function chartFeedKinds() {
  branchFeeds ??= client.get('/openapi.json').then(({ data }) =>
    data.paths?.['/admin/feed']?.get?.parameters?.find(({ name }) => name === 'kind')?.schema?.enum ?? [],
  ).catch((error) => {
    branchFeeds = undefined
    throw error
  })
  return branchFeeds
}

async function legacyBranchCharts(product, signal) {
  const read = async (params) => (await client.get('/admin/feed', { params, signal })).data
  const options = read({ kind: 'branch-options', product })
  const history = async () => {
    const rows = []
    let offset = 0
    do {
      const page = await read({ kind: 'branch-prices', group: product, offset, limit: 50 })
      rows.push(...page.rows)
      offset = page.nextOffset
    } while (offset != null)
    return rows
  }
  const [{ rows: branches }, observations] = await Promise.all([options, history()])
  return { rows: branchObservationSeries(branches, observations), nextOffset: null }
}

const collections = { merchant: 'merchants', product: 'products', category: 'categories' }
export const repository = {
  load: async () => snapshot(await client.get('/admin/snapshot', { params: { compact: 1 } })),
  feed: async (params, signal) => {
    if (params.kind === 'branch-directory') {
      const kinds = await chartFeedKinds()
      if (!kinds.includes('branch-directory') || !kinds.includes('branch-chart')) {
        return { rows: [], nextOffset: null, legacy: true }
      }
    }
    if (params.kind === 'branch-legacy') return legacyBranchCharts(params.product, signal)
    if (params.kind === 'product-price-history' && !(await chartFeedKinds()).includes(params.kind)) {
      return { rows: [], nextOffset: null, legacy: true }
    }
    const { data } = await client.get('/admin/feed', { params, signal })
    // Older backends may return ordinary price rows for an unknown feed kind.
    if (params.kind === 'competition-signals' && (!Array.isArray(data?.rows) || !data.rows.every(isCompetitionSignal))) {
      throw new Error('Server raqobat signallari uchun mos javob qaytarmadi.')
    }
    if (params.kind === 'branch-chart' && (!Array.isArray(data?.rows) || !data.rows.every((row) =>
      Array.isArray(row?.points) && row.points.every((point) =>
        typeof point?.date === 'string' && Number.isFinite(Date.parse(point.date)) && Number.isFinite(point.price))))) {
      throw new Error('Server filial grafiklari uchun mos javob qaytarmadi.')
    }
    if (params.kind === 'branch-directory' && (!Array.isArray(data?.rows) || !data.rows.every((row) =>
      typeof row?.id === 'string' && typeof row.name === 'string' && typeof row.company === 'string'))) {
      throw new Error('Server filiallar ro‘yxati uchun mos javob qaytarmadi.')
    }
    if (params.kind === 'product-price-history' && (!Array.isArray(data?.rows) || !data.rows.every((point) =>
      Number.isFinite(Date.parse(point?.observedAt)) && Number.isFinite(point.price)))) {
      throw new Error('Mahsulot narxlari tarixi yuklanmadi.')
    }
    return data
  },
  scanMarketGuard: async (params) => (await client.post('/admin/marketguard/analyze', params, { timeout: 38_000 })).data,
  reviewAlert: async ({ id, status }) => {
    const { data } = await client.patch('/admin/alerts/' + encodeURIComponent(id) + '?compact=1', { status })
    return data.alert ?? { id, status }
  },
  commit: async ({ action, payload }) => {
    if (action === 'publish') return snapshot(await client.post('/admin/imports/publish?compact=1', payload))
    const collection = collections[action]
    if (!collection) throw new Error('Bu amalni bajarib bo‘lmaydi.')
    const path = '/admin/' + collection
    const { id, ...fields } = payload
    return snapshot(id ? await client.patch(path + '/' + encodeURIComponent(id) + '?compact=1', fields) : await client.post(path + '?compact=1', fields))
  },
  preview: async (input) => (await client.post('/admin/imports/preview', input)).data.rows,
}
