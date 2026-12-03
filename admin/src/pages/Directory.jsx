import { usePreferences } from '../data/preferences.js'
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
  const { t } = usePreferences()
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

  return <Editor title={t(editorTitles[action][item ? 1 : 0])} close={close}>
    <form onSubmit={submit} className="grid gap-4">
      <label className="field">{t('Nom')}<input className="input" name="name" defaultValue={displayName(item)} minLength={2} maxLength={action === 'category' ? 100 : 150} required autoFocus /></label>
      {action === 'merchant' && <>
        <label className="field">{t('Sotuvchi turi')}<select className="select" name="type" defaultValue={item?.type ?? 'Local shop'}>
          {merchantTypes.map((type) => <option key={type} value={type}>{t(typeLabel(type))}</option>)}
        </select></label>
        <label className="field">{t('Hudud')}<input className="input" name="region" defaultValue={regionLabel(item?.region ?? '')} maxLength={300} required /></label>
        <label className="field">{t('Reyting (0–5, ixtiyoriy)')}<input className="input" name="rating" type="number" min="0" max="5" step="any" defaultValue={item?.rating ?? ''} /></label>
      </>}
      {action === 'product' && <>
        <label className="field">{t('Toifa')}<select className="select" name="categoryId" defaultValue={item?.categoryId ?? ''} required>
          <option value="" disabled>{t('Toifani tanlang')}</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{displayName(category)}</option>)}
        </select></label>
        <label className="field">{t('Taqqoslash birligi')}<select className="select" name="unit" defaultValue={item?.unit ?? 'kg'} disabled={item?.linked}>
          {units.map((unit) => <option key={unit} value={unit}>{t(unitLabel(unit))}</option>)}
        </select></label>
      </>}
      {action !== 'category' && <label className="flex items-center gap-2"><input className="checkbox checkbox-primary checkbox-sm" name="active" type="checkbox" defaultChecked={item?.active ?? true} />{' ' + t('Faol')}</label>}
      {error && <p role="alert" className="text-error">{t(error)}</p>}
      <div className="mt-2 flex justify-end gap-2"><button className="btn btn-ghost" type="button" onClick={close}>{t('Bekor qilish')}</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? t('Saqlanmoqda…') : t('Saqlash')}</button></div>
    </form>
  </Editor>
}

export function Merchants() {
  const { t, language } = usePreferences()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [editor, setEditor] = useState(null)
  const feed = useFeed({ kind: 'merchants', q: search, type })
  const items = feed.rows

  return <>
    <PageTitle title={t('Sotuvchilar')} help={t('Savdo tarmoqlari, bozorlar va mustaqil do‘konlarni boshqaring.')}>
      <button className="btn btn-primary" onClick={() => setEditor({})}><Plus size={18} />{' ' + t('Sotuvchi qo‘shish')}</button>
    </PageTitle>
    <section className="surface">
      <PanelTitle title={t('Sotuvchilar ro‘yxati')} help={t('{0} ta mos savdo nuqtasi', feed.total)} />
      <div className="filter-bar">
        <label className="input search-field"><Search size={17} /><input aria-label={t('Sotuvchilarni qidirish')} placeholder={t('Nom yoki hudud bo‘yicha qidirish')} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <select className="select" aria-label={t('Sotuvchi turi bo‘yicha filtrlash')} value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">{t('Barcha sotuvchi turlari')}</option>{merchantTypes.map((entry) => <option key={entry} value={entry}>{t(typeLabel(entry))}</option>)}
        </select>
      </div>
      {items.length ? <div className="table-scroll"><table className="table market-table">
        <thead><tr><th>{t('Sotuvchi')}</th><th>{t('Turi')}</th><th>{t('Hudud')}</th><th>{t('Reyting')}</th><th>{t('Holat')}</th><th><span className="sr-only">{t('Amallar')}</span></th></tr></thead>
        <tbody><ScrollBatch items={items} as="tr" columns={6} remote={feed.remote}>{(item) => <tr key={item.id}>
          <td className="font-semibold">{displayName(item)}</td><td>{t(typeLabel(item.type))}</td><td>{regionLabel(item.region)}</td>
          <td>{item.rating === null ? t('Baholanmagan') : <span className="rating-label"><Star size={15} />{tenth.format(item.rating, language)} / 5</span>}</td>
          <td><Status>{item.active ? 'Active' : 'Archived'}</Status></td>
          <td><button className="btn btn-sm btn-ghost" onClick={() => setEditor({ item })} aria-label={t("{0} — tahrirlash", displayName(item))}><Edit3 size={16} /></button></td>
        </tr>}</ScrollBatch></tbody>
      </table></div> : <FeedState feed={feed} label={t('Sotuvchilar yuklanmoqda…')}>
        <Empty>{t('Filtrlarga mos sotuvchilar topilmadi.')}</Empty>
      </FeedState>}
    </section>
    {editor && <DirectoryEditor item={editor.item} action="merchant" close={() => setEditor(null)} />}
  </>
}

