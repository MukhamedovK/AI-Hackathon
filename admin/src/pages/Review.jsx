import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Check, FileSpreadsheet, UploadCloud } from 'lucide-react'
import { displayName, sourceLabel, statusLabel, tenth, unitLabel } from '../data/uzbek.js'
import { asMoney, dateLabel, unitPrice } from '../data/market.js'
import { useFeed } from '../data/useFeed.js'
import { commitChange, previewImport } from '../store.js'
import { Empty, PageTitle, PanelTitle, Status } from '../components/Common.jsx'

const statuses = ['Open', 'Investigating', 'Closed']

export function Alerts({ db }) {
  const dispatch = useDispatch()
  const [query, setQuery] = useSearchParams()
  const [status, setStatus] = useState('All')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const feed = useFeed({ kind: 'alerts', status: status === 'All' ? undefined : status }, db)
  const visible = feed.rows
  const focusId = query.get('focus')
  const current = visible.find(({ id }) => id === focusId)
  const detail = useFeed(focusId && !current ? { kind: 'alerts', focus: focusId } : null, db)
  const focus = current ?? detail.rows[0] ?? visible[0]

  async function review(value) {
    setError('')
    setBusy(true)
    try {
      await dispatch(commitChange({ action: 'review', payload: { id: focus.id, status: value } })).unwrap()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageTitle title="Narx ogohlantirishlari" help="Sotuvchining avvalgi narxiga nisbatan kamida 12% oshgan birlik narxlarini tekshiring." />
    <div className="catalog-grid">
      <section className="surface min-w-0">
        <PanelTitle title="Ogohlantirishlar ro‘yxati" help={`${feed.total} ta mos kuzatuv`}>
          <select className="select select-sm" aria-label="Ogohlantirish holati bo‘yicha filtrlash" value={status} onChange={(event) => { setStatus(event.target.value); setQuery({}); setError('') }}>
            {['All', ...statuses].map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </PanelTitle>
        {feed.error && <button className="btn btn-outline" onClick={feed.retry}>Qayta urinish</button>}
        {visible.length ? <ul className="alert-list"><ScrollBatch items={visible} remote={feed.remote}>{(alert) => <li key={alert.id}>
          <button type="button" aria-pressed={alert.id === focus?.id} onClick={() => { setQuery({ focus: alert.id }); setError('') }}>
            <span className="watch-icon"><ArrowUpRight size={18} /></span>
            <span className="watch-label"><strong>{displayName(alert.product)}</strong><small>{displayName(alert.merchant)} · {dateLabel(alert.current.date)}</small></span>
            <span className="change-pill">+{tenth.format(alert.change)}%</span><Status>{alert.status}</Status>
          </button>
        </li>}</ScrollBatch></ul> : <Empty>Bu holatga mos ogohlantirishlar yo‘q.</Empty>}
      </section>
      {focus && <section className="surface self-start">
        <PanelTitle title={displayName(focus.product)} help={displayName(focus.merchant)}><Status>{focus.status}</Status></PanelTitle>
        <dl className="evidence-list">
          <div><dt>Avvalgi birlik narxi</dt><dd>{asMoney(unitPrice(focus.previous))}<small>{dateLabel(focus.previous.date)}</small></dd></div>
          <div><dt>Kuzatilgan birlik narxi</dt><dd>{asMoney(unitPrice(focus.current))}<small>{dateLabel(focus.current.date)}</small></dd></div>
          <div><dt>Taqqoslash birligi</dt><dd>{unitLabel(focus.product.unit)}</dd></div>
          <div><dt>Manba</dt><dd>{sourceLabel(focus.current.source)}</dd></div>
        </dl>
        <div className="p-5">
          <p className="mb-4 text-sm text-muted">Bu narx oshishini tekshirish kerak. Xulosa chiqarishdan oldin manba va bozordagi vaziyatni o‘rganing.</p>
          <label className="field">Tekshiruv holati
            <select className="select" value={focus.status} disabled={busy} onChange={(event) => review(event.target.value)}>
              {statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </select>
          </label>
          {error && <p className="mt-3 text-error" role="alert">{error}</p>}
          <Link className="text-link mt-4" to={`/prices?product=${encodeURIComponent(focus.product.id)}`}>Mahsulot narxlari tarixini ko‘rish</Link>
        </div>
      </section>}
    </div>
  </>
}

export function Imports({ db }) {
  const imports = useFeed({ kind: 'imports' }, db)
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
    <PageTitle title="Narxlar importi" help="Sotuvchilarning narx ro‘yxatlarini tekshiring va tasdiqlangan yozuvlarni e’lon qiling." />
    <section className="surface mb-5">
      <PanelTitle title="Importni tayyorlash" help="Sotuvchi va mahsulot nomlarini ro‘yxat hamda katalog bilan solishtiring." />
      <form onSubmit={validate} className="import-form">
        <div className="flex flex-wrap gap-2">
          <label className="btn action-secondary file-picker"><FileSpreadsheet size={17} /> CSV faylini tanlash
            <input className="sr-only" type="file" accept=".csv,text/csv" onChange={readFile} aria-label="CSV faylini tanlash" disabled={busy} />
          </label>
        </div>
        <label className="field">Manba nomi<input className="input" value={source} onChange={(event) => setSource(event.target.value)} placeholder="Sotuvchining narx ro‘yxati yoki fayl nomi" maxLength={150} required disabled={busy} /></label>
        <label className="field">CSV matni<textarea className="textarea w-full font-mono" rows="5" value={sourceText} onChange={(event) => changeText(event.target.value)} placeholder="merchant,product,price,quantity,date" required disabled={busy} /></label>
        <button className="btn btn-primary justify-self-start" disabled={busy || !sourceText.trim() || !source.trim()}><UploadCloud size={17} /> Importni tekshirish</button>
        {error && <p className="text-error" role="alert">{error}</p>}
        {notice && <p className="success-message" role="status"><Check size={17} />{notice} <Link className="text-link" to="/prices">Narxlar monitoringini ochish</Link></p>}
      </form>
    </section>
    {preview.length > 0 && <section className="surface mb-5">
      <PanelTitle title="Import qatorlarini tekshirish" help={`${selection.length} ta tanlandi · ${preview.filter(({ errors }) => errors.length).length} ta tuzatish kerak`}>
        <button className="btn btn-primary" onClick={publish} disabled={busy || !selection.length || !source.trim()}>Tanlanganlarini e’lon qilish</button>
      </PanelTitle>
      <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>Tanlash</th><th>Sotuvchi</th><th>Mahsulot</th><th>Qadoq narxi</th><th>Sana</th><th>Tekshiruv natijasi</th></tr></thead>
        <tbody><ScrollBatch items={preview} as="tr" columns={6} key={sourceText}>{(row) => <tr key={row.row}>
          <td><input className="checkbox checkbox-primary checkbox-sm" type="checkbox" aria-label={`${row.row}-qatorni tanlash`} disabled={busy || Boolean(row.errors.length)}
            checked={selection.includes(row.row)} onChange={(event) => setSelection(event.target.checked ? [...selection, row.row] : selection.filter((id) => id !== row.row))} /></td>
          <td>{displayName(db.merchants.find(({ id }) => id === row.merchantId)) || row.merchantName}</td><td>{displayName(db.products.find(({ id }) => id === row.productId)) || row.productName}</td><td>{asMoney(row.price)}</td><td>{row.date}</td>
          <td><Status>{row.errors.length ? 'Needs review' : 'Ready'}</Status>{row.errors.length > 0 && <small>{row.errors.join(' ')}</small>}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div>
    </section>}
    <section className="surface">
      <PanelTitle title="Import tarixi" />
      {imports.rows.length ? <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>Manba</th><th>E’lon qilingan vaqt (UTC)</th><th>Qo‘shilgan</th><th>Yangilangan</th></tr></thead>
        <tbody><ScrollBatch items={imports.rows} remote={imports.remote} as="tr" columns={4}>{(item) => <tr key={item.id}>
          <td>{sourceLabel(item.source)}</td><td>{dateLabel(item.createdAt, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
          <td>{item.added}</td><td>{item.updated}</td>
        </tr>}</ScrollBatch></tbody>
      </table></div> : <Empty>Import qilingan narxlar hali e’lon qilinmagan.</Empty>}
    </section>
  </>
}
