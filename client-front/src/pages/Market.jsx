import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Bookmark, Carrot, Clock3, MapPin, Milk, Package, Search, Star, Store, Wheat } from 'lucide-react'
import { dateText, matchesRegion, money, number, regionOptions, searchText, selectedRegion, unit } from '../data/catalog.js'
import { loadRecommendations, recordProductOpen, saveFavorite } from '../store.js'

const categoryIcons = { produce: Carrot, staples: Package, dairy: Milk, bakery: Wheat }

function ProductIcon({ categoryId }) {
  const Icon = categoryIcons[categoryId] ?? Package
  return <span className={`product-icon ${categoryId in categoryIcons ? categoryId : 'other'}`}><Icon size={27} strokeWidth={1.65} aria-hidden="true" /></span>
}

function SaveButton({ product, large }) {
  const dispatch = useDispatch()
  const { user, favoriteBusy } = useSelector((state) => state.customer)
  const chosen = user.favoriteIds.includes(product.id)
  return <button type="button" aria-pressed={chosen}
    aria-label={`${product.name} — ${chosen ? 'saralanganlardan olib tashlash' : 'saralanganlarga qo‘shish'}`}
    className={large ? 'btn btn-outline save-detail' : 'save-icon'}
    disabled={favoriteBusy}
    onClick={() => dispatch(saveFavorite({ productId: product.id, saved: !chosen }))}>
    <Bookmark size={19} fill={chosen ? 'currentColor' : 'none'} />
    {large && (chosen ? 'Saralangan' : 'Saralash')}
  </button>
}

function ProductCards({ items, region = '' }) {
  return <ul className="product-grid">{items.map((product) => <li className="product-card" key={product.id}>
    <div className="product-card-top"><ProductIcon categoryId={product.categoryId} /><SaveButton product={product} /></div>
    <p className="product-category">{product.category}</p>
    <h3><Link className="product-card-link" to={`/mahsulot/${encodeURIComponent(product.id)}${region ? `?hudud=${encodeURIComponent(region)}` : ''}`}>{product.name}</Link></h3>
    <div className="product-card-bottom">
      {product.offers.length ? <>
        <span><strong>{money(product.offers[0].unitPrice)}</strong><small>dan / 1 {unit(product.unit)}</small></span>
        <span className="shop-count"><Store size={14} />{product.offers.length} ta sotuvchi</span>
      </> : <span className="muted">Takliflar hali yo‘q</span>}
    </div>
  </li>)}</ul>
}

function Empty({ children, action }) {
  return <div className="empty-panel"><Package size={27} aria-hidden="true" /><p>{children}</p>{action}</div>
}

