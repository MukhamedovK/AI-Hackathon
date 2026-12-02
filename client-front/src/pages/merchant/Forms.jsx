import { useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { X } from 'lucide-react'
import { number, unit } from '../../data/catalog.js'
import { units } from '../../data/merchant.js'
import demoAreas from '../../data/demo-areas.json'
import { changeMerchant } from '../../store.js'
import { AreaSelect } from './AreaSelect.jsx'

const editorTitle = {
  product: 'Mahsulot qo‘shish',
  branch: 'Filial qo‘shish',
  stock: 'Qoldiq kiritish',
  sale: 'Sotuv kiritish',
}

function ProductFields({ merchant, product }) {
  const lockedUnit = product && [...merchant.balances, ...merchant.sales].some(({ productId }) => productId === product.id)
  return <>
    <label className="field">Mahsulot nomi<input className="input" name="name" defaultValue={product?.name} maxLength={100} required /></label>
    <label className="field">Toifa<select className="select" name="categoryId" defaultValue={product?.categoryId ?? ''} required>
      <option value="" disabled>Toifani tanlang</option>
      {merchant.categories.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <AreaSelect areas={demoAreas} selected={product?.areaCode} />
    <div className="merchant-two-fields">
      <label className="field">O‘lchov birligi<select className="select" name="unit" defaultValue={product?.unit ?? 'item'} disabled={lockedUnit}>
        {units.map((measure) => <option key={measure} value={measure}>{unit(measure)}</option>)}
      </select></label>
      <label className="field">Birlik narxi (so‘m)<input className="input" name="priceUzs" inputMode="numeric" defaultValue={product?.priceUzs} required /></label>
    </div>
    <label className="field">Mahsulot reytingi (0–5, ixtiyoriy)
      <input className="input" name="rating" inputMode="decimal" defaultValue={product?.rating ?? ''} placeholder="4,5" />
    </label>
  </>
}

function BranchFields({ areas }) {
  return <>
    <label className="field">Filial nomi<input className="input" name="name" maxLength={100} required /></label>
    {areas ? <AreaSelect areas={areas} /> : <label className="field">Hudud<input className="input" name="region" maxLength={100} placeholder="Toshkent shahri" required /></label>}
    <label className="field">Manzil<input className="input" name="address" autoComplete="street-address" maxLength={180} required /></label>
  </>
}

function InventoryFields({ merchant, editor }) {
  const [productId, setProductId] = useState(editor.product?.id ?? merchant.products[0]?.id ?? '')
  const [branchId, setBranchId] = useState(editor.branch?.id ?? merchant.branches[0]?.id ?? '')
  const quantity = merchant.balances.find((row) => row.productId === productId && row.branchId === branchId)?.quantity ?? 0
  const product = merchant.products.find(({ id }) => id === productId)
  const measure = product?.unit
  return <>
    <label className="field">Mahsulot<select className="select" name="productId" value={productId} onChange={(event) => setProductId(event.target.value)} required>
      {!merchant.products.length && <option value="">Mahsulot yo‘q</option>}
      {merchant.products.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <label className="field">Filial<select className="select" name="branchId" value={branchId} onChange={(event) => setBranchId(event.target.value)} required>
      {!merchant.branches.length && <option value="">Filial yo‘q</option>}
      {merchant.branches.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    {measure && <p className="merchant-current-stock">Joriy qoldiq: <strong>{number(quantity, 3)} {unit(measure)}</strong></p>}
    {editor.kind === 'stock' && product?.stock > 0 && !product.inventoryManaged
      && <p>Avvalgi umumiy qoldiq: {number(product.stock, 3)} {unit(measure)}. Birinchi filial qoldig‘i shu miqdor o‘rniga hisoblanadi.</p>}
    <label className="field">{editor.kind === 'sale' ? 'Sotilgan miqdor' : 'Yangi qoldiq miqdori'}{measure ? ` (${unit(measure)})` : ''}
      <input className="input" name="quantity" inputMode="decimal" required /></label>
  </>
}

export function MerchantEditor({ editor, merchant, close }) {
  const dispatch = useDispatch()
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [requestId] = useState(() => editor.kind === 'sale' ? crypto.randomUUID() : undefined)
  const title = editor.kind === 'product' && editor.product ? 'Mahsulotni tahrirlash' : editorTitle[editor.kind]

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
  }, [])

  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (requestId) data.requestId = requestId
    if (editor.kind === 'product' && editor.product) {
      data.id = editor.product.id
      data.unit ??= editor.product.unit
    }
    setBusy(true)
    setError('')
    try {
      await dispatch(changeMerchant({ kind: editor.kind, data })).unwrap()
      close()
    } catch (failure) {
      setError(failure.message || 'Ma’lumotni saqlab bo‘lmadi.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="modal merchant-dialog" onClose={close} aria-labelledby="merchant-editor-title">
    <div className="modal-box">
      <div className="merchant-dialog-heading"><h2 id="merchant-editor-title">{title}</h2>
        <button className="btn btn-ghost btn-square btn-sm" type="button" onClick={close} aria-label="Oynani yopish"><X size={19} /></button>
      </div>
      <form className="merchant-form" onSubmit={submit} noValidate>
        {editor.kind === 'product' ? <ProductFields merchant={merchant} product={editor.product} />
          : editor.kind === 'branch' ? <BranchFields areas={merchant.areas} />
            : <InventoryFields merchant={merchant} editor={editor} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="merchant-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={close}>Bekor qilish</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
        </div>
      </form>
    </div>
  </dialog>
}
