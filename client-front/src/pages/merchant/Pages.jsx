import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Boxes, ClipboardList, MapPin, PackagePlus, Pencil, Plus, Star, Warehouse } from 'lucide-react'
import { dateText, money, number, unit } from '../../data/catalog.js'
import { quantityLabel, totalFor } from '../../data/merchant.js'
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

function SalesTable({ merchant, rows = merchant.sales }) {
  if (!rows.length) return <Empty>Hali sotuv kiritilmagan.</Empty>
  return <div className="merchant-table-scroll"><table className="table merchant-table">
    <thead><tr><th>Sana</th><th>Mahsulot</th><th>Filial</th><th>Miqdor</th><th>Birlik narxi</th></tr></thead>
    <tbody>{rows.map((sale) => <tr key={sale.id}>
      <td>{dateText(sale.createdAt)}</td>
      <td>{merchant.products.find(({ id }) => id === sale.productId)?.name}</td>
      <td>{merchant.branches.find(({ id }) => id === sale.branchId)?.name}</td>
      <td>{number(sale.quantity, 3)} {unit(sale.unit)}</td>
      <td>{money(sale.priceUzs)}</td>
    </tr>)}</tbody>
  </table></div>
}

export function MerchantOverview() {
  const { merchant } = useOutletContext()
  const metrics = [
    { label: 'Sotilgan mahsulotlar', value: quantityLabel(merchant.sales, merchant.products) || '0', detail: `${merchant.sales.length} ta sotuv yozuvi`, icon: ClipboardList, color: 'mint' },
    { label: 'Jami qoldiq', value: quantityLabel(merchant.balances, merchant.products) || '0', detail: 'Barcha filiallar bo‘yicha', icon: Warehouse, color: 'blue' },
    { label: 'Mahsulotlar', value: number(merchant.products.length), detail: `${merchant.branches.length} ta filial`, icon: Boxes, color: 'purple' },
    { label: 'Kompaniya reytingi', value: `${number(merchant.profile.rating, 1)} / 5`, detail: 'Kompaniya kiritgan baho', icon: Star, color: 'gold' },
  ]
  return <>
    <Heading title="Umumiy ko‘rinish" description={merchant.profile.company_name}>
      <Link className="btn btn-primary" to="/sotuvchi/mahsulotlar"><PackagePlus size={18} /> Mahsulotlar</Link>
    </Heading>
    <dl className="merchant-metrics">
      {metrics.map(({ label, value, detail, icon: Icon, color }) => <div className="panel merchant-metric" key={label}>
        <div className="merchant-metric-top"><dt>{label}</dt><span className={`merchant-tint ${color}`}><Icon size={19} /></span></div>
        <dd>{value}</dd><small>{detail}</small>
      </div>)}
    </dl>
    {(!merchant.branches.length || !merchant.products.length) && <section className="merchant-start-panel">
      <div><h2>Ombor hisobini boshlang</h2><p>Qoldiq kiritish uchun kamida bitta mahsulot va bitta filial kerak.</p></div>
      <div className="merchant-actions">
        {!merchant.branches.length && <Link className="btn btn-sm btn-outline" to="/sotuvchi/filiallar"><MapPin size={16} /> Filiallar</Link>}
        {!merchant.products.length && <Link className="btn btn-sm btn-outline" to="/sotuvchi/mahsulotlar"><Boxes size={16} /> Mahsulotlar</Link>}
      </div>
    </section>}
    <div className="merchant-overview-grid">
      <section className="panel">
        <div className="merchant-panel-title"><h2>So‘nggi sotuvlar</h2><Link className="merchant-text-link" to="/sotuvchi/sotuvlar">Barcha sotuvlar</Link></div>
        <SalesTable merchant={merchant} rows={merchant.sales.slice(0, 5)} />
      </section>
      <section className="panel">
        <div className="merchant-panel-title"><h2>Kompaniya profili</h2></div>
        <dl className="merchant-info-list">
          <div><dt>Kompaniya nomi</dt><dd>{merchant.profile.company_name}</dd></div>
          <div><dt>Elektron pochta</dt><dd>{merchant.profile.email}</dd></div>
          <div><dt>Reyting</dt><dd>{number(merchant.profile.rating, 1)} / 5</dd></div>
        </dl>
      </section>
    </div>
  </>
}

