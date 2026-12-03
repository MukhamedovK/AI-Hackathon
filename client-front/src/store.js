import { configureStore, createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { messageFor, repository } from './data/repository.js'

function task(name, perform, condition) {
  return createAsyncThunk(name, async (argument, { rejectWithValue }) => {
    try {
      return await perform(argument)
    } catch (error) {
      return rejectWithValue({ message: messageFor(error), status: error.response?.status ?? 0 })
    }
  }, { condition })
}

export const restoreSession = task('customer/restore', repository.restore, (_, { getState }) =>
  getState().customer.session !== 'checking')
export const logout = task('customer/logout', repository.logout)
export const recommendationKey = (position) => JSON.stringify(position ? [position.latitude, position.longitude] : null)

export const loadCatalog = createAsyncThunk('customer/catalog', async ({ key, params, offset = 0 }, { signal, getState, requestId, rejectWithValue }) => {
  const { catalogs } = getState().customer
  try {
    const result = await repository.catalog({ ...params, offset }, signal)
    const previous = offset ? catalogs[key].data : null
    const catalog = previous ? { ...result, mapOffers: result.mapOffers ?? previous.mapOffers } : result
    if (previous) {
      for (const field of ['products', 'currentOffers', 'merchants']) {
        catalog[field] = [...new Map([...previous[field], ...result[field]].map((item) => [item.id, item])).values()]
      }
    }
    return catalog
  } catch (error) {
    if (getState().customer.catalogs[key]?.requestId !== requestId) return
    return rejectWithValue({ message: messageFor(error), status: error.response?.status ?? 0 })
  }
}, {
  condition: ({ key, offset = 0, force = false }, { getState }) => {
    const { user, catalogs } = getState().customer
    const entry = catalogs[key]
    return Boolean(user && !entry?.requestId
      && (force || !entry || (offset > 0 && offset === entry.data?.nextOffset)))
  },
})

export const loadRecommendations = createAsyncThunk('customer/recommendations',
  (position, { signal }) => repository.recommendations(position, signal), {
  condition: (position, { getState }) => {
    const { user, recommendations } = getState().customer
    return Boolean(user && !recommendations[recommendationKey(position)])
  },
})

export const recordProductOpen = (productId) => async (_dispatch, getState) => {
  const user = getState().customer.user
  if (user?.role !== 'customer') return
  try {
    await repository.recordProductOpen(productId)
  } catch {
    // A tracking failure must not interrupt the product page.
    return
  }
}

export const loadMerchant = task('merchant/load', repository.merchantWorkspace, (_, { getState }) => {
  const { user, merchantStatus } = getState().customer
  return user?.role === 'merchant' && user.companyStatus === 'active' && !['loading', 'saving'].includes(merchantStatus)
})
export const changeMerchant = task('merchant/commit', repository.changeMerchant, (_, { getState }) => {
  const { user, merchantStatus } = getState().customer
  return user?.role === 'merchant' && user.companyStatus === 'active' && merchantStatus === 'ready'
})

const initialState = {
  user: null, session: 'idle', authError: '', catalogs: {}, recommendations: {}, catalogFacets: { areas: [], categories: [] },
  merchant: null, merchantStatus: 'idle', merchantError: '', merchantRequest: null,
}

function sessionReady(state, { payload }) {
  if (state.user?.id !== payload?.id) {
    state.catalogs = {}
    state.recommendations = {}
    state.catalogFacets = initialState.catalogFacets
  }
  state.session = 'ready'
  state.user = payload
  state.authError = ''
}

const customer = createSlice({
  name: 'customer',
  initialState,
  reducers: { authenticated: sessionReady },
  extraReducers(builder) {
    builder
      .addCase(restoreSession.pending, (state) => { state.session = 'checking'; state.authError = '' })
      .addCase(restoreSession.fulfilled, sessionReady)
      .addCase(restoreSession.rejected, (state, { payload }) => { state.session = 'error'; state.authError = payload?.message })
      .addCase(logout.fulfilled, () => ({ ...initialState, session: 'ready' }))
      .addCase(logout.rejected, () => ({ ...initialState, session: 'ready' }))
      .addCase(loadCatalog.pending, (state, { meta }) => {
        const { key, offset = 0 } = meta.arg
        const data = offset ? state.catalogs[key]?.data : null
        state.catalogs[key] = { data, requestId: meta.requestId, offset }
      })
      .addCase(loadCatalog.fulfilled, (state, { payload, meta }) => {
        const { key } = meta.arg
        if (state.catalogs[key]?.requestId !== meta.requestId) return
        state.catalogs[key] = { data: payload }
        state.catalogFacets = { areas: payload.areas, categories: payload.categories }
      })
      .addCase(loadCatalog.rejected, (state, { payload, meta }) => {
        const entry = state.catalogs[meta.arg.key]
        if (entry?.requestId !== meta.requestId) return
        entry.requestId = null
        entry.error = payload?.message
      })
      .addCase(loadRecommendations.pending, (state, { meta }) => {
        state.recommendations[recommendationKey(meta.arg)] = { requestId: meta.requestId }
      })
      .addCase(loadRecommendations.fulfilled, (state, { payload, meta }) => {
        const key = recommendationKey(meta.arg)
        if (state.recommendations[key]?.requestId !== meta.requestId) return
        state.recommendations[key] = { data: payload }
      })
      .addCase(loadRecommendations.rejected, (state, { meta }) => {
        const key = recommendationKey(meta.arg)
        if (state.recommendations[key]?.requestId === meta.requestId) delete state.recommendations[key]
      })
      .addCase(loadMerchant.pending, (state, { meta }) => {
        state.merchantStatus = 'loading'
        state.merchantRequest = meta.requestId
        state.merchantError = ''
      })
      .addCase(loadMerchant.rejected, (state, { payload, meta }) => {
        if (state.merchantRequest !== meta.requestId) return
        state.merchantStatus = 'error'
        state.merchantError = payload?.message
      })
      .addCase(changeMerchant.pending, (state, { meta }) => {
        state.merchantStatus = 'saving'
        state.merchantRequest = meta.requestId
      })
      .addCase(changeMerchant.rejected, (state, { meta }) => {
        if (state.merchantRequest === meta.requestId) state.merchantStatus = 'ready'
      })
      .addMatcher((action) => [loadMerchant.fulfilled.type, changeMerchant.fulfilled.type].includes(action.type), (state, { payload, meta }) => {
        if (state.merchantRequest !== meta.requestId) return
        state.merchant = { ...payload, salesRevision: meta.requestId }
        state.merchantStatus = 'ready'
      })
      .addMatcher((action) => [loadCatalog.rejected.type, loadMerchant.rejected.type, changeMerchant.rejected.type].includes(action.type) && action.payload?.status === 401,
        () => ({ ...initialState, session: 'ready' }))
  },
})

// Keep the credentials in a thunk closure so passwords never enter Redux action metadata.
export const authenticate = (kind, credentials) => async (dispatch) => {
  try {
    const user = await repository[kind](credentials)
    dispatch(customer.actions.authenticated(user))
    return null
  } catch (error) {
    return messageFor(error)
  }
}

export const store = configureStore({ reducer: { customer: customer.reducer } })