export function Catalog({ db }) {
  const { t } = usePreferences()
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [editor, setEditor] = useState(null)
  const [group, setGroup] = useState(null)
  const feed = useFeed({ kind: 'products', q: search, category: categoryId })
  const categories = useFeed({ kind: 'categories' })
  const items = feed.rows
  return <>
    <PageTitle title={t('Katalog')} help={t('Narxlar importida ishlatiladigan mahsulotlar va taqqoslash birliklarini boshqaring.')}>
      <button className="btn btn-primary" onClick={() => setEditor({ action: 'product' })} disabled={!db.categories.length}><Plus size={18} />{' ' + t('Mahsulot qo‘shish')}</button>
    </PageTitle>
    <div className="catalog-grid">
      <section className="surface min-w-0">
        <PanelTitle title={t('Mahsulotlar')} help={t('{0} ta mos mahsulot', feed.total)} />
        <div className="filter-bar">
          <label className="input search-field"><Search size={17} /><input aria-label={t('Mahsulotlarni qidirish')} placeholder={t('Mahsulot nomini qidirish')} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <select className="select" aria-label={t('Toifa bo‘yicha filtrlash')} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">{t('Barcha toifalar')}</option>
            {db.categories.map((category) => <option value={category.id} key={category.id}>{displayName(category)}</option>)}
          </select>
        </div>
        {items.length ? <div className="table-scroll"><table className="table market-table">
          <thead><tr><th>{t('Mahsulot')}</th><th>{t('Toifa')}</th><th>{t('Birlik')}</th><th>{t('Holat')}</th><th><span className="sr-only">{t('Amallar')}</span></th></tr></thead>
          <tbody><ScrollBatch items={items} as="tr" columns={5} remote={feed.remote}>{(item) => <tr key={item.id}>
            <td className="font-semibold">{displayName(item)}</td><td>{displayName(db.categories.find(({ id }) => id === item.categoryId))}</td><td>{t(unitLabel(item.unit))}</td>
            <td><Status>{item.active ? 'Active' : 'Archived'}</Status></td>
            <td><button className="btn btn-sm btn-ghost" onClick={() => {
              if (item.listingIds?.length > 1) setGroup(item)
              else setEditor({ item, action: 'product' })
            }} aria-label={t("{0} — tahrirlash", displayName(item))}><Edit3 size={16} /></button></td>
          </tr>}</ScrollBatch></tbody>
        </table></div> : <FeedState feed={feed} label={t('Mahsulotlar yuklanmoqda…')}>
          <Empty>{t('Filtrlarga mos mahsulotlar topilmadi.')}</Empty>
        </FeedState>}
      </section>
      <section className="surface self-start">
        <PanelTitle title={t('Toifalar')}><button className="btn btn-sm action-secondary" onClick={() => setEditor({ action: 'category' })}><Plus size={16} />{' ' + t('Toifa qo‘shish')}</button></PanelTitle>
        {categories.rows.length ? <ul className="category-list"><ScrollBatch items={categories.rows} remote={categories.remote}>{(item) => <li key={item.id}>
          <span><strong>{displayName(item)}</strong><small>{(db.productGroups ?? db.products).filter((row) => row.categoryId === item.id).length}{' ' + t('ta mahsulot')}</small></span>
          <button aria-label={t("{0} — tahrirlash", displayName(item))} className="btn btn-sm btn-ghost" onClick={() => setEditor({ item, action: 'category' })}><Edit3 size={16} /></button>
        </li>}</ScrollBatch></ul> : <FeedState feed={categories} label={t('Toifalar yuklanmoqda…')}>
          <Empty>{t('Boshlash uchun toifa qo‘shing.')}</Empty>
        </FeedState>}
      </section>
    </div>
    {group && <Editor title={t("{0} — sotuvchini tanlang", displayName(group))} close={() => setGroup(null)}>
      <ul className="category-list"><ScrollBatch items={db.products.filter(({ id }) => group.listingIds.includes(id))}>{(item) => <li key={item.id}>
        <button className="btn btn-ghost" type="button" onClick={() => {
          setGroup(null)
          setEditor({ item, action: 'product' })
        }}>{displayName(db.merchants.find(({ id }) => id === item.merchantId)) || t('Kuzatuv yozuvi')}</button>
      </li>}</ScrollBatch></ul>
    </Editor>}
    {editor && <DirectoryEditor item={editor.item} action={editor.action} categories={db.categories} close={() => setEditor(null)} />}
  </>
}
