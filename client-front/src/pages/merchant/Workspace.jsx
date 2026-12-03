import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { ArrowLeft, Boxes, ClipboardList, LayoutDashboard, LogOut, MapPin } from 'lucide-react'
import { Brand } from '../../components/Brand.jsx'
import { Loading } from '../../components/Loading.jsx'
import { loadMerchant } from '../../store.js'
import './Merchant.css'

const navigation = [
  { to: '/sotuvchi', label: 'Umumiy ko‘rinish', icon: LayoutDashboard },
  { to: '/sotuvchi/mahsulotlar', label: 'Mahsulotlar', icon: Boxes },
  { to: '/sotuvchi/filiallar', label: 'Filiallar', icon: MapPin },
  { to: '/sotuvchi/sotuvlar', label: 'Sotuvlar', icon: ClipboardList },
]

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
      {onLogout && <button className="btn justify-start" type="button" onClick={onLogout}><LogOut size={17} /> Chiqish</button>}
    </aside>
    <main className="merchant-main">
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
  if (!merchant || merchantStatus === 'loading') return <Loading className="empty-panel">Filial ma’lumotlari yuklanmoqda…</Loading>
  return <Outlet context={{ merchant, saving: merchantStatus === 'saving' }} />
}
