import { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { CircleUserRound, ShoppingBasket, Store } from 'lucide-react'
import { Brand } from './components/Brand.jsx'
import { Loading } from './components/Loading.jsx'
import { catalogIndex } from './data/catalog.js'
import { findShopperLocation, readShopperLocation, storeShopperLocation } from './data/shopperLocation.js'
import { useShopperCart } from './data/useShopperCart.js'
import { loadCatalog, loadRecommendations, restoreSession } from './store.js'
import { AccountAccess } from './pages/AccountAccess.jsx'
import { Market, Product } from './pages/Market.jsx'
import { Cart } from './pages/Cart.jsx'
import { Profile } from './pages/Profile.jsx'
import { MerchantOperations } from './pages/merchant/Workspace.jsx'
import { CompanyApplication, CompanyMerchantLayout, CompanyOverview, CompanyWorkspace } from './pages/merchant/CompanyWorkspace.jsx'
import { CompanyStart } from './pages/merchant/CompanyStart.jsx'
import { MerchantCatalog } from './pages/merchant/MerchantCatalog.jsx'
import { MerchantBranches, MerchantSales } from './pages/merchant/Pages.jsx'

function StatusScreen({ error, retry }) {
  return <main className="status-screen">
    <Brand />
    {error ? <p role="alert">{error}</p> : <Loading>Sahifa yuklanmoqda…</Loading>}
    {error && <button className="btn btn-primary" onClick={retry}>Qayta urinish</button>}
  </main>
}

function ShopLayout({ user }) {
  const dispatch = useDispatch()
  const location = useLocation()
  const { cart, addToCart, removeFromCart } = useShopperCart(user.id)
  const isCustomer = user.role === 'customer'
  const [position, setPosition] = useState(() => isCustomer ? readShopperLocation(user.id) : null)
  const [skipped, setSkipped] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const needsLocation = isCustomer && !position && !skipped
  const { pathname, search } = location
  const usesCatalog = pathname !== '/profil' && pathname !== '/savatcha' && pathname !== '/saralanganlar'
  const params = useMemo(() => {
    const query = new URLSearchParams(search)
    const sort = query.get('tartib') || (pathname === '/' && isCustomer && position ? 'recommended' : undefined)
    const byDistance = sort === 'nearest' || sort === 'recommended'
    return {
      limit: 20, q: query.get('q'), category: query.get('toifa'), area: query.get('hudud'), sort,
      productId: pathname.startsWith('/mahsulot/') ? pathname.slice('/mahsulot/'.length) : undefined,
      lat: byDistance ? position?.latitude : undefined,
      lng: byDistance ? position?.longitude : undefined,
    }
  }, [pathname, search, position, isCustomer])
  const key = JSON.stringify(params)
  const entry = useSelector((state) => state.customer.catalogs[key])
  const facets = useSelector((state) => state.customer.catalogFacets)
  const busy = !entry || Boolean(entry.requestId)
  const catalogError = entry?.error
  const catalog = entry?.data
  const items = useMemo(() => catalog ? catalogIndex(catalog) : [], [catalog])

  const load = useCallback(() => {
    if (!busy && !catalogError && catalog?.nextOffset != null) {
      dispatch(loadCatalog({ key, params, offset: catalog.nextOffset }))
    }
  }, [dispatch, key, params, busy, catalogError, catalog])
  useEffect(() => {
    if (pathname !== '/' || search || !isCustomer || !position) return
    dispatch(loadRecommendations(position))
  }, [dispatch, pathname, search, isCustomer, position])
  useEffect(() => {
    if (!usesCatalog || needsLocation || entry) return
    const fetchPage = () => dispatch(loadCatalog({ key, params }))
    if (!params.q) {
      fetchPage()
      return
    }
    const timer = setTimeout(fetchPage, 250)
    return () => clearTimeout(timer)
  }, [dispatch, params, key, needsLocation, usesCatalog, entry])

  async function locate() {
    setLocating(true)
    setLocationError('')
    try {
      const point = await findShopperLocation()
      if (isCustomer) storeShopperLocation(user.id, point)
      setPosition(point)
    } catch (error) {
      setLocationError(error.message)
    } finally {
      setLocating(false)
    }
  }

  return <div className="shop">
    <header className="site-header">
      <div className="site-header-inner">
        <Link to="/" aria-label="MarketWatch bosh sahifasi"><Brand /></Link>
        <nav className="site-nav" aria-label="Asosiy menyu">
          <NavLink end to="/"><Store size={18} /> <span>Bozor</span></NavLink>
          <NavLink to="/savatcha"><ShoppingBasket size={18} /> <span>Savatcha{cart.length ? ` (${cart.length})` : ''}</span></NavLink>
          <NavLink to="/profil"><CircleUserRound size={19} /> <span>Profil</span></NavLink>
        </nav>
      </div>
    </header>
    <main className="shop-content">
      {usesCatalog && catalogError && <div className="empty-panel"><p role="alert">{catalogError}</p>
        <button className="btn btn-primary" onClick={() => dispatch(loadCatalog({ key, params, offset: entry.offset, force: true }))}>Qayta urinish</button></div>}
      {needsLocation ? <section className="empty-panel" aria-labelledby="shopper-location-title">
        <h1 id="shopper-location-title" className="text-lg font-bold">Joylashuvingizni ulashing</h1>
        <p>Sizga eng yaqin filiallar va mahsulotlarni tavsiya qilish uchun.</p>
        {locationError && <p className="form-error" role="alert">{locationError}</p>}
        <div className="flex flex-wrap justify-center gap-3">
          <button className="btn btn-primary" type="button" disabled={locating} onClick={locate}>
            {locating ? 'Joylashuv aniqlanmoqda…' : 'Joylashuvimni aniqlash'}
          </button>
          <button className="btn btn-outline" type="button" onClick={() => setSkipped(true)}>Joylashuvsiz davom etish</button>
        </div>
      </section> : catalog || !usesCatalog || pathname === '/'
        ? <Outlet context={{ user, catalog, facets, items, cart, addToCart, removeFromCart, location: position, locate, locating, locationError,
          remote: { hasMore: !catalogError && catalog?.nextOffset != null, busy, error: catalogError, load,
            refresh: () => dispatch(loadCatalog({ key, params, force: true })) } }} />
        : busy && <Loading className="empty-panel">Mahsulotlar yuklanmoqda…</Loading>}
    </main>
    <footer className="site-footer">
      <span>MarketWatch · Bozor narxlari</span>
    </footer>
  </div>
}

export default function App() {
  const dispatch = useDispatch()
  const location = useLocation()
  const { user, session, authError } = useSelector((state) => state.customer)

  useEffect(() => {
    if (session === 'idle') dispatch(restoreSession())
  }, [dispatch, session])

  if (session === 'idle' || session === 'checking') return <StatusScreen />
  if (session === 'error') return <StatusScreen error={authError} retry={() => dispatch(restoreSession())} />
  const guestState = { from: location.pathname + location.search }
  const from = location.state?.from
  const pending = ['pending', 'pending_creation'].includes(user?.companyStatus)
  const activeMerchant = user?.role === 'merchant' && user.companyStatus === 'active'
  const guardCompany = (page) => {
    if (pending || activeMerchant) return <Navigate replace to="/sotuvchi" />
    if (user) return page
    return <Navigate replace to="/kirish" state={guestState} />
  }
  const destination = pending || user?.role === 'merchant' ? '/sotuvchi'
    : typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'

  return <Routes>
    <Route path="/kirish" element={user ? <Navigate replace to={destination} /> : <AccountAccess key="login" />} />
    <Route path="/royxatdan-otish" element={user ? <Navigate replace to={destination} /> : <AccountAccess key="register" isRegistration />} />
    <Route path="/sotuvchi/ulanish" element={guardCompany(<CompanyStart rejected={user?.companyStatus === 'rejected'} />)} />
    <Route path="/sotuvchi/ulanish/ochish" element={guardCompany(<CompanyApplication key="create" choice="create" />)} />
    <Route path="/sotuvchi/ulanish/qoshilish" element={guardCompany(<CompanyApplication key="join" choice="join" />)} />
    <Route path="/sotuvchi" element={user
      ? activeMerchant ? <CompanyMerchantLayout user={user} />
        : pending ? <CompanyWorkspace user={user} /> : <Navigate replace to="/sotuvchi/ulanish" />
      : <Navigate replace to="/kirish" state={guestState} />}>
      <Route index element={<CompanyOverview />} />
      <Route path="mahsulotlar" element={<MerchantCatalog />} />
      <Route element={<MerchantOperations />}>
        <Route path="filiallar" element={<MerchantBranches />} />
        <Route path="sotuvlar" element={<MerchantSales />} />
      </Route>
    </Route>
    <Route element={user ? <ShopLayout key={user.id} user={user} /> : <Navigate replace to="/kirish" state={guestState} />}>
      <Route index element={<Market />} />
      <Route path="/mahsulot/:productId" element={<Product />} />
      <Route path="/savatcha" element={<Cart />} />
      <Route path="/saralanganlar" element={<Navigate replace to="/savatcha" />} />
      <Route path="/profil" element={<Profile />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Route>
  </Routes>
}
