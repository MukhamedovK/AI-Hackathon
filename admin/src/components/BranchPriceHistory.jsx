import { usePreferences } from '../data/preferences.js'
import { ScrollBatch } from './ScrollBatch.jsx'
import { Loading } from './Loading.jsx'
import { Empty, PanelTitle } from './Common.jsx'
import { asMoney, unitPrice } from '../data/market.js'
import { sourceLabel, unitLabel } from '../data/uzbek.js'
import { useFeed } from '../data/useFeed.js'


function BranchMap({ branch }) {
  const { t } = usePreferences()
  const { latitude: lat, longitude: lng } = branch.coordinates ?? {}
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return <p>{t('Filial koordinatalari mavjud emas.')}</p>
  const bounds = [lng - .006, lat - .004, lng + .006, lat + .004]
  const params = new URLSearchParams({ bbox: bounds.join(','), layer: 'mapnik', marker: `${lat},${lng}` })
  return <iframe className="mt-3 h-56 w-full rounded-lg border-0" loading="lazy"
    title={t("{0} xaritasi", branch.name)} src={`https://www.openstreetmap.org/export/embed.html?${params}`} />
}

export function BranchPriceHistory({ productId, group, branch, unit }) {
  const { t, language } = usePreferences()
  const dateTime = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tashkent' })
  const feed = useFeed({ kind: 'branch-prices', productId, group, branchId: branch.id })
  return <div>
    <PanelTitle title={t('Filialdagi narxlar tarixi')} help={branch.name} />
    <div className="px-5 pb-4">
      <p className="text-sm">{branch.address}</p>
      <BranchMap branch={branch} />
    </div>
    {feed.error ? <button className="btn btn-outline m-4" onClick={feed.retry}>{t('Qayta urinish')}</button>
      : feed.remote.busy && !feed.rows.length ? <Loading className="p-4">{t('Narxlar yuklanmoqda…')}</Loading>
      : !feed.rows.length ? <Empty>{t('Ushbu filialda narx kuzatuvlari yo‘q.')}</Empty>
      : <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Vaqt')}</th><th>{t('Birlik narxi')}</th><th>{t('Manba')}</th></tr></thead>
        <tbody><ScrollBatch items={feed.rows} as="tr" columns={3} remote={feed.remote}>{(row) => <tr key={row.id}>
          <td>{dateTime.format(new Date(row.observedAt))}</td>
          <td>{asMoney(unitPrice(row), language)} / {t(unitLabel(unit))}</td><td>{t(sourceLabel(row.source))}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div>}
  </div>
}
