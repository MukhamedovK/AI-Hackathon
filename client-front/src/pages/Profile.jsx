import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link, useOutletContext } from 'react-router-dom'
import { LogOut, Phone, ShoppingBasket, Store, UserRound } from 'lucide-react'
import { phoneText } from '../data/catalog.js'
import { logout } from '../store.js'

export function Profile() {
  const { user, cart } = useOutletContext()
  const dispatch = useDispatch()
  const [busy, setBusy] = useState(false)
  const pending = ['pending', 'pending_creation'].includes(user.companyStatus)

  return <div className="profile">
    <div className="page-heading"><h1>Profil</h1><p>Hisobingiz va savatchangiz.</p></div>
    <section className="panel profile-panel">
      <div className="profile-card"><span className="profile-avatar"><UserRound size={27} /></span>
        <div><h2>{user.firstName} {user.lastName}</h2><p>{user.role === 'merchant' ? 'Sotuvchi' : 'Xaridor'}</p></div>
      </div>
      <dl className="profile-details">
        <div><dt><Phone size={17} /> Telefon raqami</dt><dd>{phoneText(user.phoneNumber)}</dd></div>
        <div><dt><ShoppingBasket size={17} /> Savatcha</dt><dd><Link to="/savatcha">{cart.length} ta taklif</Link></dd></div>
      </dl>
      <div className="profile-actions flex flex-wrap gap-3">
        <Link className="btn btn-primary" to={user.role === 'merchant' || pending ? '/sotuvchi' : '/sotuvchi/ulanish'}>
          <Store size={17} /> {pending ? 'Ariza holati' : user.role === 'merchant' ? 'Sotuvchi paneli' : 'Sotuvchi bo‘lish'}
        </Link>
        <button className="btn btn-outline logout-button" disabled={busy} onClick={() => { setBusy(true); dispatch(logout()) }}><LogOut size={17} /> {busy ? 'Chiqilmoqda…' : 'Hisobdan chiqish'}</button>
      </div>
    </section>
  </div>
}
