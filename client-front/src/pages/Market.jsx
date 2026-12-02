import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { Recommendations } from '../components/Recommendations.jsx'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Bookmark, Carrot, Clock3, MapPin, Milk, Package, Search, Star, Store, Wheat } from 'lucide-react'
import { dateText, distanceKm, matchesRegion, money, number, searchText, selectedRegion, unit } from '../data/catalog.js'
import { recordProductOpen, saveFavorite } from '../store.js'

const categoryIcons = { produce: Carrot, staples: Package, dairy: Milk, bakery: Wheat }
const ProductPriceMap = lazy(() => import('./ProductPriceMap.jsx'))

function ProductIcon({ categoryId }) {
  const Icon = categoryIcons[categoryId] ?? Package
  return <span className={`product-icon ${categoryId in categoryIcons ? categoryId : 'other'}`}><Icon size={27} strokeWidth={1.65} aria-hidden="true" /></span>
}

function SaveButton({ product, large }) {
  const dispatch = useDispatch()
  const { user, favoriteBusy } = useSelector((state) => state.customer)
  const savedIds = product.listingIds.filter((id) => user.favoriteIds.includes(id))
  const chosen = savedIds.length > 0
  return <button type="button" aria-pressed={chosen}
    aria-label={`${product.name} — ${chosen ? 'saralanganlardan olib tashlash' : 'saralanganlarga qo‘shish'}`}
    className={large ? 'btn btn-outline save-detail' : 'save-icon'}
    disabled={favoriteBusy}
    onClick={() => dispatch(saveFavorite({ productId: product.id, savedIds, saved: !chosen }))}>
    <Bookmark size={19} fill={chosen ? 'currentColor' : 'none'} />
    {large && (chosen ? 'Saralangan' : 'Saralash')}
  </button>
}

function ProductCards({ items, showDistance = false, remote }) {
  return <ul className="product-grid"><ScrollBatch items={items} remote={remote}>{(product) => <li className="product-card" key={product.id}>
    <div className="product-card-top"><ProductIcon categoryId={product.categoryId} /><SaveButton product={product} /></div>
    <p className="product-category">{product.category}</p>
    <h3><Link className="product-card-link" to={`/mahsulot/${encodeURIComponent(product.id)}`}>{product.name}</Link></h3>
    <div className="product-card-bottom">
      {product.offers.length ? <>
        <span><strong>{money(product.offers[0].unitPrice)}</strong><small>dan / 1 {unit(product.unit)}</small></span>
        <span className="shop-count"><Store size={14} />{product.offerCount ?? product.offers.length} ta taklif</span>
      </> : <span className="muted">Takliflar hali yo‘q</span>}
    </div>
    {showDistance && product.nearest && <p className="muted text-sm">
      {number(product.nearest.km, 1)} km · {product.nearest.branch.name}
    </p>}
  </li>}</ScrollBatch></ul>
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

  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const { catalog, items, location, setLocation, remote } = useOutletContext()
  const recommendations = useSelector((state) => state.customer.recommendations)
  const categoryId = query.get('toifa') ?? ''
  const text = query.get('q') ?? ''
  const regions = catalog.areas
  const region = selectedRegion(regions, query.get('hudud') ?? '')
  const order = query.get('tartib') ?? ''
  const filtered = items
    .filter((item) => (!categoryId || item.categoryId === categoryId) && searchText(`${item.name} ${item.category}`).includes(searchText(text)))
    .map((item) => region ? { ...item, offers: item.offers.filter(({ merchant }) => matchesRegion(merchant, region)) } : item)
    .filter((item) => !region || item.offers.length)
    .map((item) => {
      if (order !== 'nearest' || !location) return item
      let nearest = null
      for (const { branch } of item.offers) {
        const km = distanceKm(location, branch?.coordinates)
        if (km !== null && (!nearest || km < nearest.km)) nearest = { km, branch }
      }
      return { ...item, nearest }
    })
  if (order === 'cheapest') {
    filtered.sort((a, b) => (a.offers[0]?.unitPrice ?? Infinity) - (b.offers[0]?.unitPrice ?? Infinity))
  } else if (order === 'nearest' && location) {
    filtered.sort((a, b) => (a.nearest?.km ?? Infinity) - (b.nearest?.km ?? Infinity))
  } else if (!order && !categoryId && !text && !region) {
    const ranks = new Map(recommendations.flatMap(({ listingIds }, index) => listingIds.map((id) => [id, index])))
    const rank = (item) => Math.min(...item.listingIds.map((id) => ranks.get(id) ?? Infinity))
    filtered.sort((a, b) => rank(a) - rank(b))
  }
  const allSellers = new Set(items.flatMap((item) => item.offers.map(({ merchant }) => merchant.companyId ?? merchant.id))).size

  function locate() {
    if (!navigator.geolocation) {
      setLocationError('Brauzer joylashuvni aniqlash imkonini bermaydi.')
      return
    }
    setLocating(true)
    setLocationError('')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocation({ latitude: coords.latitude, longitude: coords.longitude })
      setLocating(false)
    }, ({ code }) => {
      setLocating(false)
      setLocationError(code === 1 ? 'Joylashuvga ruxsat berilmadi.' : 'Joylashuv aniqlanmadi.')
    }, { timeout: 10000 })
  }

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
    <Recommendations hidden={Boolean(categoryId || text || region || order)} fetchOnMount={false} />
    <section className="market-results">
      <div className="results-header"><div><h2>Mahsulotlar</h2><p>{catalog.total ?? filtered.length} ta natija</p></div>
        <label className="region-filter"><MapPin size={17} aria-hidden="true" />
          <RegionSelect label="Hudud bo‘yicha filtrlash" regions={regions} region={region} onChange={(value) => filter('hudud', value)} />
        </label>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select className="select" aria-label="Mahsulotlarni tartiblash" value={order} onChange={(event) => {
          const value = event.target.value
          filter('tartib', value)
          if (value === 'nearest' && !location && !locating) locate()
        }}>
          <option value="">Tavsiya etilgan</option>
          <option value="cheapest">Eng arzon avval</option>
          <option value="nearest">Eng yaqin avval</option>
        </select>
        {order === 'nearest' && !location && <button className="btn btn-outline" disabled={locating} onClick={locate}>
          {locating ? 'Joylashuv aniqlanmoqda…' : 'Joylashuvimni topish'}
        </button>}
        {order === 'nearest' && locationError && <p className="form-error" role="alert">{locationError}</p>}
        {order === 'nearest' && location && !filtered.some(({ nearest }) => nearest) &&
          <p className="muted" role="status">Bu takliflar uchun filial koordinatalari mavjud emas.</p>}
      </div>
      <div className="category-filter" role="group" aria-label="Mahsulot toifalari">
        <button type="button" aria-pressed={!categoryId} onClick={() => filter('toifa', '')}>Barchasi</button>
        {catalog.categories.map(({ id, name }) =>
          <button type="button" aria-pressed={categoryId === id} onClick={() => filter('toifa', id)} key={id}>{name}</button>)}
      </div>
      {filtered.length ? <ProductCards items={filtered} showDistance={order === 'nearest'} remote={remote} /> : <Empty action={<button className="btn btn-primary btn-sm" onClick={() => setQuery({})}>Filtrlarni tozalash</button>}>
        Qidiruvga mos mahsulot topilmadi.
      </Empty>}
    </section>
  </>
}