function RegionSelect({ label, regions, region, onChange }) {
  return <select className="select" aria-label={label} value={region?.code ?? ''} onChange={(event) => onChange(event.target.value)}>
    <option value="">Barcha hududlar</option>
    {region && !regions.some(({ code }) => code === region.code) && <option value={region.code}>{region.name}</option>}
    {regions.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
  </select>
}

export function Market() {
  const [query, setQuery] = useSearchParams()
  const { catalog, items, user } = useOutletContext()
  const dispatch = useDispatch()
  const recommendations = useSelector((state) => state.customer.recommendations)
  const isCustomer = user.role === 'customer'
  useEffect(() => {
    if (isCustomer) dispatch(loadRecommendations())
  }, [dispatch, isCustomer])
  const categoryId = query.get('toifa') ?? ''
  const text = query.get('q') ?? ''
  const regions = regionOptions(catalog)
  const region = selectedRegion(regions, query.get('hudud') ?? '')
  const filtered = items
    .filter((item) => (!categoryId || item.categoryId === categoryId) && searchText(`${item.name} ${item.category}`).includes(searchText(text)))
    .map((item) => region ? { ...item, offers: item.offers.filter(({ merchant }) => matchesRegion(merchant, region)) } : item)
    .filter((item) => !region || item.offers.length)
  const allSellers = new Set(items.flatMap((item) => item.offers.map(({ merchantId }) => merchantId))).size
  const byId = new Map(items.map((item) => [item.id, item]))
  const recommended = recommendations.map(({ productId }) => byId.get(productId)).filter((item) => item?.offers.length)

  function filter(key, value) {
    const next = new URLSearchParams(query)
    if (value) next.set(key, value)
    else next.delete(key)
    setQuery(next, { replace: true })
  }

  return <>
    <section className="market-hero">
      <div className="hero-main">
        <h1>Mahsulot narxlarini solishtiring</h1>
        <p>Bozorlar va do‘konlardagi takliflarni bir joyda ko‘ring.</p>
        <label className="input market-search"><Search size={21} aria-hidden="true" />
          <input aria-label="Mahsulot qidirish" placeholder="Mahsulot qidiring, masalan, kartoshka" value={text} onChange={(event) => filter('q', event.target.value)} />
        </label>
      </div>
      <dl className="hero-counts">
        <div><dt>Mahsulotlar</dt><dd>{items.length}</dd></div>
        <div><dt>Sotuvchilar</dt><dd>{allSellers}</dd></div>
      </dl>
    </section>
    {isCustomer && !categoryId && !text && !region && recommended.length > 0 &&
      <section className="market-results" aria-labelledby="recommendation-heading">
        <div className="results-header"><h2 id="recommendation-heading">Ko‘p ko‘rilgan mahsulotlar</h2></div>
        <ProductCards items={recommended} />
      </section>}
    <section className="market-results">
      <div className="results-header"><div><h2>Mahsulotlar</h2><p>{filtered.length} ta natija</p></div>
        <label className="region-filter"><MapPin size={17} aria-hidden="true" />
          <RegionSelect label="Hudud bo‘yicha filtrlash" regions={regions} region={region} onChange={(value) => filter('hudud', value)} />
        </label>
      </div>
      <div className="category-filter" role="group" aria-label="Mahsulot toifalari">
        <button type="button" aria-pressed={!categoryId} onClick={() => filter('toifa', '')}>Barchasi</button>
        {catalog.categories.map(({ id, name }) =>
          <button type="button" aria-pressed={categoryId === id} onClick={() => filter('toifa', id)} key={id}>{name}</button>)}
      </div>
      {filtered.length ? <ProductCards items={filtered} region={region?.code} /> : <Empty action={<button className="btn btn-primary btn-sm" onClick={() => setQuery({})}>Filtrlarni tozalash</button>}>
        Qidiruvga mos mahsulot topilmadi.
      </Empty>}
    </section>
  </>
}

export function Saved() {
  const { items, user } = useOutletContext()
  const saved = items.filter((item) => user.favoriteIds.includes(item.id))
  return <>
    <div className="page-heading"><h1>Saralangan mahsulotlar</h1><p>{saved.length} ta mahsulot saqlangan.</p></div>
    {saved.length ? <ProductCards items={saved} /> : <Empty action={<Link to="/" className="btn btn-primary">Mahsulotlarni ko‘rish</Link>}>
      Keyinroq narxini tekshirmoqchi bo‘lgan mahsulotlarni saqlang.
    </Empty>}
  </>
}

function OfferList({ offers, product }) {
  if (!offers.length) return <Empty>Tanlangan hududda narxlar topilmadi.</Empty>
  return <ul className="offers">{offers.map((offer, index) => <li key={offer.id}>
    <div className="offer-shop">
      <span className="offer-icon"><Store size={20} /></span>
      <div><strong>{offer.merchant.name}</strong><p>{offer.merchant.type} · {offer.merchant.region}</p>
        <span className="offer-meta"><Clock3 size={14} /> {dateText(offer.date)}
          {offer.merchant.rating !== null && <><Star size={14} /> {number(offer.merchant.rating, 1)} / 5</>}
        </span>
      </div>
    </div>
    <div className="offer-price">
      {index === 0 && <span className="best-offer">Eng arzon</span>}
      <strong>{money(offer.unitPrice)}</strong><small>1 {unit(product.unit)} uchun</small>
      <small>{number(offer.quantity, 3)} {unit(product.unit)}: {money(offer.price)}</small>
    </div>
  </li>)}</ul>
}

export function Product() {
  const { catalog, items } = useOutletContext()
  const { productId } = useParams()
  const [query, setQuery] = useSearchParams()
  const [showAll, setShowAll] = useState(false)
  const dispatch = useDispatch()
  const product = items.find(({ id }) => id === productId)
  const viewedId = product?.id
  useEffect(() => {
    if (viewedId) dispatch(recordProductOpen(viewedId))
  }, [dispatch, viewedId])
  if (!product) return <Empty action={<Link to="/" className="btn btn-primary">Bozorga qaytish</Link>}>Mahsulot topilmadi.</Empty>
  const regions = regionOptions(catalog, product.offers.map(({ merchant }) => merchant))
  const region = selectedRegion(regions, query.get('hudud') ?? '')
  const offers = product.offers.filter(({ merchant }) => matchesRegion(merchant, region))
  const history = product.history.filter(({ merchant }) => matchesRegion(merchant, region))

  return <>
    <Link className="back-link" to="/"><ArrowLeft size={16} /> Barcha mahsulotlar</Link>
    <section className="product-heading">
      <div className="product-heading-main"><ProductIcon categoryId={product.categoryId} />
        <div><p className="product-category">{product.category}</p><h1>{product.name}</h1>
          <p>Takliflar 1 {unit(product.unit)} narxi bo‘yicha tartiblangan.</p></div>
      </div>
      <SaveButton product={product} large />
    </section>
    <div className="product-detail-grid">
      <section className="panel">
        <div className="panel-heading">
          <div><h2>Joriy takliflar</h2><p>{offers.length} ta sotuvchi</p></div>
          <RegionSelect label="Takliflar hududi" regions={regions} region={region}
            onChange={(value) => setQuery(value ? { hudud: value } : {}, { replace: true })} />
        </div>
        <OfferList offers={offers} product={product} />
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Narxlar tarixi</h2><p>1 {unit(product.unit)} uchun qayd etilgan narxlar</p></div></div>
        {history.length ? <div className="overflow-x-auto"><table className="table price-history">
          <thead><tr><th>Sana</th><th>Sotuvchi</th><th>Narx</th></tr></thead>
          <tbody>{history.slice(0, showAll ? history.length : 8).map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.merchant.name}<small>{entry.source === 'Merchant listing' ? 'Sotuvchi e’loni' : entry.source}</small></td><td>{money(entry.unitPrice)}</td></tr>)}</tbody>
        </table></div> : <p className="muted px-5 pb-5">Narxlar tarixi hali mavjud emas.</p>}
        {history.length > 8 && <button className="btn btn-ghost show-history" onClick={() => setShowAll(!showAll)}>{showAll ? 'Qisqartirish' : 'Barcha yozuvlarni ko‘rsatish'}</button>}
      </section>
    </div>
  </>
}
