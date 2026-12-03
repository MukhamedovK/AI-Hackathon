import { usePreferences } from '../data/preferences.js'
import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { Loading } from '../components/Loading.jsx'
import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Check, RefreshCw, X } from 'lucide-react'
import { apiError, companyRequests } from '../data/repository.js'
import { dateLabel } from '../data/market.js'
import { invalidateDirectory } from '../redux/dashboardSlice.js'
import { useFeed } from '../data/useFeed.js'

export function CompanyApprovals({ onAuthRequired }) {
  const { t, language } = usePreferences()
  const dispatch = useDispatch()
  const feed = useFeed({ kind: 'company-requests' })
  const requests = feed.rows
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const report = (failure) => {
    const result = apiError(failure)
    if (result.status === 401) onAuthRequired()
    else setError(result.message)
  }

  async function decide(id, approved) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await companyRequests.decide(id, approved)
      dispatch(invalidateDirectory())
      setNotice(approved ? 'Kompaniya ochish arizasi tasdiqlandi.' : 'Kompaniya ochish arizasi rad etildi.')
    } catch (failure) {
      report(failure)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <header className="page-title">
      <div><h1>{t('Kompaniya arizalari')}</h1><p>{t('Yangi kompaniya ochish arizalarini ko‘rib chiqing.')}</p></div>
      <button type="button" className="btn action-secondary" disabled={busy}
        onClick={() => { setError(''); feed.refresh() }}><RefreshCw size={16} />{' ' + t('Yangilash')}</button>
    </header>
    {(error || feed.error) && <p className="panel-error error" role="alert">{t(error || feed.error)}</p>}
    {notice && <p className="success-message mb-4" role="status">{t(notice)}</p>}
    <section className="surface">
      <header className="panel-title"><h2>{t('Tasdiq kutilayotgan arizalar')}</h2></header>
      {!requests.length && feed.remote.busy ? <Loading className="empty">{t('Arizalar yuklanmoqda…')}</Loading>
        : requests.length === 0 ? !feed.error && <p className="empty">{t('Yangi arizalar mavjud emas.')}</p>
          : <div className="table-scroll"><table className="table market-table">
            <thead><tr><th>{t('Kompaniya')}</th><th>{t('Arizachi')}</th><th>{t('Reyting')}</th><th>{t('Ariza sanasi')}</th><th>{t('Amal')}</th></tr></thead>
            <tbody><ScrollBatch items={requests} as="tr" columns={5}
              remote={{ ...feed.remote, busy: busy || feed.remote.busy }}>{(item) => <tr key={item._id}>
              <td><strong>{item.name}</strong><small>{item.email}</small></td>
              <td>{[item.ceo?.firstName, item.ceo?.lastName].filter(Boolean).join(' ')}<small>{item.ceo?.phoneNumber}</small></td>
              <td>{item.company_rating} / 5</td><td>{dateLabel(item.createdAt, {}, language)}</td>
              <td><div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(item._id, true)}><Check size={16} />{' ' + t('Tasdiqlash')}</button>
                <button type="button" className="btn action-secondary btn-sm" disabled={busy} onClick={() => decide(item._id, false)}><X size={16} />{' ' + t('Rad etish')}</button>
              </div></td>
            </tr>}</ScrollBatch></tbody>
          </table></div>}
    </section>
  </>
}
