import { configureStore, createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { messageFor, mode, repository } from './data/repository.js'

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
export const loadCatalog = task('customer/catalog', repository.catalog, (_, { getState }) =>
  getState().customer.catalogStatus !== 'loading')
export const loadRecommendations = createAsyncThunk('customer/recommendations', () => repository.recommendations())

export const recordProductOpen = (productId) => async (dispatch, getState) => {
  const user = getState().customer.user
  if (user?.role !== 'customer') return
  try {
    await repository.recordProductOpen(productId)
  } catch {
    // A tracking failure must not interrupt the product page.
    return
  }
  if (getState().customer.user?.id === user.id) dispatch(loadRecommendations())
}

export const saveFavorite = task('customer/favorite', repository.favorite, (_, { getState }) =>
  !getState().customer.favoriteBusy)

export const enrollMerchant = task('merchant/enroll', repository.enrollMerchant)
export const loadMerchant = task('merchant/load', repository.merchantWorkspace, (_, { getState }) => {
  const { user, merchantStatus } = getState().customer
  return user?.role === 'merchant' && (mode === 'local' || user.companyStatus === 'active') && !['loading', 'saving'].includes(merchantStatus)
})
export const changeMerchant = task('merchant/commit', repository.changeMerchant, (_, { getState }) => {
  const { user, merchantStatus } = getState().customer
  return user?.role === 'merchant' && (mode === 'local' || user.companyStatus === 'active') && merchantStatus === 'ready'
})

const initialState = {
  user: null, session: 'idle', authError: '', catalog: null, catalogStatus: 'idle',
  catalogError: '', favoriteBusy: false, favoriteError: '',
  recommendations: [], recommendationRequest: null,
  merchant: null, merchantStatus: 'idle', merchantError: '', merchantRequest: null,
}

function sessionReady(state, { payload }) {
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
      .addCase(loadCatalog.pending, (state) => { state.catalogStatus = 'loading'; state.catalogError = '' })
      .addCase(loadCatalog.fulfilled, (state, { payload }) => { state.catalogStatus = 'ready'; state.catalog = payload })
      .addCase(loadCatalog.rejected, (state, { payload }) => { state.catalogStatus = 'error'; state.catalogError = payload?.message })
      .addCase(loadRecommendations.pending, (state, { meta }) => { state.recommendationRequest = meta.requestId })
      .addCase(loadRecommendations.fulfilled, (state, { payload, meta }) => {
        if (state.recommendationRequest === meta.requestId) state.recommendations = payload
      })
      .addCase(saveFavorite.pending, (state) => { state.favoriteBusy = true; state.favoriteError = '' })
      .addCase(saveFavorite.fulfilled, (state, { payload }) => { state.favoriteBusy = false; if (state.user) state.user.favoriteIds = payload })
      .addCase(saveFavorite.rejected, (state, { payload }) => { state.favoriteBusy = false; state.favoriteError = payload?.message })
      .addCase(enrollMerchant.fulfilled, (state, { payload }) => {
        if (state.user?.id === payload.id) state.user = payload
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
        state.merchant = payload
        state.merchantStatus = 'ready'
      })
      .addMatcher((action) => [loadCatalog.rejected.type, saveFavorite.rejected.type, enrollMerchant.rejected.type, loadMerchant.rejected.type, changeMerchant.rejected.type].includes(action.type) && action.payload?.status === 401,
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
