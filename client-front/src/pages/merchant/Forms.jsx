import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { X } from 'lucide-react'
import { number, unit } from '../../data/catalog.js'
import { changeMerchant } from '../../store.js'
import { AreaSelect } from './AreaSelect.jsx'

const BranchMap = lazy(() => import('./BranchMap.jsx'))

const editorTitle = {
  branch: 'Filial qo‘shish',
  stock: 'Qoldiq kiritish',
  sale: 'Sotuv kiritish',
}

function BranchFields({ areas, branch, position, onSelect }) {
  return <>
    <label className="field">Filial nomi<input className="input" name="name" defaultValue={branch?.name} maxLength={100} required /></label>
    <AreaSelect areas={areas} selected={branch?.areaId} />
    <label className="field">Manzil<input className="input" name="address" defaultValue={branch?.address} autoComplete="street-address" maxLength={180} required /></label>
    <Suspense fallback={<p role="status">Xarita yuklanmoqda…</p>}>
      <BranchMap position={position} onSelect={onSelect} />
    </Suspense>
  </>
}

function InventoryFields({ merchant, editor }) {
  const initialProduct = editor.product ?? merchant.products[0]
  const [productId, setProductId] = useState(initialProduct?.id ?? '')
  const [branchId, setBranchId] = useState(editor.branch?.id ?? initialProduct?.branchId ?? merchant.branches[0]?.id ?? '')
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
  const [position, setPosition] = useState(editor.branch?.coordinates ?? null)
  const [requestId] = useState(() => editor.kind === 'sale' ? crypto.randomUUID() : undefined)
  const title = editor.kind === 'branch' && editor.branch ? 'Filialni tahrirlash' : editorTitle[editor.kind]

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (!event.currentTarget.reportValidity()) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (editor.kind === 'branch') {
      if (!position) {
        setError('Filial joylashuvini xaritada belgilang.')
        return
      }
      data.coordinates = position
      data.id = editor.branch?.id
    }
    if (requestId) data.requestId = requestId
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
        {editor.kind === 'branch' ? <BranchFields areas={merchant.areas} branch={editor.branch} position={position} onSelect={setPosition} />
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
