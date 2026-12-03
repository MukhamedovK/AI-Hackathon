import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, Bell, Boxes, CalendarDays, Store, UploadCloud } from 'lucide-react'
import { displayName, tenth } from '../data/uzbek.js'
import { chartSeries, dateLabel, money } from '../data/market.js'
import { useFeed } from '../data/useFeed.js'
import { Empty, ExportPrices, FeedState, OffersTable, PageTitle, PanelTitle } from '../components/Common.jsx'
import { Loading, LoadingSpinner } from '../components/Loading.jsx'
import { PriceChart } from '../components/PriceChart.jsx'

export function Overview({ db }) {
  const products = (db.productGroups ?? db.products).filter(({ active }) => active)
  const [selection, setSelection] = useState('')
  const selected = products.find(({ id }) => id === selection) ?? products[0]
  const [range, setRange] = useState(30)
  const overview = useFeed({ kind: 'overview' })
  const chart = useFeed(selected ? { kind: 'chart', product: selected.id } : null)
  const overviewLoading = overview.remote.busy && !overview.rows.length
  const { offers = [], latestDate: latest, alerts = [], observationCount = 0,
    offerCount = 0, alertCount = 0 } = overview.rows[0] ?? {}
  const counts = [
    { title: 'Faol sotuvchilar', value: db.merchants.filter(({ active }) => active).length, detail: `${db.merchants.length} ta ro‘yxatdan o‘tgan savdo nuqtasi`, icon: Store, tone: 'indigo' },
    { title: 'Kuzatilayotgan mahsulotlar', value: products.length, detail: `${db.categories.length} ta toifada`, icon: Boxes, tone: 'blue' },
    { title: 'Narx kuzatuvlari', value: overviewLoading ? null : observationCount,
      detail: overviewLoading ? 'Yuklanmoqda…' : `${offerCount} ta amaldagi taklif`, icon: Activity, tone: 'green' },
    { title: 'Tekshiriladigan ogohlantirishlar', value: overviewLoading ? null : alertCount, detail: 'Ochiq yoki tekshirilmoqda', icon: Bell, tone: 'amber' },
  ]

  return <>
    <PageTitle title="Bozorning umumiy ko‘rinishi" help="Chakana narxlar, sotuvchilar faolligi va tekshirilishi kerak bo‘lgan o‘zgarishlarni kuzating.">
      <Link to="/imports" className="btn btn-primary"><UploadCloud size={18} /> Narxlarni import qilish</Link>
    </PageTitle>
    {overview.error && <div role="alert" className="alert alert-error mb-4">
      <span>{overview.error}</span><button type="button" className="btn btn-sm" onClick={overview.retry}>Qayta urinish</button>
    </div>}
    <div className="summary-strip">
      <span><CalendarDays size={17} /><strong>So‘nggi kuzatuv</strong> {overviewLoading
        ? <span className="inline-flex items-center gap-2" role="status"><LoadingSpinner /> Yuklanmoqda…</span>
        : latest ? dateLabel(latest, { month: 'long', day: 'numeric', year: 'numeric' }) : 'Ma’lumot yo‘q'}</span>
      <span className="hidden sm:inline-flex">Narxlar so‘mda</span>
    </div>
    <dl className="metric-grid">
      {counts.map(({ title, value, detail, icon: Icon, tone }) => <div className="surface metric" key={title}>
        <div className="metric-header"><dt>{title}</dt><span className={`metric-icon ${tone}`}><Icon size={19} /></span></div>
        <dd>{value === null ? <LoadingSpinner /> : money.format(value)}</dd><p>{detail}</p>
      </div>)}
    </dl>
    <div className="overview-grid">
      <section className="surface min-w-0">
        <PanelTitle title="Narxlar dinamikasi" help="Sotuvchilarning birlik narxlarini taqqoslang.">
          <div className="chart-filters">
            <select className="select select-sm" aria-label="Grafik uchun mahsulot" value={selected?.id ?? ''} onChange={(event) => setSelection(event.target.value)}>
              {!selected && <option value="">Mahsulotlar yo‘q</option>}
              {products.map((product) => <option value={product.id} key={product.id}>{displayName(product)}</option>)}
            </select>
            <select className="select select-sm" aria-label="Grafik davri" value={range} onChange={(event) => setRange(Number(event.target.value))}>
              <option value="14">14 kun</option><option value="30">30 kun</option><option value="90">90 kun</option>
            </select>
          </div>
        </PanelTitle>
        <div className="chart-wrap">
          <FeedState feed={chart} className="chart-loading" label="Narxlar grafigi yuklanmoqda…">
            <PriceChart series={selected ? chartSeries({ ...db, observations: chart.rows }, selected.id, range) : []} unit={selected?.unit} />
          </FeedState>
        </div>
      </section>
      <section className="surface watchlist">
        <PanelTitle title="Kuzatuv ro‘yxati" help="Tekshirilishi kerak bo‘lgan so‘nggi narx oshishlari." />
        {alerts.length ? <ul className="watch-list">{alerts.slice(0, 4).map((alert) => <li key={alert.id}>
          <Link to={`/alerts?focus=${encodeURIComponent(alert.id)}`}>
            <span className="watch-icon"><ArrowUpRight size={17} /></span>
            <span className="watch-label"><strong>{displayName(alert.product)}</strong><small>{displayName(alert.merchant)} · {dateLabel(alert.current.date)}</small></span>
            <span className="change-pill">{alert.change > 0 ? '+' : ''}{tenth.format(alert.change)}%</span>
          </Link>
        </li>)}</ul> : overviewLoading ? <Loading className="empty">Ogohlantirishlar yuklanmoqda…</Loading>
          : !overview.error && <Empty>Tekshirilishi kerak bo‘lgan ogohlantirishlar yo‘q.</Empty>}
        <div className="panel-footer"><Link to="/alerts" className="text-link">Barcha ogohlantirishlarni ko‘rish</Link></div>
      </section>
    </div>
    <section className="surface">
      <PanelTitle title="So‘nggi takliflar" help="Har bir sotuvchining mahsulot bo‘yicha eng so‘nggi narxi."><ExportPrices db={db} offers={offers} /></PanelTitle>
      {(!overview.error || offers.length > 0) && <OffersTable db={db} offers={offers.slice(0, 6)} remote={overview.remote} />}
      <div className="panel-footer"><Link to="/prices" className="text-link">Narxlar monitoringini ochish</Link></div>
    </section>
  </>
}
