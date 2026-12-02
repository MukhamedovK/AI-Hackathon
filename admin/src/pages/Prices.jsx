import { useState } from 'react'
import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { displayName } from '../data/uzbek.js'
import { chartSeries, latestOffers, normalizeName } from '../data/market.js'
import { ExportPrices, OffersTable, PageTitle, PanelTitle } from '../components/Common.jsx'
import { PriceChart } from '../components/PriceChart.jsx'
import { ForecastPanel } from '../components/ForecastPanel.jsx'

export function Prices({ db }) {
  const [query, setQuery] = useSearchParams()
  const [search, setSearch] = useState('')
  const [merchantId, setMerchantId] = useState('')
  const [range, setRange] = useState(30)
  const [history, setHistory] = useState(false)
  const productId = query.get('product') ?? ''
  const selected = db.products.find(({ id }) => id === productId)
  const rows = (history ? [...db.observations].sort((a, b) => b.date.localeCompare(a.date)) : latestOffers(db)).filter((item) => {
    const product = db.products.find(({ id }) => id === item.productId)
    const merchant = db.merchants.find(({ id }) => id === item.merchantId)
    return (!productId || item.productId === productId) && (!merchantId || item.merchantId === merchantId)
      && normalizeName(`${displayName(product)} ${displayName(merchant)} ${product?.name ?? ''} ${merchant?.name ?? ''}`).includes(normalizeName(search))
  })

  return <>
    <PageTitle title="Narxlar monitoringi" help="Sotuvchilar takliflarini taqqoslang va dastlabki narx yozuvlarini ko‘ring.">
      <ExportPrices db={db} offers={rows} />
    </PageTitle>
    <section className="surface mb-5">
      <PanelTitle title="Narxlar tarixi" help={selected ? displayName(selected) : 'Bir xil mahsulot narxlarini solishtirish uchun mahsulotni tanlang.'}>
        {selected && <select className="select select-sm" aria-label="Tarix davri" value={range} onChange={(event) => setRange(Number(event.target.value))}>
          <option value="14">14 kun</option><option value="30">30 kun</option><option value="90">90 kun</option>
        </select>}
      </PanelTitle>
      {selected && <div className="chart-wrap"><PriceChart series={chartSeries(db, productId, range, merchantId)} unit={selected.unit} /></div>}
    </section>
    {selected && <ForecastPanel db={db} product={selected} merchantId={merchantId} />}
    <section className="surface">
      <PanelTitle title={history ? 'Kuzatuvlar tarixi' : 'So‘nggi takliflar'} help={`${rows.length} ta mos yozuv`} />
      <div className="filter-bar">
        <label className="input search-field"><Search size={17} /><input placeholder="Mahsulot yoki sotuvchini qidirish" aria-label="Narxlarni qidirish" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <select className="select" value={productId} aria-label="Mahsulot bo‘yicha filtrlash" onChange={(event) => setQuery(event.target.value ? { product: event.target.value } : {})}>
          <option value="">Barcha mahsulotlar</option>
          {db.products.map((item) => <option key={item.id} value={item.id}>{displayName(item)}</option>)}
        </select>
        <select className="select" value={merchantId} aria-label="Sotuvchi bo‘yicha filtrlash" onChange={(event) => setMerchantId(event.target.value)}>
          <option value="">Barcha sotuvchilar</option>
          {db.merchants.map((item) => <option key={item.id} value={item.id}>{displayName(item)}</option>)}
        </select>
        <label className="inline-flex items-center gap-2"><input className="toggle toggle-primary toggle-sm" type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} /> Tarixni ham ko‘rsatish</label>
      </div>
      <OffersTable db={db} offers={rows} />
    </section>
  </>
}
