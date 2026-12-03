import { useState } from 'react'
import { usePreferences } from '../data/preferences.js'
import { asMoney } from '../data/market.js'
import { useFeed } from '../data/useFeed.js'
import { Empty, FeedState, PanelTitle } from './Common.jsx'
import { ScrollBatch } from './ScrollBatch.jsx'

export function ProductPriceHistory({ db, product }) {
  const { language, t } = usePreferences()
  const [listingId, setListingId] = useState('')
  const [days, setDays] = useState('30')
  const listingIds = new Set(product?.listingIds ?? [product?.id])
  const listings = db.products.filter(({ id, linked }) => linked && listingIds.has(id))
  const listing = listings.find(({ id }) => id === listingId) ?? listings[0]
  const feed = useFeed(listing ? { kind: 'product-price-history', productId: listing.id, days } : null,
    { refreshOnFocus: true })
  if (!listing) return null

  const dateTime = new Intl.DateTimeFormat(language, {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Tashkent', hourCycle: 'h23',
  })
  const eventKey = ({ observedAt, price }) => observedAt + ':' + price
  const rows = [...new Map(feed.rows.map((row) => [eventKey(row), row])).values()]

  return <section className="surface mb-5" aria-label={t('Mahsulot narxi o‘zgarishlari')}>
    <PanelTitle title={t('Mahsulot narxi o‘zgarishlari')} help={listing.name}>
      <div className="chart-filters">
        {listings.length > 1 && <select className="select select-sm" aria-label={t('Mahsulot yozuvi')}
          value={listing.id} onChange={(event) => setListingId(event.target.value)}>
          {listings.map(({ id, merchantId, name }) => <option key={id} value={id}>
            {[db.merchants.find((merchant) => merchant.id === merchantId)?.name ?? name, id.slice(-6)].join(' · ')}
          </option>)}
        </select>}
        <select className="select select-sm" aria-label={t('Narx o‘zgarishlari davri')}
          value={days} onChange={(event) => setDays(event.target.value)}>
          <option value="1">{t('Bugun')}</option>
          <option value="30">{t('So‘nggi {0} kun', 30)}</option>
          <option value="all">{t('Barcha kunlar')}</option>
        </select>
        <button className="btn btn-outline btn-sm" type="button" disabled={feed.remote.busy} onClick={feed.refresh}>
          {t('Yangilash')}
        </button>
      </div>
    </PanelTitle>
    {feed.legacy ? <Empty>{t('Mahsulot narxlari tarixi uchun backendni yangilang.')}</Empty>
      : rows.length ? <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Vaqt (Toshkent)')}</th><th>{t('Birlik narxi')}</th></tr></thead>
        <tbody><ScrollBatch items={rows} as="tr" columns={2} remote={feed.remote}>{(row) => <tr key={eventKey(row)}>
          <td><time dateTime={row.observedAt}>{dateTime.format(new Date(row.observedAt))}</time></td>
          <td>{asMoney(row.price, language)}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div> : <FeedState feed={feed} label={t('Narxlar yuklanmoqda…')}>
        <Empty>{t('Tanlangan davrda mahsulot narxi o‘zgarishlari yo‘q.')}</Empty>
      </FeedState>}
    {rows.length > 0 && feed.error && <button className="btn btn-outline btn-sm m-4" onClick={feed.retry}>
      {t('Qayta urinish')}
    </button>}
  </section>
}
