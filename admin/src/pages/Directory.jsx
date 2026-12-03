import { ScrollBatch } from '../components/ScrollBatch.jsx'
import { useFeed } from '../data/useFeed.js'
import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Edit3, Plus, Search, Star } from 'lucide-react'
import { commitChange } from '../redux/dashboardSlice.js'
import { displayName, regionLabel, tenth, typeLabel, unitLabel } from '../data/uzbek.js'
import { merchantTypes, units } from '../data/market.js'
import { Editor, Empty, FeedState, PageTitle, PanelTitle, Status } from '../components/Common.jsx'

const editorTitles = {
  merchant: ['Sotuvchi qo‘shish', 'Sotuvchini tahrirlash'],
  category: ['Toifa qo‘shish', 'Toifani tahrirlash'],
  product: ['Mahsulot qo‘shish', 'Mahsulotni tahrirlash'],
}

function DirectoryEditor({ action, item, categories = [], close }) {
  const dispatch = useDispatch()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = form.get('name')
    const payload = { id: item?.id, name: item && name === displayName(item) ? item.name : name }
    if (action === 'merchant') Object.assign(payload, {
      type: form.get('type'), region: item && form.get('region') === regionLabel(item.region) ? item.region : form.get('region'), active: form.get('active') === 'on',
      rating: form.get('rating') === '' ? null : Number(form.get('rating')),
    })
    if (action === 'product') Object.assign(payload, {
      categoryId: form.get('categoryId'), unit: form.get('unit') ?? item?.unit, active: form.get('active') === 'on',
    })
    setBusy(true)
    setError('')
    try {
      await dispatch(commitChange({ action, payload })).unwrap()
      close()
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  return <Editor title={editorTitles[action][item ? 1 : 0]} close={close}>
    <form onSubmit={submit} className="grid gap-4">
      <label className="field">Nom<input className="input" name="name" defaultValue={displayName(item)} minLength={2} maxLength={action === 'category' ? 100 : 150} required autoFocus /></label>
      {action === 'merchant' && <>
        <label className="field">Sotuvchi turi<select className="select" name="type" defaultValue={item?.type ?? 'Local shop'}>
          {merchantTypes.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}
        </select></label>
        <label className="field">Hudud<input className="input" name="region" defaultValue={regionLabel(item?.region ?? '')} maxLength={300} required /></label>
        <label className="field">Reyting (0–5, ixtiyoriy)<input className="input" name="rating" type="number" min="0" max="5" step="any" defaultValue={item?.rating ?? ''} /></label>
      </>}
      {action === 'product' && <>
        <label className="field">Toifa<select className="select" name="categoryId" defaultValue={item?.categoryId ?? ''} required>
          <option value="" disabled>Toifani tanlang</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{displayName(category)}</option>)}
        </select></label>
        <label className="field">Taqqoslash birligi<select className="select" name="unit" defaultValue={item?.unit ?? 'kg'} disabled={item?.linked}>
          {units.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
        </select></label>
      </>}
      {action !== 'category' && <label className="flex items-center gap-2"><input className="checkbox checkbox-primary checkbox-sm" name="active" type="checkbox" defaultChecked={item?.active ?? true} /> Faol</label>}
      {error && <p role="alert" className="text-error">{error}</p>}
      <div className="mt-2 flex justify-end gap-2"><button className="btn btn-ghost" type="button" onClick={close}>Bekor qilish</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button></div>
    </form>
  </Editor>
}

export function Merchants() {
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [editor, setEditor] = useState(null)
  const feed = useFeed({ kind: 'merchants', q: search, type })
  const items = feed.rows

  return <>
    <PageTitle title="Sotuvchilar" help="Savdo tarmoqlari, bozorlar va mustaqil do‘konlarni boshqaring.">
      <button className="btn btn-primary" onClick={() => setEditor({})}><Plus size={18} /> Sotuvchi qo‘shish</button>
    </PageTitle>
    <section className="surface">
      <PanelTitle title="Sotuvchilar ro‘yxati" help={`${feed.total} ta mos savdo nuqtasi`} />
      <div className="filter-bar">
        <label className="input search-field"><Search size={17} /><input aria-label="Sotuvchilarni qidirish" placeholder="Nom yoki hudud bo‘yicha qidirish" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <select className="select" aria-label="Sotuvchi turi bo‘yicha filtrlash" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">Barcha sotuvchi turlari</option>{merchantTypes.map((entry) => <option key={entry} value={entry}>{typeLabel(entry)}</option>)}
        </select>
      </div>
      {items.length ? <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>Sotuvchi</th><th>Turi</th><th>Hudud</th><th>Reyting</th><th>Holat</th><th><span className="sr-only">Amallar</span></th></tr></thead>
        <tbody><ScrollBatch items={items} as="tr" columns={6} remote={feed.remote}>{(item) => <tr key={item.id}>
          <td className="font-semibold">{displayName(item)}</td><td>{typeLabel(item.type)}</td><td>{regionLabel(item.region)}</td>
          <td>{item.rating === null ? 'Baholanmagan' : <span className="rating-label"><Star size={15} />{tenth.format(item.rating)} / 5</span>}</td>
          <td><Status>{item.active ? 'Active' : 'Archived'}</Status></td>
          <td><button className="btn btn-sm btn-ghost" onClick={() => setEditor({ item })} aria-label={`${displayName(item)} — tahrirlash`}><Edit3 size={16} /></button></td>
        </tr>}</ScrollBatch></tbody>
      </table></div> : <FeedState feed={feed} label="Sotuvchilar yuklanmoqda…">
        <Empty>Filtrlarga mos sotuvchilar topilmadi.</Empty>
      </FeedState>}
    </section>
    {editor && <DirectoryEditor item={editor.item} action="merchant" close={() => setEditor(null)} />}
  </>
}

