import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { apiError, repository } from '../data/repository.js'

function operation(name, task, options) {
  return createAsyncThunk(name, async (argument, { rejectWithValue }) => {
    try {
      return await task(argument)
    } catch (error) {
      return rejectWithValue(apiError(error))
    }
  }, options)
}

export const loadDashboard = operation('dashboard/load', repository.load, {
  condition: (_, { getState }) => getState().dashboard.status !== 'loading',
})
export const commitChange = operation('dashboard/commit', repository.commit)
export const reviewAlert = operation('dashboard/reviewAlert', repository.reviewAlert)
export const scanMarketGuard = operation('dashboard/scanMarketGuard', repository.scanMarketGuard)
export const previewImport = operation('dashboard/preview', repository.preview)

const initialState = { db: null, status: 'idle', error: null, loadRequest: null, commitRequest: null }
const dashboard = createSlice({
  name: 'dashboard',
  initialState,
  reducers: {
    endSession: () => initialState,
    invalidateDirectory: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadDashboard.pending, (state, { meta }) => {
        state.status = 'loading'; state.error = null; state.loadRequest = meta.requestId
      })
      .addCase(loadDashboard.fulfilled, (state, { payload, meta }) => {
        if (state.loadRequest !== meta.requestId) return
        state.db = payload; state.status = 'ready'; state.loadRequest = null
      })
      .addCase(loadDashboard.rejected, (state, action) => {
        if (state.loadRequest !== action.meta.requestId) return
        state.loadRequest = null
        state.status = 'error'
        state.error = action.payload ?? action.error
        if (state.error.status === 401) state.db = null
      })
      .addCase(commitChange.pending, (state, { meta }) => { state.commitRequest = meta.requestId })
      .addCase(commitChange.fulfilled, (state, { payload, meta }) => {
        if (state.commitRequest !== meta.requestId) return
        state.db = payload; state.status = 'ready'; state.error = null
        state.loadRequest = null; state.commitRequest = null
      })
      .addCase(commitChange.rejected, (state, { meta }) => {
        if (state.commitRequest === meta.requestId) state.commitRequest = null
      })
      .addMatcher((action) => action.type.endsWith('/rejected') && action.payload?.status === 401, (state, action) => {
        state.db = null
        state.status = 'error'
        state.error = action.payload
      })
  },
})

export const { endSession, invalidateDirectory } = dashboard.actions

export default dashboard.reducer
