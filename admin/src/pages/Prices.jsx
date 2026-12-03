import { usePreferences } from '../data/preferences.js'
import { useState } from 'react'
import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { displayName } from '../data/uzbek.js'
import { useFeed } from '../data/useFeed.js'
import { ExportPrices, FeedState, OffersTable, PageTitle, PanelTitle } from '../components/Common.jsx'
import { BranchCharts } from '../components/BranchCharts.jsx'
import { ForecastPanel } from '../components/ForecastPanel.jsx'
import { BranchPriceHistory } from '../components/BranchPriceHistory.jsx'
import { ProductPriceHistory } from '../components/ProductPriceHistory.jsx'

export function Prices({ db }) {
  const { t } = usePreferences()
  const [query, setQuery] = useSearchParams()
  const [search, setSearch] = useState('')
  const [merchantId, setMerchantId] = useState('')
  const [history, setHistory] = useState(false)
  const [branchSelection, setBranchSelection] = useState('')
  const productId = query.get('product') ?? ''
  const productGroups = db.productGroups ?? db.products
  const selected = productGroups.find(({ id, listingIds }) => id === productId || listingIds?.includes(productId))
  const feed = useFeed({ kind: history ? 'history' : 'offers', q: search, product: productId, merchant: merchantId })
  const forecast = useFeed(selected ? { kind: 'chart', product: selected.id, merchant: merchantId } : null)
  const branchOptions = useFeed(selected ? { kind: 'branch-options', product: selected.id } : null)
  const branch = branchOptions.rows.find(({ id }) => id === branchSelection)
  const rows = feed.rows

  return <>
    <PageTitle title={t('Narxlar monitoringi')} help={t('Sotuvchilar takliflarini taqqoslang va dastlabki narx yozuvlarini ko‘ring.')}>
      <ExportPrices db={db} offers={rows} />
    </PageTitle>
    <BranchCharts products={productGroups} product={selected ?? productGroups[0]}
      onProductChange={(id) => setQuery({ product: id })} />
    <ProductPriceHistory db={db} product={selected ?? productGroups[0]} />
    {selected && (forecast.rows.length > 0 || (!forecast.remote.busy && !forecast.error)) &&
      <ForecastPanel db={{ ...db, observations: forecast.rows }} product={selected} merchantId={merchantId} />}
    {selected && <section className="surface mb-5">
      <PanelTitle title={t('Filial bo‘yicha narxlar')}>
        <select className="select select-sm" aria-label={t('Narx tarixi uchun filial')} value={branch?.id ?? ''}
          onChange={(event) => setBranchSelection(event.target.value)}>
          <option value="">{t('Filialni tanlang')}</option>
          {branchOptions.rows.map((option) => <option value={option.id} key={option.id}>{option.company} · {option.name}</option>)}
        </select>
      </PanelTitle>
      <FeedState feed={branchOptions} label={t('Filiallar yuklanmoqda…')} />
      {branch && <BranchPriceHistory group={selected.id} branch={branch} unit={selected.unit} />}
    </section>}
    <section className="surface">
      <PanelTitle title={history ? t('Kuzatuvlar tarixi') : t('So‘nggi takliflar')} help={t('{0} ta mos yozuv', feed.total)} />
      <div className="filter-bar">
        <label className="input search-field"><Search size={17} /><input placeholder={t('Mahsulot yoki sotuvchini qidirish')} aria-label={t('Narxlarni qidirish')} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <select className="select" value={selected?.id ?? ''} aria-label={t('Mahsulot bo‘yicha filtrlash')} onChange={(event) => setQuery(event.target.value ? { product: event.target.value } : {})}>
          <option value="">{t('Barcha mahsulotlar')}</option>
          {productGroups.map((item) => <option key={item.id} value={item.id}>{displayName(item)}</option>)}
        </select>
        <select className="select" value={merchantId} aria-label={t('Sotuvchi bo‘yicha filtrlash')} onChange={(event) => setMerchantId(event.target.value)}>
          <option value="">{t('Barcha sotuvchilar')}</option>
          {db.merchants.map((item) => <option key={item.id} value={item.id}>{displayName(item)}</option>)}
        </select>
        <label className="inline-flex items-center gap-2"><input className="toggle toggle-primary toggle-sm" type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} />{' ' + t('Tarixni ham ko‘rsatish')}</label>
      </div>
      {feed.error && <button className="btn btn-outline" onClick={feed.retry}>{t('Qayta urinish')}</button>}
      {(!feed.error || rows.length > 0) && <OffersTable db={db} offers={rows} remote={feed.remote} />}
    </section>
  </>
}
