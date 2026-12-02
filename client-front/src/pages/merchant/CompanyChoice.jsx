import { useEffect, useState } from 'react'
import { companyApi, companyError } from '../../data/repository.js'

function CompanyDirectory() {
  const [result, setResult] = useState({ companies: null, error: '' })

  useEffect(() => {
    let active = true
    companyApi.list().then(
      (companies) => { if (active) setResult({ companies, error: '' }) },
      (error) => { if (active) setResult({ companies: [], error: companyError(error) }) },
    )
    return () => { active = false }
  }, [])

  return <label className="field">Kompaniya
    <select className="select" name="companyId" defaultValue="" required>
      <option value="" disabled>{result.companies === null ? 'Yuklanmoqda...' : 'Kompaniyani tanlang'}</option>
      {result.companies?.map(({ _id, name }) => <option key={_id} value={_id}>{name}</option>)}
    </select>
    {result.error && <small className="form-error" role="alert">{result.error}</small>}
    {result.companies?.length === 0 && !result.error && <small>Kompaniyalar mavjud emas.</small>}
  </label>
}

export function CompanyChoice({ initialChoice } = {}) {
  const [choice, setChoice] = useState(initialChoice ?? 'create')

  return <>
    {initialChoice ? <input type="hidden" name="companyChoice" value={choice} /> : <label className="field">Kompaniya bilan ishlash
      <select className="select" name="companyChoice" value={choice} onChange={(event) => setChoice(event.target.value)}>
        <option value="create">Yangi kompaniya yaratish</option>
        <option value="join">Mavjud kompaniyaga ariza yuborish</option>
      </select>
    </label>}
    {choice === 'join' ? <CompanyDirectory /> : <>
      <label className="field">Kompaniya nomi
        <input className="input" name="companyName" autoComplete="organization" maxLength={150} required />
      </label>
      <label className="field">Kompaniya elektron pochtasi
        <input className="input" name="companyEmail" type="email" autoComplete="email" maxLength={254} required />
      </label>
      <label className="field">Kompaniya reytingi (0–5)
        <input className="input" name="companyRating" type="number" min={0} max={5} step="any" required />
      </label>
    </>}
  </>
}
