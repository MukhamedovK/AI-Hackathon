import { usePreferences } from '../data/preferences.js'
import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Check, FileSpreadsheet, UploadCloud } from 'lucide-react'
import { displayName, sourceLabel, statusLabel, tenth, unitLabel } from '../data/uzbek.js'
import { asMoney, dateLabel, unitPrice } from '../data/market.js'
import { useFeed } from '../data/useFeed.js'
import { commitChange, previewImport, reviewAlert } from '../redux/dashboardSlice.js'
import { Empty, FeedState, PageTitle, PanelTitle, Status } from '../components/Common.jsx'
import { Loading } from '../components/Loading.jsx'
import { BranchPriceHistory } from '../components/BranchPriceHistory.jsx'
import { MarketGuardScan } from '../components/MarketGuardScan.jsx'
import { CompetitionSignals } from '../components/CompetitionSignals.jsx'

const statuses = ['Open', 'Investigating', 'Closed']

export function Alerts() {
  const { t, language } = usePreferences()
  const dispatch = useDispatch()
  const [query, setQuery] = useSearchParams()
  const [status, setStatus] = useState('All')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const feed = useFeed({ kind: 'alerts', status: status === 'All' ? undefined : status })
  const signals = useFeed({ kind: 'competition-signals' })
  const visible = feed.rows
  const focusId = query.get('focus')
  const selected = visible.find((alert) => alert.id === focusId)
  const linked = useFeed(focusId && !selected && !feed.remote.busy ? { kind: 'alerts', focus: focusId } : null)
  const summary = selected ?? linked.rows.find((alert) => alert.id === focusId)
  const details = useFeed(summary?.branch?.id ? { kind: 'alert-detail', focus: focusId } : null)
  const focus = details.rows.find((alert) => alert.id === focusId) ?? summary
  const detailError = details.error || linked.error

  async function review(value) {
    setError('')
    setBusy(true)
    try {
      await dispatch(reviewAlert({ id: focus.id, status: value })).unwrap()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageTitle title={t('Narx ogohlantirishlari')} help={t('Aniqlangan narx o‘zgarishlarini filial bo‘yicha tekshiring.')}>
      <button className="btn btn-outline" type="button" disabled={feed.remote.busy || signals.remote.busy}
        onClick={() => { feed.refresh(); signals.refresh() }}>{t('Yangilash')}</button>
    </PageTitle>
    <CompetitionSignals feed={signals} />
    <MarketGuardScan />
    <div className="catalog-grid">
      <section className="surface min-w-0">
        <PanelTitle title={t('Ogohlantirishlar ro‘yxati')} help={t('{0} ta mos kuzatuv', feed.total)}>
          <select className="select select-sm" aria-label={t('Ogohlantirish holati bo‘yicha filtrlash')} value={status} onChange={(event) => { setStatus(event.target.value); setQuery({}); setError('') }}>
            {['All', ...statuses].map((value) => <option key={value} value={value}>{t(statusLabel(value))}</option>)}
          </select>
        </PanelTitle>
        {feed.error && visible.length > 0 && <button className="btn btn-outline" onClick={feed.retry}>{t('Qayta urinish')}</button>}
        {visible.length ? <ul className="alert-list"><ScrollBatch items={visible} remote={feed.remote}>{(alert) => <li key={alert.id}>
          <button type="button" aria-pressed={alert.id === focusId} onClick={() => { setQuery({ focus: alert.id }); setError('') }}>
            <span className="watch-icon"><ArrowUpRight size={18} /></span>
            <span className="watch-label"><strong>{displayName(alert.product)}</strong><small>
              {[displayName(alert.merchant), alert.branch?.name, dateLabel(alert.current.date, {}, language)].filter(Boolean).join(' · ')}
            </small></span>
            <span className="change-pill">{alert.change > 0 ? '+' : ''}{tenth.format(alert.change, language)}%</span><Status>{alert.status}</Status>
          </button>
        </li>}</ScrollBatch></ul> : <FeedState feed={feed} label={t('Ogohlantirishlar yuklanmoqda…')}>
          <Empty>{t('Bu holatga mos ogohlantirishlar yo‘q.')}</Empty>
        </FeedState>}
      </section>
      {detailError && <div role="alert"><p>{t(detailError)}</p><button className="btn btn-outline" onClick={details.error ? details.retry : linked.retry}>{t('Qayta urinish')}</button></div>}
      {focusId && (feed.remote.busy || linked.remote.busy) && !focus && <Loading className="empty">{t('Ogohlantirish yuklanmoqda…')}</Loading>}
      {focusId && !focus && !feed.remote.busy && !linked.remote.busy && !detailError && <Empty>{t('Ogohlantirish topilmadi.')}</Empty>}
      {focus && <section className="surface min-w-0 self-start">
        <PanelTitle title={displayName(focus.product)} help={[displayName(focus.merchant), focus.branch?.name, focus.region].filter(Boolean).join(' · ')}><Status>{focus.status}</Status></PanelTitle>
        <dl className="evidence-list">
          <div><dt>{t('Avvalgi birlik narxi')}</dt><dd>{asMoney(unitPrice(focus.previous), language)}<small>{dateLabel(focus.previous.date, {}, language)}</small></dd></div>
          <div><dt>{t('Kuzatilgan birlik narxi')}</dt><dd>{asMoney(unitPrice(focus.current), language)}<small>{dateLabel(focus.current.date, {}, language)}</small></dd></div>
          <div><dt>{t('Taqqoslash birligi')}</dt><dd>{t(unitLabel(focus.product.unit))}</dd></div>
          <div><dt>{t('Manba')}</dt><dd>{t(sourceLabel(focus.current.source))}</dd></div>
          <div><dt>{t('Filial')}</dt><dd>{focus.branch?.name ?? t('Ko‘rsatilmagan')}{focus.branch?.address && <small>{focus.branch.address}</small>}</dd></div>
          {focus.category && <div><dt>{t('Toifa')}</dt><dd>{focus.category}</dd></div>}
        </dl>
        <div className="p-5">
          {focus.description && <p className="mb-2 text-sm">{focus.description}</p>}
          {focus.priceHistory?.length > 0 && <div className="mb-4">
            <h3 className="font-semibold">{t('Mahsulotning oxirgi narxlari')}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">{[...focus.priceHistory].reverse().map(({ observedAt, price }, index) =>
              <li className="rounded-lg border px-2 py-1 text-sm" key={`${observedAt}-${index}`}>
                {asMoney(price, language)} <small>{dateLabel(observedAt, {}, language)}</small>
              </li>)}</ul>
          </div>}
          <p className="mb-4 text-sm text-muted">{/^Demo ogohlantirishi\./iu.test(focus.reason ?? '') ? t('Sintetik ma’lumot') : focus.reason}</p>
          <label className="field">{t('Tekshiruv holati')}<select className="select" value={focus.status} disabled={busy} onChange={(event) => review(event.target.value)}>
              {statuses.map((value) => <option key={value} value={value}>{t(statusLabel(value))}</option>)}
            </select>
          </label>
          {error && <p className="mt-3 text-error" role="alert">{t(error)}</p>}
        </div>
        {focus.branch?.id
          ? <BranchPriceHistory productId={focus.product.id} branch={focus.branch} unit={focus.product.unit} />
          : <p className="px-5 pb-5 text-sm text-muted">{t('Bu ogohlantirishda filial ko‘rsatilmagan.')}</p>}
      </section>}
    </div>
  </>
}