export function Saved() {
  const { items, user, remote } = useOutletContext()
  const saved = items.filter((item) => item.listingIds.some((id) => user.favoriteIds.includes(id)))
  return <>
    <div className="page-heading"><h1>Saralangan mahsulotlar</h1><p>{saved.length} ta mahsulot saqlangan.</p></div>
    {saved.length ? <ProductCards items={saved} remote={remote} /> : <Empty action={<Link to="/" className="btn btn-primary">Mahsulotlarni ko‘rish</Link>}>
      Keyinroq narxini tekshirmoqchi bo‘lgan mahsulotlarni saqlang.
    </Empty>}
  </>
}

function OfferList({ offers, product, remote }) {
  if (!offers.length) return <Empty>Tanlangan hududda narxlar topilmadi.</Empty>
  return <ul className="offers"><ScrollBatch items={offers} remote={remote}>{(offer, index) => <li key={offer.id}>
    <div className="offer-shop">
      <span className="offer-icon"><Store size={20} /></span>
      <div><strong>{offer.merchant.name}</strong><p>{offer.merchant.type} · {offer.merchant.region}</p>
        {offer.branch && <p>{offer.branch.name} · {offer.branch.address}</p>}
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
  </li>}</ScrollBatch></ul>
}

export function Product() {
  const { catalog, items, remote } = useOutletContext()
  const { productId } = useParams()
  const [query, setQuery] = useSearchParams()
  const dispatch = useDispatch()
  const product = items.find(({ listingIds }) => listingIds.includes(productId))
  const viewedId = product?.id
  useEffect(() => {
    if (viewedId) dispatch(recordProductOpen(viewedId))
  }, [dispatch, viewedId])
  if (!product) return <Empty action={<Link to="/" className="btn btn-primary">Bozorga qaytish</Link>}>Mahsulot topilmadi.</Empty>
  const regions = catalog.areas
  const region = selectedRegion(regions, query.get('hudud') ?? '')
  const offers = product.offers.filter(({ merchant }) => matchesRegion(merchant, region))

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
          <div><h2>Joriy takliflar</h2><p>{catalog.total ?? offers.length} ta taklif</p></div>
          <RegionSelect label="Takliflar hududi" regions={regions} region={region}
            onChange={(value) => setQuery(value ? { hudud: value } : {}, { replace: true })} />
        </div>
        <OfferList offers={offers} product={product} remote={remote} />
      </section>
      <section className="panel" aria-labelledby="price-map-heading">
        <div className="panel-heading"><div><h2 id="price-map-heading">Xaritadagi narxlar</h2>
          <p>Filial narxini ko‘rish uchun belgini bosing.</p></div></div>
        {catalog.mapOffers?.length
          ? <Suspense fallback={<p className="muted px-5 pb-5" role="status">Xarita yuklanmoqda…</p>}>
            <ProductPriceMap offers={catalog.mapOffers} measure={product.unit} />
          </Suspense>
          : <p className="muted px-5 pb-5">Bu takliflar uchun filial joylashuvlari kiritilmagan.</p>}
      </section>
    </div>
  </>
}
