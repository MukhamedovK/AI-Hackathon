import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Package } from 'lucide-react'
import { money, number, unit } from '../data/catalog.js'
import { recommendationKey } from '../store.js'
import { RetailerLogo } from './RetailerLogo.jsx'
import { Loading } from './Loading.jsx'

export function Recommendations({ position }) {
  const entry = useSelector((state) => state.customer.recommendations[recommendationKey(position)])
  const products = entry?.data ?? []
  const loading = Boolean(entry?.requestId)
  const visible = products.filter(({ offers }) => offers.some(({ distanceKm }) => Number.isFinite(distanceKm)))
  if (!visible.length) return loading ? <Loading className="empty-panel">Tavsiyalar yuklanmoqda…</Loading> : null
  return <section className="recommendations" aria-label="Tavsiya etilgan mahsulotlar">
    <h2>Tavsiya etilgan mahsulotlar</h2>
    <ul className="recommendation-list">
      {visible.map((product) => {
        const branches = product.offers.filter(({ branch, distanceKm }) => branch && Number.isFinite(distanceKm))
          .sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 3)
        return <li key={product.id} className="recommendation-card">
          <div className="recommendation-product">
            <span className="product-icon"><Package size={27} strokeWidth={1.65} aria-hidden="true" /></span>
            <div>
              <p className="product-category">{product.category}</p>
              <h3><Link className="product-card-link" to={`/mahsulot/${encodeURIComponent(product.id)}`}>{product.name}</Link></h3>
              <p><strong>{money(product.offers[0].unitPrice)}</strong><small> dan / 1 {unit(product.unit)}</small></p>
            </div>
          </div>
          <div className="recommendation-branches">
            <h4>Eng yaqin filiallar</h4>
            {branches.length ? <ol>{branches.map(({ id, branch, merchant, unitPrice, distanceKm }) => <li key={id}>
              <div className="recommendation-company"><RetailerLogo name={merchant.name} compact /><p>{merchant.name}</p></div>
              <p>{branch.name} · {merchant.region}</p>
              {branch.address && <p>{branch.address}</p>}
              <strong>{money(unitPrice)}</strong>
              <p>{number(distanceKm, 1)} km</p>
            </li>)}</ol> : <p>Filial ma’lumotlari mavjud emas.</p>}
          </div>
        </li>
      })}
    </ul>
  </section>
}
