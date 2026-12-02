import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { useEffect, useState } from 'react'
import { Check, RefreshCw, X } from 'lucide-react'
import { apiError, companyRequests } from '../data/repository.js'
import { dateLabel } from '../data/market.js'

export function CompanyApprovals({ onAuthRequired }) {
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [offset, setOffset] = useState(0)
  const [nextOffset, setNextOffset] = useState(null)
  const [loadedOffset, setLoadedOffset] = useState(null)
  const [notice, setNotice] = useState('')

  const report = (failure) => {
    const result = apiError(failure)
    if (result.status === 401) onAuthRequired()
    else setError(result.message)
  }

  useEffect(() => {
    let active = true
    companyRequests.list(offset).then(
      ({ requests: rows, nextOffset }) => {
        if (!active) return
        setRequests((previous) => offset ? [...(previous ?? []), ...rows] : rows)
        setNextOffset(nextOffset)
        setLoadedOffset(offset)
      },
      (failure) => {
        if (!active) return
        const result = apiError(failure)
        if (result.status === 401) onAuthRequired()
        else setError(result.message)
      },
    )
    return () => { active = false }
  }, [onAuthRequired, revision, offset])

  async function decide(id, approved) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await companyRequests.decide(id, approved)
      setRequests((items) => items.filter((item) => item._id !== id))
      setOffset(0)
      setRevision((value) => value + 1)
      setNotice(approved ? 'Kompaniya ochish arizasi tasdiqlandi.' : 'Kompaniya ochish arizasi rad etildi.')
    } catch (failure) {
      report(failure)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <header className="page-title">
      <div><h1>Kompaniya arizalari</h1><p>Yangi kompaniya ochish arizalarini ko‘rib chiqing.</p></div>
      <button type="button" className="btn action-secondary" disabled={busy}
        onClick={() => { setRequests(null); setOffset(0); setError(''); setRevision((value) => value + 1) }}><RefreshCw size={16} /> Yangilash</button>
    </header>
    {error && <p className="panel-error error" role="alert">{error}</p>}
    {notice && <p className="success-message mb-4" role="status">{notice}</p>}
    <section className="surface">
      <header className="panel-title"><h2>Tasdiq kutilayotgan arizalar</h2></header>
      {requests === null ? !error && <p className="empty" role="status">Arizalar yuklanmoqda…</p>
        : requests.length === 0 ? <p className="empty">Yangi arizalar mavjud emas.</p>
          : <div className="table-scroll"><table className="table market-table">
            <thead><tr><th>Kompaniya</th><th>Arizachi</th><th>Reyting</th><th>Ariza sanasi</th><th>Amal</th></tr></thead>
            <tbody><ScrollBatch items={requests} as="tr" columns={5}
              remote={{ hasMore: !error && nextOffset != null, busy: busy || offset !== loadedOffset, load: () => setOffset(nextOffset) }}>{(item) => <tr key={item._id}>
              <td><strong>{item.name}</strong><small>{item.email}</small></td>
              <td>{[item.ceo?.firstName, item.ceo?.lastName].filter(Boolean).join(' ')}<small>{item.ceo?.phoneNumber}</small></td>
              <td>{item.company_rating} / 5</td><td>{dateLabel(item.createdAt)}</td>
              <td><div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(item._id, true)}><Check size={16} /> Tasdiqlash</button>
                <button type="button" className="btn action-secondary btn-sm" disabled={busy} onClick={() => decide(item._id, false)}><X size={16} /> Rad etish</button>
              </div></td>
            </tr>}</ScrollBatch></tbody>
          </table></div>}
    </section>
  </>
}
