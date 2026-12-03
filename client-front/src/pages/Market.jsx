import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { Recommendations } from '../components/Recommendations.jsx'
import { RetailerLogo } from '../components/RetailerLogo.jsx'
import { findDemoRetailerPhone, findRetailerBrand } from '../data/retailerBrands.js'
import { lazy, Suspense, useEffect } from 'react'
import { Loading } from '../components/Loading.jsx'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Carrot, Check, Clock3, MapPin, Milk, Package, Search, ShoppingBasket, Star, Store, Wheat } from 'lucide-react'
import { dateText, distanceKm, matchesRegion, money, number, searchText, selectedRegion, unit } from '../data/catalog.js'
import { cartItemKey } from '../data/useShopperCart.js'
import { recordProductOpen } from '../store.js'

const categoryIcons = { produce: Carrot, staples: Package, dairy: Milk, bakery: Wheat }
const ProductPriceMap = lazy(() => import('./ProductPriceMap.jsx'))

function ProductIcon({ categoryId }) {
  const Icon = categoryIcons[categoryId] ?? Package
  return <span className={`product-icon ${categoryId in categoryIcons ? categoryId : 'other'}`}><Icon size={27} strokeWidth={1.65} aria-hidden="true" /></span>
}

function ProductCards({ items, showDistance = false, remote }) {
  return <ul className="product-grid"><ScrollBatch items={items} remote={remote}>{(product) => <li className="product-card" key={product.id}>
    <div className="product-card-top"><ProductIcon categoryId={product.categoryId} /></div>
    <p className="product-category">{product.category}</p>
    <h3><Link className="product-card-link" to={`/mahsulot/${encodeURIComponent(product.id)}`}>{product.name}</Link></h3>
    <div className="product-card-bottom">
      {product.offers.length ? <>
        <span><strong>{money(product.nearest?.unitPrice ?? product.offers[0].unitPrice)}</strong>
          <small>{product.nearest ? '/ 1' : 'dan / 1'} {unit(product.unit)}</small></span>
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

  const { catalog, facets, items, user, location, locate, locating, locationError, remote } = useOutletContext()
  const categoryId = query.get('toifa') ?? ''
  const text = query.get('q') ?? ''
  const regions = facets.areas
  const region = selectedRegion(regions, query.get('hudud') ?? '')
  const order = query.get('tartib') ?? ''
  const isCustomer = user.role === 'customer'
  const byDistance = order === 'nearest' || (!order && isCustomer && Boolean(location))
  const filtered = items
    .filter((item) => (!categoryId || item.categoryId === categoryId) && searchText(`${item.name} ${item.category}`).includes(searchText(text)))
    .map((item) => region ? { ...item, offers: item.offers.filter(({ merchant }) => matchesRegion(merchant, region)) } : item)
    .filter((item) => !region || item.offers.length)
    .map((item) => {
      if (!byDistance || !location) return item
      let nearest = null
      for (const { branch, unitPrice } of item.offers) {
        const km = distanceKm(location, branch?.coordinates)
        if (km !== null && (!nearest || km < nearest.km)) nearest = { km, branch, unitPrice }
      }
      return { ...item, nearest }
    })
  if (order === 'cheapest') {
    filtered.sort((a, b) => (a.offers[0]?.unitPrice ?? Infinity) - (b.offers[0]?.unitPrice ?? Infinity))
  }
  const allSellers = new Set(items.flatMap((item) => item.offers.map(({ merchant }) => merchant.companyId ?? merchant.id))).size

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
    {isCustomer && location && catalog && !categoryId && !text && !region && !order &&
      <Recommendations position={location} />}
    <section className="market-results">
      <div className="results-header"><div><h2>Mahsulotlar</h2>{catalog && <p>{catalog.total ?? filtered.length} ta natija</p>}</div>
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
          <option value="">{isCustomer && !location ? 'Standart tartib' : 'Tavsiya etilgan'}</option>
          <option value="cheapest">Eng arzon avval</option>
          <option value="nearest">Eng yaqin avval</option>
        </select>
        {(order === 'nearest' || isCustomer) && <button className="btn btn-outline" disabled={locating} onClick={locate}>
          {locating ? 'Joylashuv aniqlanmoqda…' : location ? 'Joylashuvni yangilash' : 'Joylashuvimni topish'}
        </button>}
        <button type="button" className="btn btn-ghost" onClick={remote.refresh} disabled={remote.busy}>Yangilash</button>
        {locationError && <p className="form-error" role="alert">{locationError}</p>}
        {order === 'nearest' && location && !remote.busy && !filtered.some(({ nearest }) => nearest) &&
          <p className="muted" role="status">Bu takliflar uchun filial koordinatalari mavjud emas.</p>}
      </div>
      <div className="category-filter" role="group" aria-label="Mahsulot toifalari">
        <button type="button" aria-pressed={!categoryId} onClick={() => filter('toifa', '')}>Barchasi</button>
        {facets.categories.map(({ id, name }) =>
          <button type="button" aria-pressed={categoryId === id} onClick={() => filter('toifa', id)} key={id}>{name}</button>)}
      </div>
      {filtered.length ? <ProductCards items={filtered} showDistance={byDistance} remote={remote} /> : remote.busy
        ? <Loading className="empty-panel">Mahsulotlar yuklanmoqda…</Loading>
        : !remote.error && <Empty action={<button className="btn btn-primary btn-sm" onClick={() => setQuery({})}>Filtrlarni tozalash</button>}>
        Qidiruvga mos mahsulot topilmadi.
      </Empty>}
    </section>
  </>
}

function OfferList({ offers, product, remote, cart, addToCart }) {
  const user = useSelector((state) => state.customer.user)
  const isCustomer = user?.role === 'customer'
  if (!offers.length && remote?.busy) return <Loading className="empty-panel">Takliflar yuklanmoqda…</Loading>
  if (!offers.length && remote?.error) return null
  if (!offers.length) return <Empty>Tanlangan hududda narxlar topilmadi.</Empty>
  const selected = new Set(cart.map(({ id }) => id))
  return <ul className="offers"><ScrollBatch items={offers} remote={remote}>{(offer, index) => {
    const inCart = offer.branch?.id && selected.has(cartItemKey(product, offer.branch))
    return <li key={offer.id} className="offer-item">
      <div className="offer-row">
        <OfferShop offer={offer} showDemoContact={isCustomer} />
        <div className="offer-price">
          {index === 0 && <span className="best-offer">Eng arzon</span>}
          <strong>{money(offer.unitPrice)}</strong><small>1 {unit(product.unit)} uchun</small>
          <small>{number(offer.quantity, 3)} {unit(product.unit)}: {money(offer.price)}</small>
          <div className="offer-actions">
            {offer.branch?.id && <button className={`btn btn-sm ${inCart ? 'btn-ghost' : 'btn-outline'}`}
              type="button" disabled={inCart} onClick={() => addToCart(product, offer)}
              aria-label={`${offer.merchant.name} · ${offer.branch.name}: ${inCart ? 'Savatda' : 'Savatga qo‘shish'}`}>
              {inCart ? <Check size={15} /> : <ShoppingBasket size={15} />}{inCart ? 'Savatda' : 'Savatga qo‘shish'}
            </button>}
          </div>
        </div>
      </div>
    </li>}}</ScrollBatch></ul>
}

function OfferShop({ offer, showDemoContact }) {
  const { merchant, branch } = offer
  const website = findRetailerBrand(merchant.name)?.website
  const phone = showDemoContact && !website && findDemoRetailerPhone(merchant.name)
  const Container = website ? 'a' : 'div'
  const link = website && { href: website, target: '_blank', rel: 'noopener noreferrer',
    'aria-label': `${merchant.name} rasmiy sayti yangi tabda ochiladi` }
  return <Container className={website ? 'offer-shop offer-shop-link' : 'offer-shop'} {...link}>
    <RetailerLogo name={merchant.name} />
    <div><strong>{merchant.name}{website && <span aria-hidden="true"> ↗</span>}</strong>
      <p>{merchant.type} · {merchant.region}</p>
      {branch && <p>{branch.name} · {branch.address}</p>}
      {phone && <p>Demo telefon <strong className="whitespace-nowrap">{phone}</strong></p>}
      <span className="offer-meta"><Clock3 size={14} /> {dateText(offer.date)}
        {merchant.rating !== null && <><Star size={14} /> Kompaniya: {number(merchant.rating, 1)} / 5</>}
      </span>
    </div>
  </Container>
}

export function Product() {
  const { catalog, items, remote, cart, addToCart, user } = useOutletContext()
  const { productId } = useParams()
  const [query, setQuery] = useSearchParams()
  const dispatch = useDispatch()
  const product = items.find(({ listingIds }) => listingIds.includes(productId))
  const viewedId = product?.id
  useEffect(() => {
    if (viewedId) dispatch(recordProductOpen(viewedId))
  }, [dispatch, viewedId])
  if (!product) return remote.busy
    ? <Loading className="empty-panel">Mahsulot yuklanmoqda…</Loading>
    : !remote.error && <Empty action={<Link to="/" className="btn btn-primary">Bozorga qaytish</Link>}>Mahsulot topilmadi.</Empty>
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
    </section>
    <div className="product-detail-grid">
      <section className="panel">
        <div className="panel-heading">
          <div><h2>Joriy takliflar</h2><p>{catalog.total ?? offers.length} ta taklif</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <RegionSelect label="Takliflar hududi" regions={regions} region={region}
              onChange={(value) => setQuery(value ? { hudud: value } : {}, { replace: true })} />
            <button type="button" className="btn btn-ghost" onClick={remote.refresh} disabled={remote.busy}>Yangilash</button>
          </div>
        </div>
        <OfferList offers={offers} product={product} remote={remote} cart={cart} addToCart={addToCart} />
      </section>
      <section className="panel" aria-labelledby="price-map-heading">
        <div className="panel-heading"><div><h2 id="price-map-heading">Xaritadagi narxlar</h2>
          <p>Filial narxini ko‘rish uchun belgini bosing.</p></div></div>
        {catalog.mapOffers?.length
          ? <Suspense fallback={<Loading className="px-5 pb-5">Xarita yuklanmoqda…</Loading>}>
            <ProductPriceMap offers={catalog.mapOffers} measure={product.unit} showDemoContact={user.role === 'customer'} />
          </Suspense>
          : <p className="muted px-5 pb-5">Bu takliflar uchun filial joylashuvlari kiritilmagan.</p>}
      </section>
    </div>
  </>
}
