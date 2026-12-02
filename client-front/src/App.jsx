import { useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Bookmark, CircleUserRound, Database, Store } from 'lucide-react'
import { Brand } from './components/Brand.jsx'
import { catalogIndex } from './data/catalog.js'
import { mode } from './data/repository.js'
import { loadCatalog, restoreSession } from './store.js'
import { AccountAccess } from './pages/AccountAccess.jsx'
import { Market, Product, Saved } from './pages/Market.jsx'
import { Profile } from './pages/Profile.jsx'
import { MerchantEnrollment, MerchantLayout, MerchantOperations } from './pages/merchant/Workspace.jsx'
import { CompanyApplication, CompanyMerchantLayout, CompanyOverview, CompanyWorkspace } from './pages/merchant/CompanyWorkspace.jsx'
import { CompanyStart } from './pages/merchant/CompanyStart.jsx'
import { MerchantCatalog } from './pages/merchant/MerchantCatalog.jsx'
import { MerchantOverview, MerchantProducts, MerchantBranches, MerchantSales } from './pages/merchant/Pages.jsx'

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
  const { catalog, catalogStatus, catalogError, favoriteError } = useSelector((state) => state.customer)
  const items = useMemo(() => catalog ? catalogIndex(catalog) : [], [catalog])

  useEffect(() => {
    if (catalogStatus === 'idle') dispatch(loadCatalog())
  }, [dispatch, catalogStatus])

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
      {catalog || location.pathname === '/profil'
        ? <Outlet context={{ user, catalog, items }} />
        : catalogStatus === 'error'
          ? <div className="empty-panel"><p role="alert">{catalogError}</p><button className="btn btn-primary" onClick={() => dispatch(loadCatalog())}>Qayta urinish</button></div>
          : <div className="empty-panel" role="status">Mahsulotlar yuklanmoqda…</div>}
    </main>
    <footer className="site-footer">
      <span>MarketWatch · Bozor narxlari</span>
      {mode === 'local' && <span><Database size={15} /> Narxlar namuna ma’lumotlari asosida</span>}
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
  const pending = mode === 'api' && ['pending', 'pending_creation'].includes(user?.companyStatus)
  const activeMerchant = user?.role === 'merchant' && (mode === 'local' || user.companyStatus === 'active')
  const guardCompany = (page) => {
    if (pending || activeMerchant) return <Navigate replace to="/sotuvchi" />
    if (user) return page
    return <Navigate replace to="/kirish" state={guestState} />
  }
  const destination = pending || user?.role === 'merchant' ? '/sotuvchi'
    : typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
  const merchantHome = mode === 'api'
    ? <CompanyMerchantLayout user={user} />
    : <MerchantLayout user={user} />

  return <Routes>
    <Route path="/kirish" element={user ? <Navigate replace to={destination} /> : <AccountAccess key="login" />} />
    <Route path="/royxatdan-otish" element={user ? <Navigate replace to={destination} /> : <AccountAccess key="register" isRegistration />} />
    <Route path="/sotuvchi/ulanish" element={guardCompany(<CompanyStart rejected={user?.companyStatus === 'rejected'} />)} />
    <Route path="/sotuvchi/ulanish/ochish" element={guardCompany(mode === 'api'
      ? <CompanyApplication key="create" choice="create" />
      : <MerchantEnrollment />)} />
    <Route path="/sotuvchi/ulanish/qoshilish" element={guardCompany(mode === 'api'
      ? <CompanyApplication key="join" choice="join" />
      : <CompanyStart requiresApi />)} />
    <Route path="/sotuvchi" element={user
      ? activeMerchant ? merchantHome
        : pending ? <CompanyWorkspace user={user} /> : <Navigate replace to="/sotuvchi/ulanish" />
      : <Navigate replace to="/kirish" state={guestState} />}>
      <Route index element={mode === 'api' ? <CompanyOverview /> : <MerchantOverview />} />
      <Route path="mahsulotlar" element={mode === 'api' ? <MerchantCatalog /> : <MerchantProducts />} />
      {mode === 'api' ? <Route element={<MerchantOperations />}>
        <Route path="filiallar" element={<MerchantBranches />} />
        <Route path="sotuvlar" element={<MerchantSales />} />
      </Route> : <>
        <Route path="filiallar" element={<MerchantBranches />} />
        <Route path="sotuvlar" element={<MerchantSales />} />
      </>}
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
