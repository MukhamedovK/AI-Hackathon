import { usePreferences } from '../data/preferences.js'
import { useEffect, useRef, useState } from 'react'
import { LoadingSpinner } from './Loading.jsx'

const pageSize = 20

export function ScrollBatch({ items, children, as: Element = 'li', columns, remote }) {
  const { t } = usePreferences()
  const [limit, setLimit] = useState(pageSize)
  const sentinel = useRef(null)
  const hasMore = remote ? remote.hasMore : items.length > limit
  const load = remote?.load
  const busy = remote?.busy

  useEffect(() => {
    if (!hasMore || busy || !sentinel.current || !globalThis.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      if (load) load()
      else setLimit((current) => Math.max(current, limit + pageSize))
    })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [hasMore, limit, load, busy])

  const control = <button ref={sentinel} type="button" className="btn btn-outline btn-sm my-3"
    disabled={busy} onClick={load ?? (() => setLimit((current) => current + pageSize))}>
    {busy ? <><LoadingSpinner />{' ' + t('Yuklanmoqda…')}</> : t('Yana 20 ta ko‘rsatish')}
  </button>

  return <>
    {(remote ? items : items.slice(0, limit)).map(children)}
    {hasMore && <Element className={columns ? undefined : 'col-span-full text-center'}>
      {columns ? <td colSpan={columns} className="text-center">{control}</td> : control}
    </Element>}
  </>
}
