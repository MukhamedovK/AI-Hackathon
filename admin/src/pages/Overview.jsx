import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, Bell, Boxes, CalendarDays, Store, UploadCloud } from 'lucide-react'
import { displayName, tenth } from '../data/uzbek.js'
import { chartSeries, dateLabel, detectAlerts, latestOffers, money } from '../data/market.js'
import { Empty, ExportPrices, OffersTable, PageTitle, PanelTitle } from '../components/Common.jsx'
import { PriceChart } from '../components/PriceChart.jsx'

export function Overview({ db }) {
  const products = db.products.filter(({ active }) => active)
  const [selection, setSelection] = useState('')
  const selected = products.find(({ id }) => id === selection) ?? products[0]
  const [range, setRange] = useState(30)
  const offers = latestOffers(db)
  const latest = offers[0]?.date
  const alerts = detectAlerts(db).filter(({ status }) => status !== 'Closed')
  const counts = [
    { title: 'Faol sotuvchilar', value: db.merchants.filter(({ active }) => active).length, detail: `${db.merchants.length} ta ro‘yxatdan o‘tgan savdo nuqtasi`, icon: Store, tone: 'indigo' },
    { title: 'Kuzatilayotgan mahsulotlar', value: products.length, detail: `${db.categories.length} ta toifada`, icon: Boxes, tone: 'blue' },
    { title: 'Narx kuzatuvlari', value: db.observations.length, detail: `${offers.length} ta amaldagi taklif`, icon: Activity, tone: 'green' },
    { title: 'Tekshiriladigan ogohlantirishlar', value: alerts.length, detail: 'Ochiq yoki tekshirilmoqda', icon: Bell, tone: 'amber' },
  ]

  return <>
    <PageTitle title="Bozorning umumiy ko‘rinishi" help="Chakana narxlar, sotuvchilar faolligi va tekshirilishi kerak bo‘lgan o‘zgarishlarni kuzating.">
      <Link to="/imports" className="btn btn-primary"><UploadCloud size={18} /> Narxlarni import qilish</Link>
    </PageTitle>
    <div className="summary-strip">
      <span><CalendarDays size={17} /><strong>So‘nggi kuzatuv</strong> {latest ? dateLabel(latest, { month: 'long', day: 'numeric', year: 'numeric' }) : 'Ma’lumot yo‘q'}</span>
      <span className="hidden sm:inline-flex">Narxlar so‘mda</span>
    </div>
    <dl className="metric-grid">
      {counts.map(({ title, value, detail, icon: Icon, tone }) => <div className="surface metric" key={title}>
        <div className="metric-header"><dt>{title}</dt><span className={`metric-icon ${tone}`}><Icon size={19} /></span></div>
        <dd>{money.format(value)}</dd><p>{detail}</p>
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
        <div className="chart-wrap"><PriceChart series={selected ? chartSeries(db, selected.id, range) : []} unit={selected?.unit} /></div>
      </section>
      <section className="surface watchlist">
        <PanelTitle title="Kuzatuv ro‘yxati" help="Tekshirilishi kerak bo‘lgan so‘nggi narx oshishlari." />
        {alerts.length ? <ul className="watch-list">{alerts.slice(0, 4).map((alert) => <li key={alert.id}>
          <Link to={`/alerts?focus=${encodeURIComponent(alert.id)}`}>
            <span className="watch-icon"><ArrowUpRight size={17} /></span>
            <span className="watch-label"><strong>{displayName(alert.product)}</strong><small>{displayName(alert.merchant)} · {dateLabel(alert.current.date)}</small></span>
            <span className="change-pill">+{tenth.format(alert.change)}%</span>
          </Link>
        </li>)}</ul> : <Empty>Tekshirilishi kerak bo‘lgan ogohlantirishlar yo‘q.</Empty>}
        <div className="panel-footer"><Link to="/alerts" className="text-link">Barcha ogohlantirishlarni ko‘rish</Link></div>
      </section>
    </div>
    <section className="surface">
      <PanelTitle title="So‘nggi takliflar" help="Har bir sotuvchining mahsulot bo‘yicha eng so‘nggi narxi."><ExportPrices db={db} offers={offers} /></PanelTitle>
      <OffersTable db={db} offers={offers.slice(0, 6)} />
      <div className="panel-footer"><Link to="/prices" className="text-link">Narxlar monitoringini ochish</Link></div>
    </section>
  </>
}