export function MerchantProducts() {
  const { merchant, saving } = useOutletContext()
  const [editor, setEditor] = useState(null)
  const hasInventoryItems = merchant.branches.length && merchant.products.length
  return <>
    <Heading title="Mahsulotlar" description="Birlik narxi, reytingi va filiallar bo‘yicha qoldiqni boshqaring.">
      <button className="btn btn-outline" disabled={!hasInventoryItems || saving} onClick={() => setEditor({ kind: 'stock' })}><Warehouse size={17} /> Qoldiq kiritish</button>
      <button className="btn btn-primary" disabled={saving} onClick={() => setEditor({ kind: 'product' })}><Plus size={18} /> Mahsulot qo‘shish</button>
    </Heading>
    <section className="panel">
      <div className="merchant-panel-title"><h2>Mahsulotlar ro‘yxati</h2><span>{merchant.products.length} ta mahsulot</span></div>
      {merchant.products.length ? <div className="merchant-table-scroll"><table className="table merchant-table">
        <thead><tr><th>Mahsulot</th><th>Birlik narxi</th><th>Qoldiq</th><th>Sotilgan</th><th>Reyting</th><th><span className="sr-only">Amallar</span></th></tr></thead>
        <tbody>{merchant.products.map((product) => <tr key={product.id}>
          <td><strong>{product.name}</strong><small>{merchant.categories.find(({ id }) => id === product.categoryId)?.name}</small></td>
          <td>{money(product.priceUzs)} / {unit(product.unit)}</td>
          <td>{number(totalFor(merchant.balances, product.id), 3)} {unit(product.unit)}</td>
          <td>{number(totalFor(merchant.sales, product.id), 3)} {unit(product.unit)}</td>
          <td>{product.rating === null ? 'Baholanmagan' : <span className="merchant-rating"><Star size={15} />{number(product.rating, 1)} / 5</span>}</td>
          <td><div className="merchant-row-actions">
            <button className="btn btn-ghost btn-sm btn-square" disabled={saving} aria-label={`${product.name} — tahrirlash`}
              onClick={() => setEditor({ kind: 'product', product })}><Pencil size={16} /></button>
            <button className="btn btn-ghost btn-sm btn-square" disabled={!merchant.branches.length || saving} aria-label={`${product.name} — qoldiq kiritish`}
              onClick={() => setEditor({ kind: 'stock', product })}><Warehouse size={16} /></button>
          </div></td>
        </tr>)}</tbody>
      </table></div> : <Empty>Hisobni boshlash uchun mahsulot qo‘shing.</Empty>}
    </section>
    {editor && <MerchantEditor editor={editor} merchant={merchant} close={() => setEditor(null)} />}
  </>
}

export function MerchantBranches() {
  const { merchant, saving } = useOutletContext()
  const [editor, setEditor] = useState(null)
  return <>
    <Heading title="Filiallar" description="Savdo nuqtalari manzili va har bir filialning qoldig‘ini ko‘ring.">
      <button className="btn btn-primary" disabled={saving} onClick={() => setEditor({ kind: 'branch' })}><Plus size={18} /> Filial qo‘shish</button>
    </Heading>
    {merchant.branches.length ? <div className="merchant-branch-grid">{merchant.branches.map((branch) => {
      const balances = merchant.balances.filter(({ branchId }) => branchId === branch.id)
      return <section className="panel merchant-branch" key={branch.id}>
        <header><span className="merchant-tint mint"><MapPin size={21} /></span>
          <div><h2>{branch.name}</h2><p>{branch.region} · {branch.address}</p></div>
        </header>
        <div className="merchant-branch-stock">
          <strong>Filial qoldig‘i</strong>
          {balances.length ? <ul>{balances.map((row) => {
            const product = merchant.products.find(({ id }) => id === row.productId)
            return <li key={row.productId}><span>{product.name}</span><span>{number(row.quantity, 3)} {unit(product.unit)}</span></li>
          })}</ul> : <p>Qoldiq hali kiritilmagan.</p>}
        </div>
        <footer><button className="btn btn-outline btn-sm" disabled={!merchant.products.length || saving} onClick={() => setEditor({ kind: 'stock', branch })}>
          <Warehouse size={16} /> Qoldiq kiritish
        </button></footer>
      </section>
    })}</div> : <section className="panel"><Empty>Qoldiqni filialga biriktirish uchun savdo nuqtasi qo‘shing.</Empty></section>}
    {editor && <MerchantEditor editor={editor} merchant={merchant} close={() => setEditor(null)} />}
  </>
}

export function MerchantSales() {
  const { merchant, saving } = useOutletContext()
  const [editor, setEditor] = useState(null)
  const hasStock = merchant.balances.some(({ quantity }) => quantity > 0)
  return <>
    <Heading title="Sotuvlar" description="Sotuvlarni qayd eting. Har bir yozuv tegishli filial qoldig‘ini kamaytiradi.">
      <button className="btn btn-primary" disabled={!hasStock || saving} onClick={() => setEditor({ kind: 'sale' })}><Plus size={18} /> Sotuv kiritish</button>
    </Heading>
    {!hasStock && <section className="merchant-start-panel"><p>Sotuvni qayd etish uchun avval filialga mahsulot qoldig‘ini kiriting.</p>
      <Link className="btn btn-outline btn-sm" to="/sotuvchi/mahsulotlar">Mahsulotlar</Link></section>}
    <section className="panel">
      <div className="merchant-panel-title"><h2>Sotuv tarixi</h2><span>{quantityLabel(merchant.sales, merchant.products) || '0'} · {merchant.sales.length} ta yozuv</span></div>
      <SalesTable merchant={merchant} />
    </section>
    {editor && <MerchantEditor editor={editor} merchant={merchant} close={() => setEditor(null)} />}
  </>
}
