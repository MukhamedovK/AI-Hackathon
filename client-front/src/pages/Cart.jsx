import { Link, useOutletContext } from 'react-router-dom'
import { MapPin, ShoppingBasket, Trash2 } from 'lucide-react'
import { RetailerLogo } from '../components/RetailerLogo.jsx'
import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { money, unit } from '../data/catalog.js'
import { findDemoRetailerPhone } from '../data/retailerBrands.js'

function CartBranchMap({ branch }) {
  const { latitude, longitude } = branch.coordinates ?? {}
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return <p className="cart-map-placeholder muted"><MapPin size={18} aria-hidden="true" /> Xarita nuqtasi mavjud emas.</p>
  }
  const bounds = [longitude - .005, latitude - .003, longitude + .005, latitude + .003]
  const params = new URLSearchParams({ bbox: bounds.join(','), layer: 'mapnik', marker: `${latitude},${longitude}` })
  return <iframe className="cart-map" loading="lazy" title={`${branch.name} filiali xaritasi`}
    src={`https://www.openstreetmap.org/export/embed.html?${params}`} />
}

export function Cart() {
  const { cart, removeFromCart, user } = useOutletContext()
  return <>
    <header className="page-heading">
      <h1>Savatcha</h1>
      {cart.length > 0 && <p>{cart.length} ta taklif · Savatga qo‘shilgan paytdagi narxlar</p>}
    </header>
    {cart.length ? <ul className="cart-list"><ScrollBatch items={cart}>{(item) => {
      const phone = user.role === 'customer' && findDemoRetailerPhone(item.merchant.name)
      return <li key={item.id} className="panel cart-card">
        <div className="cart-info">
          <p className="product-category">{item.category}</p>
          <h2><Link className="cart-product-link" to={`/mahsulot/${encodeURIComponent(item.productId)}`}>{item.name}</Link></h2>
          <p className="cart-price"><strong>{money(item.unitPrice)}</strong> / 1 {unit(item.unit)}</p>
          <div className="cart-shop">
            <RetailerLogo name={item.merchant.name} />
            <div><strong>{item.merchant.name}</strong><p>{item.branch.name}</p>
              <p className="muted">{[item.branch.address, item.merchant.region].filter(Boolean).join(' · ')}</p>
              {phone && <p>Demo telefon <strong className="whitespace-nowrap">{phone}</strong></p>}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm cart-remove" type="button" onClick={() => removeFromCart(item.id)}
            aria-label={`${item.name} · ${item.merchant.name} · ${item.branch.name}: savatdan olib tashlash`}>
            <Trash2 size={15} aria-hidden="true" /> Olib tashlash
          </button>
        </div>
        <CartBranchMap branch={item.branch} />
      </li>
    }}</ScrollBatch></ul>
      : <div className="empty-panel">
        <ShoppingBasket size={28} aria-hidden="true" />
        <p>Savatchangiz bo‘sh.</p><Link to="/" className="btn btn-primary">Mahsulotlarni ko‘rish</Link>
      </div>}
  </>
}
