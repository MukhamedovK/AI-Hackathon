import { createAsyncThunk, createSlice, isAnyOf } from '@reduxjs/toolkit'
import { apiError, companyRequests, repository } from '../data/repository.js'
import { commitChange, endSession, invalidateDirectory, loadDashboard, reviewAlert, scanMarketGuard } from './dashboardSlice.js'

export const loadFeed = createAsyncThunk('feeds/load', async ({ key, offset = 0 }, { signal, getState, requestId, rejectWithValue }) => {
  const params = JSON.parse(key)
  try {
    if (params.kind === 'company-requests') {
      const { requests: rows, nextOffset } = await companyRequests.list(offset, signal)
      return { rows, nextOffset }
    }
    return await repository.feed({ ...params, offset, limit: 20 }, signal)
  } catch (error) {
    // Responses from requests invalidated by an edit or logout have no effect.
    if (getState().feeds[key]?.requestId !== requestId) return
    return rejectWithValue(apiError(error))
  }
}, {
  condition: ({ key, offset = 0, force = false }, { getState }) => {
    const cached = getState().feeds[key]
    return !cached?.requestId && (force || !cached || (offset > 0 && cached.nextOffset === offset))
  },
})

const feeds = createSlice({
  name: 'feeds',
  initialState: {},
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadFeed.pending, (state, { meta }) => {
        const { key, offset = 0 } = meta.arg
        const entry = state[key] ??= { rows: [], nextOffset: null, total: 0 }
        entry.requestId = meta.requestId
        entry.offset = offset
        entry.error = null
      })
      .addCase(loadFeed.fulfilled, (state, { payload, meta }) => {
        const { key, offset = 0 } = meta.arg
        if (state[key]?.requestId !== meta.requestId) return
        const rows = offset ? [...state[key].rows, ...payload.rows] : payload.rows
        state[key] = { ...payload, rows, offset }
      })
      .addCase(loadFeed.rejected, (state, { payload, error, meta }) => {
        const entry = state[meta.arg.key]
        if (entry?.requestId !== meta.requestId) return
        entry.requestId = null
        entry.error = payload?.message ?? error.message
      })
      .addCase(reviewAlert.fulfilled, (state, { payload }) => {
        for (const [key, entry] of Object.entries(state)) {
          const query = JSON.parse(key)
          if (query.kind === 'alerts' || query.kind === 'overview') delete state[key]
          if (query.kind === 'alert-detail' && query.focus === payload.id && entry.rows[0]) {
            entry.rows[0].status = payload.status
          }
        }
      })
      .addCase(scanMarketGuard.fulfilled, (state, { payload }) => {
        if (!payload.summary.alertsCreated) return
        for (const key of Object.keys(state)) {
          if (['alerts', 'competition-signals', 'overview'].includes(JSON.parse(key).kind)) delete state[key]
        }
      })
      .addMatcher(isAnyOf(endSession, invalidateDirectory, commitChange.fulfilled, loadDashboard.fulfilled), () => ({}))
  },
})

export default feeds.reducer
