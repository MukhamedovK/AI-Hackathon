import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Package, Store } from 'lucide-react'
import { money, unit } from '../data/catalog.js'
import { loadRecommendations } from '../store.js'

export function Recommendations({ hidden = false, fetchOnMount = true }) {
  const dispatch = useDispatch()
  const products = useSelector((state) => state.customer.recommendations)
  useEffect(() => {
    if (!hidden && fetchOnMount) dispatch(loadRecommendations())
  }, [dispatch, hidden, fetchOnMount])

  if (hidden || !products.length) return null
  return <section className="recommendations" aria-label="Tavsiya etilgan mahsulotlar">
    <h2>Tavsiya etilgan mahsulotlar</h2>
    <ul className="recommendation-list">
      {products.map((product) => {
        const branches = product.offers.filter(({ branch }) => branch).slice(0, 3)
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
            <h4>Eng arzon filiallar</h4>
            {branches.length ? <ol>{branches.map(({ id, branch, merchant, unitPrice }) => <li key={id}>
              <p className="recommendation-company"><Store size={14} aria-hidden="true" />{merchant.name}</p>
              <p>{branch.name} · {merchant.region}</p>
              {branch.address && <p>{branch.address}</p>}
              <strong>{money(unitPrice)}</strong>
            </li>)}</ol> : <p>Filial ma’lumotlari mavjud emas.</p>}
          </div>
        </li>
      })}
    </ul>
  </section>
}
