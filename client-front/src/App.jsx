import { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Bookmark, CircleUserRound, Store } from 'lucide-react'
import { Brand } from './components/Brand.jsx'
import { catalogIndex } from './data/catalog.js'
import { loadRecommendations, restoreSession } from './store.js'
import { messageFor, repository } from './data/repository.js'
import { AccountAccess } from './pages/AccountAccess.jsx'
import { Market, Product, Saved } from './pages/Market.jsx'
import { Profile } from './pages/Profile.jsx'
import { MerchantOperations } from './pages/merchant/Workspace.jsx'
import { CompanyApplication, CompanyMerchantLayout, CompanyOverview, CompanyWorkspace } from './pages/merchant/CompanyWorkspace.jsx'
import { CompanyStart } from './pages/merchant/CompanyStart.jsx'
import { MerchantCatalog } from './pages/merchant/MerchantCatalog.jsx'
import { MerchantBranches, MerchantSales } from './pages/merchant/Pages.jsx'

function StatusScreen({ error, retry }) {
  return <main className="status-screen">
    <Brand />
    <p role={error ? 'alert' : 'status'}>{error || 'Sahifa yuklanmoqda…'}</p>
    {error && <button className="btn btn-primary" onClick={retry}>Qayta urinish</button>}
  </main>
}

function ShopLayout({ user }) {
  const dispatch = useDispatch()
  const location = useLocation()
  const { favoriteError } = useSelector((state) => state.customer)
  const [position, setPosition] = useState(null)
  const [page, setPage] = useState(null)
  const [request, setRequest] = useState({ key: '', offset: 0, attempt: 0 })
  const { pathname, search } = location
  const params = useMemo(() => {
    const query = new URLSearchParams(search)
    const sort = query.get('tartib')
    return {
      limit: 20, q: query.get('q'), category: query.get('toifa'), area: query.get('hudud'), sort,
      productId: pathname.startsWith('/mahsulot/') ? pathname.slice('/mahsulot/'.length) : undefined,
      saved: pathname === '/saralanganlar' ? true : undefined,
      lat: sort === 'nearest' ? position?.latitude.toFixed(3) : undefined,
      lng: sort === 'nearest' ? position?.longitude.toFixed(3) : undefined,
    }
  }, [pathname, search, position])
  const key = JSON.stringify(params)
  const offset = request.key === key ? request.offset : 0
  const busy = page?.key !== key || page?.offset !== offset || page?.attempt !== request.attempt
  const catalog = page?.catalog
  const items = useMemo(() => catalog ? catalogIndex(catalog) : [], [catalog])

  const load = useCallback(() => {
    if (!busy && page?.catalog?.nextOffset != null) setRequest({ key, offset: page.catalog.nextOffset, attempt: 0 })
  }, [key, page, busy])
  useEffect(() => {
    if (pathname === '/' && !search) dispatch(loadRecommendations())
  }, [dispatch, pathname, search])
  useEffect(() => {
    if (pathname === '/profil') return
    const controller = new AbortController()
    const fetchPage = () => repository.catalog({ ...params, offset }, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      setPage((previous) => {
        if (!offset || previous?.key !== key || !previous.catalog) return { key, offset, attempt: request.attempt, catalog: result }
        const catalog = { ...result, mapOffers: result.mapOffers ?? previous.catalog.mapOffers }
        for (const field of ['products', 'currentOffers', 'merchants']) {
          catalog[field] = [...new Map([...previous.catalog[field], ...result[field]].map((item) => [item.id, item])).values()]
        }
        return { key, offset, attempt: request.attempt, catalog }
      })
    }).catch((error) => {
      if (controller.signal.aborted) return
      if (error.response?.status === 401) {
        messageFor(error)
        dispatch(restoreSession())
      }
      setPage((previous) => ({ key, offset, attempt: request.attempt,
        catalog: previous?.key === key ? previous.catalog : null, error: messageFor(error) }))
    })
    // Search input updates immediately, but only settled input reaches the database.
    const timer = params.q && !offset ? setTimeout(fetchPage, 250) : null
    if (timer === null) fetchPage()
    return () => {
      if (timer !== null) clearTimeout(timer)
      controller.abort()
    }
  }, [dispatch, params, key, offset, pathname, request.attempt])

  return <div className="shop">
    <header className="site-header">
      <div className="site-header-inner">
        <Link to="/" aria-label="MarketWatch bosh sahifasi"><Brand /></Link>
        <nav className="site-nav" aria-label="Asosiy menyu">
          <NavLink end to="/"><Store size={18} /> <span>Bozor</span></NavLink>
          <NavLink to="/saralanganlar"><Bookmark size={18} /> <span>Saralanganlar</span></NavLink>
          <NavLink to="/profil"><CircleUserRound size={19} /> <span>Profil</span></NavLink>
        </nav>
      </div>
    </header>
    <main className="shop-content">
      {favoriteError && <p className="form-error mb-4" role="alert">{favoriteError}</p>}
      {page?.key === key && page.error && <div className="empty-panel"><p role="alert">{page.error}</p>
        <button className="btn btn-primary" onClick={() => setRequest({ key, offset, attempt: request.attempt + 1 })}>Qayta urinish</button></div>}
      {catalog || pathname === '/profil'
        ? <Outlet context={{ user, catalog, items, location: position, setLocation: setPosition,
          remote: { hasMore: page?.key === key && !page.error && catalog?.nextOffset != null, busy, load } }} />
        : busy && <div className="empty-panel" role="status">Mahsulotlar yuklanmoqda…</div>}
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
    <Route element={user ? <ShopLayout user={user} /> : <Navigate replace to="/kirish" state={guestState} />}>
      <Route index element={<Market />} />
      <Route path="/mahsulot/:productId" element={<Product />} />
      <Route path="/saralanganlar" element={<Saved />} />
      <Route path="/profil" element={<Profile />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Route>
  </Routes>
}
