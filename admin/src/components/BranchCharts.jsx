import { usePreferences } from '../data/preferences.js'
import { lazy, Suspense, useState } from 'react'
import { displayName } from '../data/uzbek.js'
import { filterBranchSeries } from '../data/branchCharts.js'
import { useFeed } from '../data/useFeed.js'
import { Empty, FeedState, PanelTitle } from './Common.jsx'
import { Loading } from './Loading.jsx'
import { ScrollBatch } from './ScrollBatch.jsx'

const BranchChartCard = lazy(() => import('./BranchChartCard.jsx'))
const periods = [1, 7, 14, 30, 90]

export function BranchCharts({ products, product, onProductChange }) {
  const { t } = usePreferences()
  const [days, setDays] = useState('all')
  const [branchId, setBranchId] = useState('')
  const group = product?.id
  const directory = useFeed({ kind: 'branch-directory' })
  const legacy = useFeed(group && directory.legacy ? { kind: 'branch-legacy', product: group } : null, { refreshOnFocus: true })
  const chart = useFeed(group && directory.rows.length ? { kind: 'branch-chart', group, branchId, days } : null, { refreshOnFocus: true })
  const branches = directory.legacy ? legacy : directory
  const series = directory.legacy
    ? { ...legacy, rows: filterBranchSeries(legacy.rows, branchId, days) }
    : chart
  const status = directory.error || directory.remote.busy ? directory : series

  return <section className="surface mb-5 min-w-0" aria-label={t('Filiallar bo‘yicha narxlar')}>
    <PanelTitle title={t('Filiallar bo‘yicha narxlar')} help={t('Bugungi grafikda har bir o‘zgarish, boshqa davrlarda kunning so‘nggi narxi ko‘rsatiladi.')} />
    <div className="grid gap-3 border-b border-[var(--line)] px-4 pb-4 sm:grid-cols-3">
      <label className="grid min-w-0 gap-1 text-sm font-medium">{t('Filial')}
        <select className="select w-full" aria-label={t('Filial')} disabled={branches.remote.busy || Boolean(branches.error)}
          value={branchId} onChange={(event) => setBranchId(event.target.value)}>
          <option value="">{t('Barcha filiallar')}</option>
          {branches.rows.map(({ id, company, name }) => <option key={id} value={id}>{[company, name].filter(Boolean).join(' · ')}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-medium">{t('Mahsulot')}
        <select className="select w-full" aria-label={t('Mahsulot')} value={group ?? ''} disabled={!products.length}
          onChange={(event) => {
            if (directory.legacy) setBranchId('')
            onProductChange(event.target.value)
          }}>
          {!group && <option value="">{t('Mahsulotlar yo‘q')}</option>}
          {products.map((item) => <option key={item.id} value={item.id}>{displayName(item)}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-medium">{t('Kunlar')}
        <select className="select w-full" aria-label={t('Kunlar')} value={days} onChange={(event) => setDays(event.target.value)}>
          <option value="all">{t('Barcha kunlar')}</option>
          {periods.map((period) => <option key={period} value={period}>{period === 1 ? t('Bugun') : t('So‘nggi {0} kun', period)}</option>)}
        </select>
      </label>
    </div>
    {series.rows.length ? <Suspense fallback={<Loading className="p-4">{t('Grafiklar yuklanmoqda…')}</Loading>}>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3 p-4">
        <ScrollBatch items={series.rows} remote={directory.legacy ? undefined : series.remote}>{(row) => <BranchChartCard key={row.id} row={row} product={product} />}</ScrollBatch>
      </ul>
    </Suspense> : <FeedState feed={status} label={t('Filial grafiklari yuklanmoqda…')}>
      <Empty>{t(group && !directory.legacy
        ? 'Bu tanlovga mos mahsulot biriktirilgan filial topilmadi.'
        : 'Tanlangan davrda filial narxlari bo‘yicha kuzatuv yo‘q.')}</Empty>
    </FeedState>}
    {series.rows.length > 0 && series.error && <button className="btn btn-outline btn-sm m-4" onClick={series.retry}>{t('Qayta urinish')}</button>}
  </section>
}
