import { usePreferences } from '../data/preferences.js'
import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link } from 'react-router-dom'
import { scanMarketGuard } from '../redux/dashboardSlice.js'
import { asMoney } from '../data/market.js'
import { Loading } from './Loading.jsx'
import { PanelTitle } from './Common.jsx'

const riskLabels = { high: 'Yuqori', medium: 'O‘rtacha', low: 'Past', review: 'Tekshirish kerak', unknown: 'Ma’lumot yetarli emas' }

export function MarketGuardScan() {
  const { t, language } = usePreferences()
  const dispatch = useDispatch()
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function scan(offset) {
    setBusy(true)
    setError('')
    try {
      setReport(await dispatch(scanMarketGuard({ limit: 25, offset })).unwrap())
    } catch (failure) {
      setError(failure.status === 503 ? 'MarketGuard AI servisi sozlanmagan.' : failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="surface mb-5">
    <PanelTitle title="MarketGuard AI" help={t('Filial narxlarini tarixiy kuzatuvlar bilan solishtiring.')}>
      <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => scan(0)}>{t('AI bilan tekshirish')}</button>
      {report?.nextOffset != null && <button className="btn btn-outline btn-sm" type="button"
        disabled={busy} onClick={() => scan(report.nextOffset)}>{t('Keyingi kuzatuvlarni tekshirish')}</button>}
    </PanelTitle>
    {busy && <Loading className="p-4">{t('Narxlar tekshirilmoqda…')}</Loading>}
    {error && <p role="alert" className="p-4 text-error">{t(error)}</p>}
    {report && !busy && <>
      <p className="px-4 py-3 text-sm" role="status">
        {report.summary.analyzed}{' ' + t('ta narx o‘zgarishi tekshirildi ·') + ' '}{report.summary.insufficientHistory}{' ' + t('tasida tarix yetarli emas ·')}{' '}
        {report.summary.mlScored}{' ' + t('ta Isolation Forest bahosi ·') + ' '}{report.summary.alertsCreated}{' ' + t('ta yangi ogohlantirish')}</p>
      {report.results.length > 0 && <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Mahsulot va filial')}</th><th>{t('Avvalgi narx')}</th><th>{t('Joriy narx')}</th><th>{t('Signal')}</th></tr></thead>
        <tbody>{report.results.map((item) => <tr key={item.observationId}>
          <td><strong>{item.product}</strong><small>{item.branch}</small></td>
          <td>{asMoney(item.previousPrice, language)}</td><td>{asMoney(item.currentPrice, language)}</td>
          <td>{item.alertId ? <Link className="text-link" to={`/alerts?focus=${item.alertId}`}>{t(riskLabels[item.risk])}</Link>
            : t(riskLabels[item.risk])}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}
  </section>
}