export function Catalog({ db }) {
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [editor, setEditor] = useState(null)
  const [group, setGroup] = useState(null)
  const feed = useFeed({ kind: 'products', q: search, category: categoryId })
  const categories = useFeed({ kind: 'categories' })
  const items = feed.rows
  return <>
    <PageTitle title="Katalog" help="Narxlar importida ishlatiladigan mahsulotlar va taqqoslash birliklarini boshqaring.">
      <button className="btn btn-primary" onClick={() => setEditor({ action: 'product' })} disabled={!db.categories.length}><Plus size={18} /> Mahsulot qo‘shish</button>
    </PageTitle>
    <div className="catalog-grid">
      <section className="surface min-w-0">
        <PanelTitle title="Mahsulotlar" help={`${feed.total} ta mos mahsulot`} />
        <div className="filter-bar">
          <label className="input search-field"><Search size={17} /><input aria-label="Mahsulotlarni qidirish" placeholder="Mahsulot nomini qidirish" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <select className="select" aria-label="Toifa bo‘yicha filtrlash" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Barcha toifalar</option>
            {db.categories.map((category) => <option value={category.id} key={category.id}>{displayName(category)}</option>)}
          </select>
        </div>
        {items.length ? <div className="table-scroll"><table className="table market-table">
          <thead><tr><th>Mahsulot</th><th>Toifa</th><th>Birlik</th><th>Holat</th><th><span className="sr-only">Amallar</span></th></tr></thead>
          <tbody><ScrollBatch items={items} as="tr" columns={5} remote={feed.remote}>{(item) => <tr key={item.id}>
            <td className="font-semibold">{displayName(item)}</td><td>{displayName(db.categories.find(({ id }) => id === item.categoryId))}</td><td>{unitLabel(item.unit)}</td>
            <td><Status>{item.active ? 'Active' : 'Archived'}</Status></td>
            <td><button className="btn btn-sm btn-ghost" onClick={() => {
              if (item.listingIds?.length > 1) setGroup(item)
              else setEditor({ item, action: 'product' })
            }} aria-label={`${displayName(item)} — tahrirlash`}><Edit3 size={16} /></button></td>
          </tr>}</ScrollBatch></tbody>
        </table></div> : <FeedState feed={feed} label="Mahsulotlar yuklanmoqda…">
          <Empty>Filtrlarga mos mahsulotlar topilmadi.</Empty>
        </FeedState>}
      </section>
      <section className="surface self-start">
        <PanelTitle title="Toifalar"><button className="btn btn-sm action-secondary" onClick={() => setEditor({ action: 'category' })}><Plus size={16} /> Toifa qo‘shish</button></PanelTitle>
        {categories.rows.length ? <ul className="category-list"><ScrollBatch items={categories.rows} remote={categories.remote}>{(item) => <li key={item.id}>
          <span><strong>{displayName(item)}</strong><small>{(db.productGroups ?? db.products).filter((row) => row.categoryId === item.id).length} ta mahsulot</small></span>
          <button aria-label={`${displayName(item)} — tahrirlash`} className="btn btn-sm btn-ghost" onClick={() => setEditor({ item, action: 'category' })}><Edit3 size={16} /></button>
        </li>}</ScrollBatch></ul> : <FeedState feed={categories} label="Toifalar yuklanmoqda…">
          <Empty>Boshlash uchun toifa qo‘shing.</Empty>
        </FeedState>}
      </section>
    </div>
    {group && <Editor title={`${displayName(group)} — sotuvchini tanlang`} close={() => setGroup(null)}>
      <ul className="category-list"><ScrollBatch items={db.products.filter(({ id }) => group.listingIds.includes(id))}>{(item) => <li key={item.id}>
        <button className="btn btn-ghost" type="button" onClick={() => {
          setGroup(null)
          setEditor({ item, action: 'product' })
        }}>{displayName(db.merchants.find(({ id }) => id === item.merchantId)) || 'Kuzatuv yozuvi'}</button>
      </li>}</ScrollBatch></ul>
    </Editor>}
    {editor && <DirectoryEditor item={editor.item} action={editor.action} categories={db.categories} close={() => setEditor(null)} />}
  </>
}
