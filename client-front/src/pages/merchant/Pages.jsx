import { ScrollBatch } from '../../components/ScrollBatch.jsx'
import { Loading } from '../../components/Loading.jsx'
import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { MapPin, Plus, Warehouse } from 'lucide-react'
import { dateText, money, number, unit } from '../../data/catalog.js'
import { messageFor, repository } from '../../data/repository.js'
import { MerchantEditor } from './Forms.jsx'

function Heading({ title, description, children }) {
  return <header className="merchant-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {children && <div className="merchant-actions">{children}</div>}
  </header>
}

function Empty({ children }) {
  return <p className="merchant-empty">{children}</p>
}

function SalesTable({ merchant, rows, remote }) {
  if (!rows.length) return <Empty>Hali sotuv kiritilmagan.</Empty>
  return <div className="merchant-table-scroll"><table className="table merchant-table">
    <thead><tr><th>Sana</th><th>Mahsulot</th><th>Filial</th><th>Miqdor</th><th>Birlik narxi</th></tr></thead>
    <tbody><ScrollBatch items={rows} as="tr" columns={5} remote={remote}>{(sale) => <tr key={sale.id}>
      <td>{dateText(sale.createdAt)}</td>
      <td>{merchant.products.find(({ id }) => id === sale.productId)?.name}</td>
      <td>{merchant.branches.find(({ id }) => id === sale.branchId)?.name}</td>
      <td>{number(sale.quantity, 3)} {unit(sale.unit)}</td>
      <td>{money(sale.priceUzs)}</td>
    </tr>}</ScrollBatch></tbody>
  </table></div>
}

export function MerchantBranches() {
  const { merchant, saving } = useOutletContext()
  const [editor, setEditor] = useState(null)
  return <>
    <Heading title="Filiallar" description="Savdo nuqtalari manzili va har bir filialning qoldig‘ini ko‘ring.">
      <button className="btn btn-primary" disabled={saving} onClick={() => setEditor({ kind: 'branch' })}><Plus size={18} /> Filial qo‘shish</button>
    </Heading>
    {merchant.branches.length ? <div className="merchant-branch-grid"><ScrollBatch items={merchant.branches} as="div">{(branch) => {
      const balances = merchant.balances.filter(({ branchId }) => branchId === branch.id)
      return <section className="panel merchant-branch" key={branch.id}>
        <header><span className="merchant-tint mint"><MapPin size={21} /></span>
          <div><h2>{branch.name}</h2><p>{branch.region} · {branch.address}</p></div>
        </header>
        <div className="merchant-branch-stock">
          <strong>Filial qoldig‘i</strong>
          {balances.length ? <ul><ScrollBatch items={balances}>{(row) => {
            const product = merchant.products.find(({ id }) => id === row.productId)
            return <li key={row.productId}><span>{product.name}</span><span>{number(row.quantity, 3)} {unit(product.unit)}</span></li>
          }}</ScrollBatch></ul> : <p>Qoldiq hali kiritilmagan.</p>}
        </div>
        <footer className="merchant-actions"><button className="btn btn-outline btn-sm" disabled={!merchant.products.length || saving} onClick={() => setEditor({ kind: 'stock', branch })}>
          <Warehouse size={16} /> Qoldiq kiritish
        </button>
          <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => setEditor({ kind: 'branch', branch })}>Tahrirlash</button>
          {branch.coordinates && <a className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer"
            href={`https://www.openstreetmap.org/?mlat=${branch.coordinates.latitude}&mlon=${branch.coordinates.longitude}#map=16/${branch.coordinates.latitude}/${branch.coordinates.longitude}`}>Xaritada ochish</a>}
        </footer>
      </section>
    }}</ScrollBatch></div> : <section className="panel"><Empty>Qoldiqni filialga biriktirish uchun savdo nuqtasi qo‘shing.</Empty></section>}
    {editor && <MerchantEditor editor={editor} merchant={merchant} close={() => setEditor(null)} />}
  </>
}

export function MerchantSales() {
  const { merchant, saving } = useOutletContext()
  return <MerchantSalesPage key={merchant.salesRevision} merchant={merchant} saving={saving} />
}

function MerchantSalesPage({ merchant, saving }) {
  const [editor, setEditor] = useState(null)
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)
  const [error, setError] = useState('')
  const hasStock = merchant.balances.some(({ quantity }) => quantity > 0)
  useEffect(() => {
    const controller = new AbortController()
    repository.sales(offset, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      setPage((previous) => ({ ...result, offset, rows: offset ? [...(previous?.rows ?? []), ...result.rows] : result.rows }))
    }).catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)) })
    return () => controller.abort()
  }, [offset])
  return <>
    <Heading title="Sotuvlar" description="Sotuvlarni qayd eting. Har bir yozuv tegishli filial qoldig‘ini kamaytiradi.">
      <button className="btn btn-primary" disabled={!hasStock || saving} onClick={() => setEditor({ kind: 'sale' })}><Plus size={18} /> Sotuv kiritish</button>
    </Heading>
    {!hasStock && <section className="merchant-start-panel"><p>Sotuvni qayd etish uchun avval filialga mahsulot qoldig‘ini kiriting.</p>
      <Link className="btn btn-outline btn-sm" to="/sotuvchi/mahsulotlar">Mahsulotlar</Link></section>}
    <section className="panel">
      <div className="merchant-panel-title"><h2>Sotuv tarixi</h2><span>{page?.total ?? 0} ta yozuv</span></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {page ? <SalesTable merchant={merchant} rows={page.rows}
        remote={{ hasMore: !error && page.nextOffset != null, busy: !error && page.offset !== offset, load: () => setOffset(page.nextOffset) }} />
        : !error && <Loading className="merchant-empty">Sotuvlar yuklanmoqda…</Loading>}
    </section>
    {editor && <MerchantEditor editor={editor} merchant={merchant} close={() => setEditor(null)} />}
  </>
}
