import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { ArrowLeft, Boxes, ClipboardList, LayoutDashboard, LogOut, MapPin, Store } from 'lucide-react'
import { Brand } from '../../components/Brand.jsx'
import { mode } from '../../data/repository.js'
import { enrollMerchant, loadMerchant } from '../../store.js'
import './Merchant.css'

const navigation = [
  { to: '/sotuvchi', label: 'Umumiy ko‘rinish', icon: LayoutDashboard },
  { to: '/sotuvchi/mahsulotlar', label: 'Mahsulotlar', icon: Boxes },
  { to: '/sotuvchi/filiallar', label: 'Filiallar', icon: MapPin },
  { to: '/sotuvchi/sotuvlar', label: 'Sotuvlar', icon: ClipboardList },
]

export function MerchantEnrollment() {
  const dispatch = useDispatch()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await dispatch(enrollMerchant(data)).unwrap()
    } catch (failure) {
      setError(failure.message || 'Sotuvchi profilini yaratib bo‘lmadi.')
      setBusy(false)
    }
  }

  return <main className="merchant-enrollment">
    <section className="merchant-enrollment-card panel">
      <Link className="back-link" to="/sotuvchi/ulanish"><ArrowLeft size={16} /> Tanlovga qaytish</Link>
      <span className="merchant-enrollment-icon"><Store size={27} /></span>
      <h1>Kompaniya ochish</h1>
      <p>Kompaniya ma’lumotlarini kiriting va sotuvchi panelini oching.</p>
      <form className="merchant-form" onSubmit={submit} noValidate>
        <label className="field">Kompaniya nomi<input className="input" name="company_name" autoComplete="organization" maxLength={100} required /></label>
        <label className="field">Elektron pochta<input className="input" name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label className="field">Kompaniya reytingi (0–5)<input className="input" name="rating" inputMode="decimal" placeholder="4,5" required />
          <small>Kompaniya tomonidan kiritilgan baho.</small></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Sotuvchi panelini ochish'}</button>
      </form>
    </section>
  </main>
}

export function MerchantShell({ name, onLogout, children }) {
  return <div className="merchant-shell">
    <aside className="merchant-rail">
      <Link to="/sotuvchi" aria-label="Sotuvchi paneli bosh sahifasi"><Brand /></Link>
      <div className="merchant-company">
        <span>Sotuvchi paneli</span>
        {name && <strong>{name}</strong>}
      </div>
      <nav aria-label="Sotuvchi menyusi">
        {navigation.map(({ to, label, icon: Icon }) =>
          <NavLink key={to} end={to === '/sotuvchi'} to={to}><Icon size={18} aria-hidden="true" />{label}</NavLink>)}
      </nav>
      <Link className="merchant-return" to="/profil"><ArrowLeft size={17} /> Xaridor profiliga qaytish</Link>
      {onLogout && <button className="btn btn-ghost justify-start" type="button" onClick={onLogout}><LogOut size={17} /> Chiqish</button>}
    </aside>
    <main className="merchant-main">
      {mode === 'local' && <div className="merchant-toolbar"><span>Namoyish rejimi</span></div>}
      {children}
    </main>
  </div>
}

export function MerchantOperations() {
  const dispatch = useDispatch()
  const { merchant, merchantStatus, merchantError } = useSelector((state) => state.customer)
  useEffect(() => { dispatch(loadMerchant()) }, [dispatch])

  if (merchantStatus === 'error') return <div className="empty-panel">
    <p role="alert">{merchantError}</p><button className="btn btn-primary" onClick={() => dispatch(loadMerchant())}>Qayta urinish</button>
  </div>
  if (!merchant || merchantStatus === 'loading') return <p className="empty-panel" role="status">Filial ma’lumotlari yuklanmoqda…</p>
  return <Outlet context={{ merchant, saving: merchantStatus === 'saving' }} />
}

export function MerchantLayout({ user }) {
  const dispatch = useDispatch()
  const { merchant, merchantStatus, merchantError } = useSelector((state) => state.customer)
  useEffect(() => {
    if (merchantStatus === 'idle') dispatch(loadMerchant())
  }, [dispatch, merchantStatus])

  return <MerchantShell name={merchant?.profile.company_name || user.merchantProfile?.company_name || user.firstName}>
    {merchant
      ? <Outlet context={{ merchant, saving: merchantStatus === 'saving' }} />
      : merchantStatus === 'error'
        ? <div className="empty-panel"><p role="alert">{merchantError}</p><button className="btn btn-primary" onClick={() => dispatch(loadMerchant())}>Qayta urinish</button></div>
        : <p className="empty-panel" role="status">Sotuvchi paneli yuklanmoqda…</p>}
  </MerchantShell>
}
