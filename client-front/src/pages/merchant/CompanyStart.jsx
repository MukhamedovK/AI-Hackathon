import { Link } from 'react-router-dom'
import { ArrowLeft, Building2, UsersRound } from 'lucide-react'
import './Merchant.css'

export function CompanyStart({ requiresApi = false, rejected = false }) {
  return <main className="merchant-enrollment">
    <section className="merchant-enrollment-card merchant-choice-card panel">
      <Link className="back-link" to="/profil"><ArrowLeft size={16} /> Profilga qaytish</Link>
      <h1>Sotuvchi bo‘lish</h1>
      <p>Yangi kompaniya oching yoki mavjud kompaniyaga qo‘shiling.</p>
      {rejected && <p role="status" className="form-error">Avvalgi arizangiz rad etildi. Yangi ariza yuborishingiz mumkin.</p>}
      <div className="merchant-choice-grid">
        <Link to="/sotuvchi/ulanish/ochish" className="merchant-choice">
          <Building2 size={30} aria-hidden="true" />
          <strong>Kompaniya ochish</strong>
          <span>Yangi kompaniya uchun ariza yuboring</span>
        </Link>
        <Link to="/sotuvchi/ulanish/qoshilish" className="merchant-choice">
          <UsersRound size={30} aria-hidden="true" />
          <strong>Kompaniyaga qo‘shilish</strong>
          <span>Ro‘yxatdan kompaniya tanlang</span>
        </Link>
      </div>
      {requiresApi && <p className="form-error" role="alert">Kompaniyalar ro‘yxatini ko‘rish uchun API rejimini ishga tushiring.</p>}
    </section>
  </main>
}