export function Imports({ db }) {
  const { t, language } = usePreferences()
  const imports = useFeed({ kind: 'imports' })
  const dispatch = useDispatch()
  const [sourceText, setSourceText] = useState('')
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState([])
  const [selection, setSelection] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function changeText(text) {
    setSourceText(text)
    setPreview([])
    setSelection([])
    setNotice('')
    setError('')
  }

  async function readFile(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 300_000) {
      setError('300 KB dan kichik CSV faylini tanlang.')
      return
    }
    setBusy(true)
    try {
      changeText(await file.text())
      setSource(file.name.slice(0, 150))
    } catch {
      setError('Faylni o‘qib bo‘lmadi.')
    } finally {
      setBusy(false)
    }
  }

  async function validate(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const rows = await dispatch(previewImport({ sourceText, source: source.trim() })).unwrap()
      setPreview(rows)
      setSelection(rows.filter(({ errors }) => !errors.length).map(({ row }) => row))
    } catch (failure) {
      setPreview([])
      setSelection([])
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function publish() {
    setBusy(true)
    setError('')
    try {
      const rows = preview.filter(({ row }) => selection.includes(row))
      await dispatch(commitChange({ action: 'publish', payload: { rows, source: source.trim() } })).unwrap()
      setNotice('Tanlangan qatorlar qayta ishlandi. Saqlangan narxlarni monitoring bo‘limida ko‘rishingiz mumkin.')
      setSelection([])
      setPreview([])
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageTitle title={t('Narxlar importi')} help={t('Sotuvchilarning narx ro‘yxatlarini tekshiring va tasdiqlangan yozuvlarni e’lon qiling.')} />
    <section className="surface mb-5">
      <PanelTitle title={t('Importni tayyorlash')} help={t('Sotuvchi va mahsulot nomlarini ro‘yxat hamda katalog bilan solishtiring.')} />
      <form onSubmit={validate} className="import-form">
        <div className="flex flex-wrap gap-2">
          <label className="btn action-secondary file-picker"><FileSpreadsheet size={17} />{' ' + t('CSV faylini tanlash')}<input className="sr-only" type="file" accept=".csv,text/csv" onChange={readFile} aria-label={t('CSV faylini tanlash')} disabled={busy} />
          </label>
        </div>
        <label className="field">{t('Manba nomi')}<input className="input" value={source} onChange={(event) => setSource(event.target.value)} placeholder={t('Sotuvchining narx ro‘yxati yoki fayl nomi')} maxLength={150} required disabled={busy} /></label>
        <label className="field">{t('CSV matni')}<textarea className="textarea w-full font-mono" rows="5" value={sourceText} onChange={(event) => changeText(event.target.value)} placeholder="merchant,product,price,quantity,date" required disabled={busy} /></label>
        <button className="btn btn-primary justify-self-start" disabled={busy || !sourceText.trim() || !source.trim()}><UploadCloud size={17} />{' ' + t('Importni tekshirish')}</button>
        {error && <p className="text-error" role="alert">{t(error)}</p>}
        {notice && <p className="success-message" role="status"><Check size={17} />{t(notice)} <Link className="text-link" to="/prices">{t('Narxlar monitoringini ochish')}</Link></p>}
      </form>
    </section>
    {preview.length > 0 && <section className="surface mb-5">
      <PanelTitle title={t('Import qatorlarini tekshirish')} help={t('{0} ta tanlandi · {1} ta tuzatish kerak', selection.length, preview.filter(({ errors }) => errors.length).length)}>
        <button className="btn btn-primary" onClick={publish} disabled={busy || !selection.length || !source.trim()}>{t('Tanlanganlarini e’lon qilish')}</button>
      </PanelTitle>
      <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Tanlash')}</th><th>{t('Sotuvchi')}</th><th>{t('Mahsulot')}</th><th>{t('Qadoq narxi')}</th><th>{t('Sana')}</th><th>{t('Tekshiruv natijasi')}</th></tr></thead>
        <tbody><ScrollBatch items={preview} as="tr" columns={6} key={sourceText}>{(row) => <tr key={row.row}>
          <td><input className="checkbox checkbox-primary checkbox-sm" type="checkbox" aria-label={t('{0}-qatorni tanlash', row.row)} disabled={busy || Boolean(row.errors.length)}
            checked={selection.includes(row.row)} onChange={(event) => setSelection(event.target.checked ? [...selection, row.row] : selection.filter((id) => id !== row.row))} /></td>
          <td>{displayName(db.merchants.find(({ id }) => id === row.merchantId)) || row.merchantName}</td><td>{displayName(db.products.find(({ id }) => id === row.productId)) || row.productName}</td><td>{asMoney(row.price, language)}</td><td>{row.date}</td>
          <td><Status>{row.errors.length ? 'Needs review' : 'Ready'}</Status>{row.errors.length > 0 && <small>{row.errors.join(' ')}</small>}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div>
    </section>}
    <section className="surface">
      <PanelTitle title={t('Import tarixi')} />
      {imports.rows.length ? <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Manba')}</th><th>{t('E’lon qilingan vaqt (UTC)')}</th><th>{t('Qo‘shilgan')}</th><th>{t('Yangilangan')}</th></tr></thead>
        <tbody><ScrollBatch items={imports.rows} remote={imports.remote} as="tr" columns={4}>{(item) => <tr key={item.id}>
          <td>{t(sourceLabel(item.source))}</td><td>{dateLabel(item.createdAt, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }, language)}</td>
          <td>{item.added}</td><td>{item.updated}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div> : <FeedState feed={imports} label={t('Import tarixi yuklanmoqda…')}>
        <Empty>{t('Import qilingan narxlar hali e’lon qilinmagan.')}</Empty>
      </FeedState>}
    </section>
  </>
}
