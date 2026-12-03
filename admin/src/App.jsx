import { useCallback, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Activity, Bell, Boxes, Building2, ChevronRight, Database, LayoutDashboard, LineChart, LogOut, Menu, PanelTop, Store, UploadCloud, X } from 'lucide-react'
import { clearValidationMessage, localizeValidation } from './data/uzbek.js'
import { apiError, clearAdminSession, restoreAdminSession, signIn, signOut } from './data/repository.js'
import { endSession, loadDashboard } from './redux/dashboardSlice.js'
import { Overview } from './pages/Overview.jsx'
import { Prices } from './pages/Prices.jsx'
import { Merchants, Catalog } from './pages/Directory.jsx'
import { Alerts, Imports } from './pages/Review.jsx'
import { CompanyApprovals } from './pages/CompanyApprovals.jsx'
import { Loading, LoadingSpinner } from './components/Loading.jsx'

const links = [
  { to: '/', name: 'Umumiy ko‘rinish', icon: LayoutDashboard, component: Overview },
  { to: '/prices', name: 'Narxlar monitoringi', icon: LineChart, component: Prices },
  { to: '/company-requests', name: 'Kompaniya arizalari', icon: Building2, component: CompanyApprovals },
  { to: '/merchants', name: 'Sotuvchilar', icon: Store, component: Merchants },
  { to: '/catalog', name: 'Katalog', icon: Boxes, component: Catalog },
  { to: '/imports', name: 'Narxlar importi', icon: UploadCloud, component: Imports },
  { to: '/alerts', name: 'Ogohlantirishlar', icon: Bell, component: Alerts },
]

function Brand() {
  return <Link to="/" className="brand"><span className="brand-icon"><Activity size={21} /></span>
    <span>MarketWatch<small>Nazorat paneli</small></span>
  </Link>
}

function ApiSignIn({ onReady, initialError }) {
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await signIn(fields.get('phoneNumber'), fields.get('password'))
      onReady()
    } catch (failure) {
      setError(apiError(failure).message)
    } finally {
      setBusy(false)
    }
  }
  return <main className="grid min-h-screen place-items-center px-5">
    <section className="surface w-full max-w-md p-8">
      <h1>Nazorat paneliga kirish</h1>
      <form onInvalidCapture={localizeValidation} onInputCapture={clearValidationMessage} onSubmit={submit} className="mt-6 grid gap-4">
        <label className="field">Telefon raqami<input className="input" name="phoneNumber" type="tel" autoComplete="username" placeholder="+998 90 123 45 67" required /></label>
        <label className="field">Parol<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="text-error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? <><LoadingSpinner /> Kirilmoqda…</> : 'Kirish'}</button>
      </form>
    </section>
  </main>
}

export default function App() {
  const dispatch = useDispatch()
  const [session, setSession] = useState('checking')
  const [sessionError, setSessionError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    restoreAdminSession(controller.signal).then(
      (valid) => { if (!controller.signal.aborted) setSession(valid ? 'ready' : 'guest') },
      (failure) => {
        if (controller.signal.aborted) return
        setSessionError(apiError(failure).message)
        setSession('guest')
      },
    )
    return () => controller.abort()
  }, [])

  const requireSignIn = useCallback(() => {
    clearAdminSession()
    dispatch(endSession())
    setSessionError('')
    setSession('guest')
  }, [dispatch])

  async function logout() {
    setSession('checking')
    try {
      await signOut()
    } catch {
      // The local session ends even if the backend cannot revoke it.
    } finally {
      requireSignIn()
    }
  }

  if (session === 'checking') return <main className="grid min-h-screen place-items-center"><Loading>Sessiya tekshirilmoqda…</Loading></main>
  if (session === 'guest') return <ApiSignIn initialError={sessionError} onReady={() => setSession('ready')} />

  return <Dashboard onLogout={logout} onAuthRequired={requireSignIn} />
}

function Dashboard({ onLogout, onAuthRequired }) {
  const dispatch = useDispatch()
  const { db, status, error } = useSelector((state) => state.dashboard)
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const isCompanyQueue = location.pathname === '/company-requests'
  const current = links.find(({ to }) => to === location.pathname) ?? links[0]

  useEffect(() => {
    if (!isCompanyQueue && status === 'idle') dispatch(loadDashboard())
  }, [dispatch, isCompanyQueue, status])

  useEffect(() => {
    if (error?.status === 401) onAuthRequired()
  }, [error, onAuthRequired])

  if (error?.status === 401) return null

  return <div className="shell">
    {menuOpen && <button type="button" className="nav-backdrop" onClick={() => setMenuOpen(false)} aria-label="Menyuni yopish" />}
    <aside className={`side ${menuOpen ? 'side-open' : ''}`}>
      <div className="side-brand"><Brand /><button type="button" className="mobile-close" aria-label="Menyuni yopish" onClick={() => setMenuOpen(false)}><X size={20} /></button></div>
      <nav aria-label="Asosiy menyu" className="side-links">
        {links.map(({ to, name, icon: Icon }) =>
          <NavLink key={to} end={to === '/'} to={to} onClick={() => setMenuOpen(false)}>
            <Icon size={19} strokeWidth={1.8} />{name}
          </NavLink>)}
      </nav>
      <div className="side-footer">
        <span className="side-footer-icon"><PanelTop size={17} /></span>
        <span><strong>Bozor monitoringi</strong><small>O‘zbekiston bozorlari</small></span>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" className="mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Menyuni ochish"><Menu size={22} /></button>
          <span className="breadcrumb"><span>Ish maydoni</span><ChevronRight size={14} /> <strong>{current.name}</strong></span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="mode-tag mode-live"><Database size={14} />Jonli ma’lumotlar</span>
          {!isCompanyQueue && db && <button className="btn btn-sm btn-ghost" type="button"
            disabled={status === 'loading'} onClick={() => dispatch(loadDashboard())}>
            {status === 'loading' ? <><LoadingSpinner /> Yangilanmoqda…</> : 'Yangilash'}
          </button>}
          <button className="btn btn-sm btn-ghost" type="button" onClick={onLogout} aria-label="Chiqish"><LogOut size={17} /></button>
        </div>
      </header>
      <main className="main-content" id="main" onInvalidCapture={localizeValidation} onInputCapture={clearValidationMessage}>
        {isCompanyQueue && <CompanyApprovals onAuthRequired={onAuthRequired} />}
        {!isCompanyQueue && !db && status !== 'error' && <Loading className="surface p-8">Panel yuklanmoqda…</Loading>}
        {!isCompanyQueue && error && <div role="alert" className="alert alert-error mb-5"><span>{error.message}</span>
          <button className="btn btn-sm" onClick={() => dispatch(loadDashboard())}>Qayta urinish</button></div>}
        {!isCompanyQueue && db && <Routes>
          {links.map(({ to, component: Page }) => <Route path={to} key={to} element={<Page db={db} />} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
      </main>
    </div>
  </div>
}
