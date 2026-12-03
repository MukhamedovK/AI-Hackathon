import { usePreferences } from '../data/preferences.js'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, TriangleAlert, UploadCloud } from 'lucide-react'
import { displayName, tenth, unitLabel } from '../data/uzbek.js'
import { asMoney, dateLabel, unitPrice } from '../data/market.js'
import { useFeed } from '../data/useFeed.js'
import { Empty, ExportPrices, OffersTable, PageTitle, PanelTitle } from '../components/Common.jsx'
import { Loading, LoadingSpinner } from '../components/Loading.jsx'
import { BranchCharts } from '../components/BranchCharts.jsx'
import { ProductPriceHistory } from '../components/ProductPriceHistory.jsx'
import { AreaEscalationMap } from '../components/AreaEscalationMap.jsx'

function OverviewAlerts({ alerts, loading, error }) {
  const { t, language } = usePreferences()
  const warnings = alerts.filter(({ change }) => change > 0).slice(0, 2)
  return <section className="mb-5" aria-labelledby="overview-alerts-title">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id="overview-alerts-title" className="text-lg font-semibold">{t('So‘nggi narx ogohlantirishlari')}</h2>
      <Link to="/alerts" className="text-link text-sm">{t('Barcha ogohlantirishlarni ko‘rish')}</Link>
    </div>
    {warnings.length ? <ul className="grid gap-3">{warnings.map((alert) => {
      const product = displayName(alert.product)
      const merchant = displayName(alert.merchant)
      const percent = tenth.format(alert.change, language)
      const before = alert.previous && unitPrice(alert.previous)
      const after = alert.current && unitPrice(alert.current)
      return <li key={alert.id}>
        <Link className="overview-warning" to={`/alerts?focus=${encodeURIComponent(alert.id)}`}>
          <span className="warning-icon" aria-hidden="true"><TriangleAlert size={21} /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">{product}</h3>
            <p className="mt-1 text-sm">{[merchant, alert.branch?.name].filter(Boolean).join(' · ')}</p>
            <p className="mt-2 text-sm">{t('{0} {1} narxini {2}% ga oshirdi.', merchant, product, percent)}</p>
          </div>
          <div className="warning-price flex flex-wrap items-center gap-x-3 gap-y-1">
            {Number.isFinite(before) && Number.isFinite(after) && <span className="text-sm tabular-nums">
              {asMoney(before, language)} → {asMoney(after, language)} / {t(unitLabel(alert.product?.unit))}
            </span>}
            <strong className="warning-percent tabular-nums">+{percent}%</strong>
            <ArrowUpRight size={17} aria-hidden="true" />
          </div>
        </Link>
      </li>
    })}</ul> : loading ? <Loading className="p-4">{t('Ogohlantirishlar yuklanmoqda…')}</Loading>
      : !error && <Empty>{t('Tekshirilishi kerak bo‘lgan ogohlantirishlar yo‘q.')}</Empty>}
  </section>
}

export function Overview({ db }) {
  const { t, language } = usePreferences()
  const products = (db.productGroups ?? db.products).filter(({ active }) => active)
  const [selection, setSelection] = useState('')
  const selected = products.find(({ id }) => id === selection) ?? products[0]
  const overview = useFeed({ kind: 'overview' })
  const overviewLoading = overview.remote.busy && !overview.rows.length
  const { offers = [], latestDate: latest, alerts = [], regionalAlerts } = overview.rows[0] ?? {}

  return <>
    <PageTitle title={t('Bozorning umumiy ko‘rinishi')} help={t('Chakana narxlar, sotuvchilar faolligi va tekshirilishi kerak bo‘lgan o‘zgarishlarni kuzating.')}>
      <Link to="/imports" className="btn btn-primary"><UploadCloud size={18} />{' ' + t('Narxlarni import qilish')}</Link>
    </PageTitle>
    {overview.error && <div role="alert" className="alert alert-error mb-4">
      <span>{t(overview.error)}</span><button type="button" className="btn btn-sm" onClick={overview.retry}>{t('Qayta urinish')}</button>
    </div>}
    <div className="summary-strip">
      <span><CalendarDays size={17} /><strong>{t('So‘nggi kuzatuv')}</strong> {overviewLoading
        ? <span className="inline-flex items-center gap-2" role="status"><LoadingSpinner />{' ' + t('Yuklanmoqda…')}</span>
        : latest ? dateLabel(latest, { month: 'long', day: 'numeric', year: 'numeric' }, language) : t('Ma’lumot yo‘q')}</span>
      <span className="hidden sm:inline-flex">{t('Narxlar so‘mda')}</span>
    </div>
    <OverviewAlerts alerts={alerts} loading={overviewLoading} error={overview.error} />
    <AreaEscalationMap report={regionalAlerts} busy={overviewLoading} error={overview.error} />
    <BranchCharts products={products} product={selected} onProductChange={setSelection} />
    <ProductPriceHistory db={db} product={selected} />
    <section className="surface">
        <PanelTitle title={t('So‘nggi takliflar')} help={t('Har bir sotuvchining mahsulot bo‘yicha eng so‘nggi narxi.')}><ExportPrices db={db} offers={offers} /></PanelTitle>
        {(!overview.error || offers.length > 0) && <OffersTable db={db} offers={offers.slice(0, 6)} remote={overview.remote} />}
        <div className="panel-footer"><Link to="/prices" className="text-link">{t('Narxlar monitoringini ochish')}</Link></div>
    </section>
  </>
}
