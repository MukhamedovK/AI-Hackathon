import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link, useLocation } from 'react-router-dom'
import { BadgeCheck, ChartColumnIncreasing, Eye, EyeOff, LockKeyhole, Phone, Store, Tags } from 'lucide-react'
import { Brand } from '../components/Brand.jsx'
import { companyError, mode, repository } from '../data/repository.js'
import { authenticate } from '../store.js'
import { CompanyChoice } from './merchant/CompanyChoice.jsx'

export function AccountAccess({ isRegistration = false }) {
  const dispatch = useDispatch()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [registeredRole, setRegisteredRole] = useState('')
  const [role, setRole] = useState(location.state?.merchant ? 'merchant' : 'customer')
  const apiRegistration = isRegistration && mode === 'api'
  const merchantRegistration = apiRegistration && role === 'merchant'

  async function submit(event) {
    event.preventDefault()
    if (apiRegistration && !event.currentTarget.reportValidity()) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setBusy(true)
    if (merchantRegistration) {
      try {
        await repository.register(values)
        setRegisteredRole(role)
      } catch (failure) {
        setError(companyError(failure))
      } finally {
        setBusy(false)
      }
      return
    }
    const message = await dispatch(authenticate(isRegistration ? 'register' : 'login', values))
    if (message) {
      setError(message)
      setBusy(false)
    }
  }

  return <main className="access">
    <aside className="access-hero" aria-label="MarketWatch imkoniyatlari">
      <Brand />
      <div className="access-hero-content">
        <h2>Qayerda arzonroq?</h2>
        <p>Bozor va do‘konlardagi narxlarni taqqoslang. Xarid qilishdan oldin qulay taklifni toping.</p>
        <ul className="access-benefits">
          <li><span><Store size={22} /></span><div><strong>Sotuvchilar bo‘yicha qidiruv</strong><small>Bozorlar, savdo tarmoqlari va mahalla do‘konlari</small></div></li>
          <li><span><Tags size={22} /></span><div><strong>Birlik narxi</strong><small>Qadoq hajmi turlicha bo‘lsa ham taqqoslang</small></div></li>
          <li><span><ChartColumnIncreasing size={22} /></span><div><strong>Narxlar tarixi</strong><small>Narx qachon va qanday o‘zgarganini ko‘ring</small></div></li>
        </ul>
      </div>
      {mode === 'local' && <span className="access-demo"><BadgeCheck size={16} /> Namoyish rejimi</span>}
    </aside>
    <section className="access-main">
      <div className="access-card">
        <div className="mobile-brand"><Brand /></div>
        <h1>{isRegistration ? 'Ro‘yxatdan o‘tish' : 'Tizimga kirish'}</h1>
        <p className="access-intro">{isRegistration ? 'Narxlarni solishtirish uchun xaridor hisobini yarating.' : 'Hisobingizga telefon raqami va parol orqali kiring.'}</p>
        {registeredRole ? <div role="status">
          <p>Ariza yuborildi. Holatini tekshirish uchun tizimga kiring.</p>
          {registeredRole === 'merchant'
            ? <Link className="btn btn-primary" to="/kirish" state={{ from: '/sotuvchi' }}>Sotuvchi sifatida kirish</Link>
            : <p>Xaridor sifatida kirish uchun telefon tasdig‘i kerak.</p>}
        </div> : <form className="access-form" onSubmit={submit} noValidate>
          {apiRegistration && <label className="field">Hisob turi
            <select className="select" name="role" value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="customer">Xaridor</option>
              <option value="merchant">Sotuvchi</option>
            </select>
          </label>}
          {isRegistration && !merchantRegistration && <div className="name-fields">
            <label className="field">Ism<input className="input" name="firstName" autoComplete="given-name" maxLength={60} placeholder="Ismingiz" required /></label>
            <label className="field">Familiya<input className="input" name="lastName" autoComplete="family-name" maxLength={60} placeholder="Familiyangiz" required /></label>
          </div>}
          <label className="field">Telefon raqami
            <span className="input access-input"><Phone size={18} aria-hidden="true" />
              <input name="phoneNumber" type="tel" inputMode="tel" autoComplete={isRegistration ? 'tel' : 'username'} placeholder="+998 90 123 45 67" maxLength={30} required />
            </span>
          </label>
          {<div className="field"><label htmlFor="access-password">Parol</label>
            <span className="input access-input"><LockKeyhole size={18} aria-hidden="true" />
              <input id="access-password" name="password" type={showPassword ? 'text' : 'password'} required maxLength={128}
                minLength={isRegistration ? (merchantRegistration ? 12 : 8) : undefined}
                autoComplete={isRegistration ? 'new-password' : 'current-password'} placeholder={isRegistration ? `Kamida ${merchantRegistration ? 12 : 8} ta belgi` : 'Parolingiz'} />
              <button type="button" className="password-toggle" aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
            </span>
          </div>}
          {merchantRegistration && <CompanyChoice initialChoice={location.state?.companyChoice} />}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? 'Bajarilmoqda…' : isRegistration ? 'Hisob yaratish' : 'Kirish'}
          </button>
        </form>}
        <p className="access-switch">{isRegistration ? 'Hisobingiz bormi?' : 'Hisobingiz yo‘qmi?'}{' '}
          <Link to={isRegistration ? '/kirish' : '/royxatdan-otish'} state={location.state}>
            {isRegistration ? 'Kirish' : 'Ro‘yxatdan o‘tish'}
          </Link>
        </p>
        {mode === 'local' && <p className="local-note">Demo hisobi shu brauzerda saqlanadi. Sinov ma’lumotlaridan foydalaning.</p>}
      </div>
    </section>
  </main>
}
