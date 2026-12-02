import { configureStore } from '@reduxjs/toolkit'
import dashboard from './dashboardSlice.js'
import feeds from './feedsSlice.js'

export const store = configureStore({ reducer: { dashboard, feeds } })
