import { ScrollBatch } from './ScrollBatch.jsx'
import { Loading } from './Loading.jsx'
import { useEffect, useRef } from 'react'
import { ArrowDownToLine, X } from 'lucide-react'
import { decimal, displayName, sourceLabel, statusLabel, unitLabel } from '../data/uzbek.js'
import { asMoney, dateLabel, unitPrice } from '../data/market.js'

export function PageTitle({ title, help, children }) {
  return <div className="page-title"><div><h1>{title}</h1><p>{help}</p></div>{children && <div className="page-actions">{children}</div>}</div>
}

export function PanelTitle({ title, help, children }) {
  return <div className="panel-title"><div><h2>{title}</h2>{help && <p>{help}</p>}</div>{children}</div>
}

const tagColors = {
  Active: 'good', Archived: 'quiet', Open: 'hot', Investigating: 'warn', Closed: 'good', Ready: 'good', 'Needs review': 'warn',
}
export function Status({ children }) {
  return <span className={`status-pill ${tagColors[children] || 'quiet'}`}>{statusLabel(children)}</span>
}

export function Empty({ children }) {
  return <p className="empty">{children}</p>
}

export function FeedState({ feed, label, className = 'empty', children }) {
  if (feed.rows.length) return children
  if (feed.remote.busy) return <Loading className={className}>{label}</Loading>
  if (feed.error) return <div className={className} role="alert">
    <p>{feed.error}</p><button type="button" className="btn btn-outline btn-sm mt-2" onClick={feed.retry}>Qayta urinish</button>
  </div>
  return children
}

export function OffersTable({ db, offers, remote }) {
  const products = Object.fromEntries(db.products.map((item) => [item.id, item]))
  const merchants = Object.fromEntries(db.merchants.map((item) => [item.id, item]))
  if (!offers.length) return remote?.busy
    ? <Loading className="empty">Takliflar yuklanmoqda…</Loading>
    : <Empty>Filtrlarga mos narx yozuvlari topilmadi.</Empty>
  return <div className="table-scroll"><table className="table market-table">
    <thead><tr><th>Mahsulot</th><th>Sotuvchi</th><th>Qadoq narxi</th><th>Birlik narxi</th><th>Kuzatuv sanasi</th><th>Manba</th></tr></thead>
    <tbody><ScrollBatch items={offers} as="tr" columns={6} remote={remote}>{(item) => <tr key={item.id}>
      <td className="font-semibold">{displayName(products[item.productId]) || item.productId}</td>
      <td>{displayName(merchants[item.merchantId]) || item.merchantId}</td>
      <td className="whitespace-nowrap">{asMoney(item.price)}<small>{decimal.format(item.quantity)} {unitLabel(products[item.productId]?.unit)}</small></td>
      <td className="font-medium whitespace-nowrap">{asMoney(unitPrice(item))}<small>1 {unitLabel(products[item.productId]?.unit)} uchun</small></td>
      <td className="whitespace-nowrap">{dateLabel(item.date)}</td><td>{sourceLabel(item.source)}</td>
    </tr>}</ScrollBatch></tbody>
  </table></div>
}

function csvCell(value) {
  const safe = /^[=+@-]/.test(String(value)) ? "'" + value : value
  return '"' + String(safe).replaceAll('"', '""') + '"'
}

function downloadCsv(db, offers) {
  const rows = [['Mahsulot', 'Sotuvchi', 'Sana', 'Narx (so‘m)', 'Miqdor', 'Birlik', 'Birlik narxi (so‘m)', 'Manba']]
  for (const offer of offers) {
    const product = db.products.find(({ id }) => id === offer.productId)
    const merchant = db.merchants.find(({ id }) => id === offer.merchantId)
    rows.push([displayName(product), displayName(merchant), offer.date, offer.price, offer.quantity, unitLabel(product.unit), unitPrice(offer).toFixed(2), sourceLabel(offer.source)])
  }
  const blob = new Blob([rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'marketwatch-narxlar.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ExportPrices({ db, offers }) {
  return <button className="btn btn-outline action-secondary" type="button" disabled={!offers.length} onClick={() => downloadCsv(db, offers)}>
    <ArrowDownToLine size={17} /> Yuklangan yozuvlarni CSV qilish
  </button>
}

export function Editor({ title, close, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  return <dialog ref={dialog} className="modal" onClose={close} aria-labelledby="editor-title">
    <div className="modal-box editor">
      <div className="mb-5 flex items-center justify-between"><h2 id="editor-title">{title}</h2>
        <button className="btn btn-square btn-ghost btn-sm" type="button" onClick={close} aria-label="Tahrirlash oynasini yopish"><X size={18} /></button>
      </div>
      {children}
    </div>
    <form method="dialog" className="modal-backdrop"><button aria-label="Tahrirlash oynasini yopish">Yopish</button></form>
  </dialog>
}
