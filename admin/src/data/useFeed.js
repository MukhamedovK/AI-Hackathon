import { useCallback, useEffect, useState } from 'react'
import { apiError, repository } from './repository.js'

export function useFeed(params, revision) {
  const key = JSON.stringify(params)
  const [request, setRequest] = useState(null)
  const [result, setResult] = useState(null)
  const current = result?.key === key && result?.revision === revision ? result : null
  const offset = request?.key === key && request?.revision === revision ? request.offset : 0
  const busy = key !== 'null' && (!current || current.request !== request)
  useEffect(() => {
    if (key === 'null') return
    const controller = new AbortController()
    repository.feed({ ...JSON.parse(key), offset, limit: 20 }, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setResult((previous) => ({
        ...data, key, revision, request,
        rows: offset && previous?.key === key ? [...previous.rows, ...data.rows] : data.rows,
      }))
    }).catch((error) => {
      if (controller.signal.aborted) return
      setResult((previous) => ({ key, revision, request,
        rows: offset ? previous?.rows ?? [] : [], nextOffset: offset || null, error: apiError(error).message }))
    })
    return () => controller.abort()
  }, [key, offset, request, revision])
  const load = useCallback(() => {
    if (current?.error || (!busy && current?.nextOffset != null)) {
      setRequest({ key, revision, offset: current.error ? offset : current.nextOffset })
    }
  }, [current, busy, key, revision, offset])
  return {
    rows: current?.rows ?? [], total: current?.total ?? 0, error: current?.error, retry: load,
    remote: { hasMore: !current?.error && current?.nextOffset != null, busy, load },
  }
}
