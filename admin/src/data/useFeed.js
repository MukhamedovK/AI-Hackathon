import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { loadFeed } from '../redux/feedsSlice.js'

export function useFeed(params, { refreshOnFocus = false } = {}) {
  const dispatch = useDispatch()
  const key = params ? JSON.stringify(Object.fromEntries(Object.keys(params).sort()
    .filter((field) => params[field] != null && params[field] !== '')
    .map((field) => [field, params[field]]))) : null
  const cached = useSelector((state) => key ? state.feeds[key] : undefined)
  const needsLoad = Boolean(key && !cached)

  useEffect(() => {
    if (!needsLoad) return
    const fetchPage = () => dispatch(loadFeed({ key }))
    if (!JSON.parse(key).q) {
      fetchPage()
      return
    }
    const timer = setTimeout(fetchPage, 250)
    return () => clearTimeout(timer)
  }, [dispatch, key, needsLoad])

  useEffect(() => {
    if (!key || !refreshOnFocus) return
    const reload = () => dispatch(loadFeed({ key, force: true }))
    // Refresh a cached price series when this view opens or its filters change.
    reload()
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [dispatch, key, refreshOnFocus])

  const busy = needsLoad || Boolean(cached?.requestId)
  const hasMore = !cached?.error && cached?.nextOffset != null
  const load = () => {
    if (!busy && hasMore) dispatch(loadFeed({ key, offset: cached.nextOffset }))
  }
  const retry = () => {
    if (cached?.error) dispatch(loadFeed({ key, offset: cached.offset, force: true }))
  }
  const refresh = () => {
    if (key) dispatch(loadFeed({ key, force: true }))
  }
  return {
    rows: cached?.rows ?? [], total: cached?.total ?? 0, legacy: cached?.legacy === true, error: cached?.error, retry, refresh,
    remote: { hasMore, busy, load },
  }
}
