import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { companyError, merchantProductApi } from '../../data/repository.js'
import { unit } from '../../data/catalog.js'
import { units } from '../../data/merchant.js'

export function CompanyProductForm({ product, onSaved, onClose }) {
  const [choices, setChoices] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [measure, setMeasure] = useState(product?.unit ?? 'item')

  useEffect(() => {
    const controller = new AbortController()
    merchantProductApi.choices(controller.signal).then(
      (value) => { if (!controller.signal.aborted) setChoices(value) },
      (failure) => { if (!controller.signal.aborted) setError(companyError(failure)) },
    )
    return () => controller.abort()
  }, [])

  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      onSaved(await merchantProductApi.save(fields, product?._id))
    } catch (failure) {
      setError(companyError(failure))
    } finally {
      setBusy(false)
    }
  }

  async function addCategory(event) {
    event.preventDefault()
    const name = new FormData(event.currentTarget).get('categoryName').trim()
    setBusy(true)
    setError('')
    try {
      const category = await merchantProductApi.createCategory(name)
      setChoices((current) => ({ ...current, categories: [category] }))
    } catch (failure) {
      setError(failure.response?.status === 409 ? 'Bu toifa allaqachon mavjud. Formani qayta oching.' : companyError(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!choices) return <div className="merchant-form">
    {error ? <p className="form-error" role="alert">{error}</p> : <p role="status">Tanlovlar yuklanmoqda...</p>}
    <button type="button" className="btn btn-ghost" onClick={onClose}>Yopish</button>
  </div>

  if (!choices.branches.length) return <div className="merchant-form">
    <p>Mahsulot qo‘shish uchun avval filial yarating.</p>
    <div className="merchant-actions">
      <Link className="btn btn-primary" to="/sotuvchi/filiallar">Filiallar</Link>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Yopish</button>
    </div>
  </div>

  if (!choices.categories.length) return <form className="merchant-form" onSubmit={addCategory}>
    <p>Mahsulot qo‘shish uchun toifa yarating.</p>
    <label className="field">Toifa nomi<input className="input" name="categoryName" maxLength={100} required /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="merchant-actions">
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Bekor qilish</button>
      <button className="btn btn-primary" disabled={busy}>Toifa qo‘shish</button>
    </div>
  </form>

  return <form className="merchant-form" onSubmit={submit}>
    <label className="field">Mahsulot nomi<input className="input" name="name" defaultValue={product?.name} maxLength={150} required /></label>
    <label className="field">Toifa
      <select className="select" name="category" defaultValue={product?.category?._id ?? ''} required>
        <option value="" disabled>Toifani tanlang</option>
        {choices.categories.map(({ _id, name }) => <option key={_id} value={_id}>{name}</option>)}
      </select>
    </label>
    <label className="field">Filial
      <select className="select" name="branch" defaultValue={product?.branch?._id ?? ''} required>
        <option value="" disabled>Filialni tanlang</option>
        {choices.branches.map(({ id, name, region }) => <option key={id} value={id}>{name} · {region}</option>)}
      </select>
    </label>
    {product ? <p>O‘lchov birligi: {unit(measure)}</p>
      : <label className="field">O‘lchov birligi<select className="select" name="unit" value={measure} onChange={(event) => setMeasure(event.target.value)}>
        {units.map((option) => <option key={option} value={option}>{unit(option)}</option>)}
      </select></label>}
    <div className="merchant-two-fields">
      <label className="field">Narx (so‘m)<input className="input" name="price" type="number" defaultValue={product?.price} min="0.01" step="0.01" required /></label>
      {product?.inventoryManaged ? <p>Mavjud qoldiq o‘z filialida qoladi. Uni Filiallar bo‘limida yangilang.</p>
        : <label className="field">Qoldiq<input className="input" name="stock" type="number" defaultValue={product?.stock} min="0" step={measure === 'item' ? '1' : '0.001'} required /></label>}
    </div>
    <label className="field">Chegirma (%)<input className="input" name="discount" type="number" defaultValue={product?.discount} min="0" max="100" step="any" /></label>
    <label className="field">Mahsulot tavsifi<textarea className="textarea" name="description" defaultValue={product?.description} maxLength={2000} required /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="merchant-actions">
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Bekor qilish</button>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
    </div>
  </form>
}
