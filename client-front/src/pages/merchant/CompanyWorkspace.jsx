import { ScrollBatch } from '../../components/ScrollBatch.jsx'
import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import { Link, Outlet, useOutletContext } from 'react-router-dom'
import { Brand } from '../../components/Brand.jsx'
import { RetailerLogo } from '../../components/RetailerLogo.jsx'
import { Loading } from '../../components/Loading.jsx'
import { companyApi, companyError } from '../../data/repository.js'
import { logout, restoreSession } from '../../store.js'
import { CompanyChoice } from './CompanyChoice.jsx'
import { MerchantShell } from './Workspace.jsx'
import './Merchant.css'

function Enrollment({ choice }) {
  const dispatch = useDispatch()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await companyApi.enroll(fields)
      await dispatch(restoreSession()).unwrap()
    } catch (failure) {
      setError(companyError(failure))
    } finally {
      setBusy(false)
    }
  }

  return <form className="merchant-form" onSubmit={submit}>
    <CompanyChoice initialChoice={choice} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="btn btn-primary" disabled={busy}>{busy ? 'Yuborilmoqda…' : 'Ariza yuborish'}</button>
  </form>
}

function CompanyDetails({ companyId }) {
  const [company, setCompany] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    companyApi.get(companyId).then(
      (details) => { if (active) setCompany(details) },
      (failure) => { if (active) setError(companyError(failure)) },
    )
    return () => { active = false }
  }, [companyId])

  async function decide(userId, approve) {
    setBusy(true)
    setError('')
    try {
      setCompany(await companyApi.decide(companyId, userId, approve))
    } catch (failure) {
      setError(companyError(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!company) return error
    ? <p className="form-error" role="alert">{error}</p>
    : <Loading className="empty-panel">Kompaniya yuklanmoqda…</Loading>

  return <>
    <dl className="merchant-metrics">
      <div className="panel merchant-metric"><dt>Kompaniya reytingi</dt><dd>{company.company_rating} / 5</dd></div>
      <div className="panel merchant-metric"><dt>Mahsulotlar</dt><dd>{company.products.length}</dd></div>
      <div className="panel merchant-metric"><dt>Xodimlar</dt><dd>{company.workers.length}</dd></div>
    </dl>
    <section className="panel mb-4">
      <div className="merchant-panel-title retailer-heading"><RetailerLogo name={company.name} /><h2>{company.name}</h2></div>
      <dl className="merchant-info-list"><div><dt>Elektron pochta</dt><dd>{company.email}</dd></div></dl>
    </section>
    {company.joinRequests && <section className="panel">
      <div className="merchant-panel-title"><h2>Xodimlar arizalari</h2></div>
      {company.joinRequests.length === 0 ? <p className="merchant-empty">Yangi arizalar mavjud emas.</p> : <ul className="merchant-info-list divide-y">
        <ScrollBatch items={company.joinRequests}>{({ _id, phoneNumber }) => <li key={_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p>{phoneNumber}</p>
          <div className="merchant-actions">
            <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => decide(_id, true)}>Tasdiqlash</button>
            <button className="btn btn-sm btn-outline" type="button" disabled={busy} onClick={() => decide(_id, false)}>Rad etish</button>
          </div>
        </li>}</ScrollBatch>
      </ul>}
    </section>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </>
}

export function CompanyApplication({ choice }) {
  return <main className="merchant-enrollment">
    <section className="merchant-enrollment-card panel">
      <Link className="back-link" to="/sotuvchi/ulanish">Tanlovga qaytish</Link>
      <h1>{choice === 'create' ? 'Kompaniya ochish' : 'Kompaniyaga qo‘shilish'}</h1>
      <p>{choice === 'create' ? 'Arizangizni vazirlik ko‘rib chiqadi.' : 'Arizangizni tanlangan kompaniya rahbari ko‘rib chiqadi.'}</p>
      <div className="mt-4"><Enrollment choice={choice} /></div>
    </section>
  </main>
}

export function CompanyWorkspace({ user }) {
  const dispatch = useDispatch()
  return <main className="merchant-enrollment">
    <section className="merchant-enrollment-card panel">
      <Brand />
      <h1>Sotuvchi kompaniyasi</h1>
      {['pending', 'pending_creation'].includes(user.companyStatus)
          ? <div>
            <p role="status">{user.companyStatus === 'pending_creation' ? 'Kompaniya ochish arizangiz vazirlik tasdig‘ini kutmoqda.' : 'Arizangiz kompaniya rahbari tasdig‘ini kutmoqda.'}</p>
            <button className="btn btn-outline" type="button" onClick={() => dispatch(restoreSession())}>Holatni yangilash</button>
          </div>
          : <Link className="btn btn-primary" to="/sotuvchi/ulanish">Ariza yuborish</Link>}
      <button className="btn btn-ghost" type="button" onClick={() => dispatch(logout())}>Chiqish</button>
    </section>
  </main>
}

export function CompanyMerchantLayout({ user }) {
  const dispatch = useDispatch()
  return <MerchantShell onLogout={() => dispatch(logout())}>
    <Outlet context={{ companyId: user.companyId }} />
  </MerchantShell>
}

export function CompanyOverview() {
  const { companyId } = useOutletContext()
  return <>
    <header className="merchant-heading">
      <h1>Sotuvchi kompaniyasi</h1>
      <Link className="btn btn-primary" to="/sotuvchi/mahsulotlar">Mahsulotlar</Link>
    </header>
    <CompanyDetails key={companyId} companyId={companyId} />
  </>
}
