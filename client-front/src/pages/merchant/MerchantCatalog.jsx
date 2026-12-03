import { ScrollBatch } from '../../components/ScrollBatch.jsx'
import { Loading } from '../../components/Loading.jsx'
import { useEffect, useState } from 'react'
import { MessageSquare, Pencil, Plus, Star } from 'lucide-react'
import { dateText, money, number, unit } from '../../data/catalog.js'
import { companyError, merchantProductApi } from '../../data/repository.js'
import { CompanyProductForm } from './CompanyProductForm.jsx'

function ProductComments({ product, onClose }) {
  const [comments, setComments] = useState(null)
  const [error, setError] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    merchantProductApi.comments(product._id, offset, controller.signal).then(
      ({ comments: items, nextOffset }) => {
        if (controller.signal.aborted) return
        setComments((previous) => offset ? [...(previous ?? []), ...items] : items)
        setPage({ offset, nextOffset })
      },
      (failure) => { if (!controller.signal.aborted) setError(companyError(failure)) },
    )
    return () => controller.abort()
  }, [product._id, offset])

  return <section className="panel mt-4" aria-label="Mahsulot izohlari">
    <div className="merchant-panel-title">
      <h2>{product.name} izohlari</h2>
      <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>Yopish</button>
    </div>
    {error ? <p className="form-error m-4" role="alert">{error}</p>
      : !comments ? <Loading className="merchant-empty">Izohlar yuklanmoqda…</Loading>
        : comments.length ? <ul className="divide-y">
          <ScrollBatch items={comments}
            remote={{ hasMore: page?.nextOffset != null, busy: page?.offset !== offset, load: () => setOffset(page.nextOffset) }}>{({ _id, text, createdAt }) => <li className="p-4" key={_id}>
            <p className="whitespace-pre-wrap break-words">{text}</p>
            <time className="text-sm opacity-70" dateTime={createdAt}>{dateText(createdAt?.slice(0, 10))}</time>
          </li>}</ScrollBatch>
        </ul> : <p className="merchant-empty">Hozircha izohlar yo‘q.</p>}
  </section>
}

export function MerchantCatalog() {
  const [products, setProducts] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [offset, setOffset] = useState(0)
  const [nextOffset, setNextOffset] = useState(null)
  const [loadedOffset, setLoadedOffset] = useState(null)
  const [editor, setEditor] = useState(null)
  const editedProduct = editor?.product
  const [commentProductId, setCommentProductId] = useState(null)
  const commentProduct = products?.find(({ _id }) => _id === commentProductId)

  useEffect(() => {
    const controller = new AbortController()
    merchantProductApi.list(offset, controller.signal).then(
      ({ products: items, nextOffset }) => {
        if (controller.signal.aborted) return
        setProducts((previous) => offset === 0 ? items : [...new Map([...previous, ...items].map((item) => [item._id, item])).values()])
        setNextOffset(nextOffset)
        setLoadedOffset(offset)
      },
      (failure) => { if (!controller.signal.aborted) setError(companyError(failure)) },
    )
    return () => controller.abort()
  }, [revision, offset])

  function saved(product) {
    setProducts((items) => editedProduct
      ? items.map((item) => item._id === product._id ? product : item)
      : [product, ...items])
    setNotice(editedProduct ? 'Mahsulot yangilandi.' : 'Mahsulot qo‘shildi.')
    setEditor(null)
    if (!editedProduct) {
      setOffset(0)
      setRevision((value) => value + 1)
    }
  }

  return <>
    <header className="merchant-heading">
      <h1>Mahsulotlar</h1>
      <button className="btn btn-primary" type="button" disabled={!products || !!editor}
        onClick={() => { setNotice(''); setEditor({}) }}><Plus size={18} /> Mahsulot qo‘shish</button>
    </header>
    {notice && <p className="mb-4" role="status">{notice}</p>}
    {editor && <section className="panel mb-4 p-4">
      <h2 className="mb-4">{editedProduct ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot'}</h2>
      <CompanyProductForm product={editedProduct} onSaved={saved} onClose={() => setEditor(null)} />
    </section>}
    <section className="panel">
      <div className="merchant-panel-title"><h2>Mahsulotlar ro‘yxati</h2></div>
      {error ? <div className="merchant-empty">
        <p className="form-error" role="alert">{error}</p>
        <button className="btn btn-outline mt-2" onClick={() => { setError(''); setRevision((value) => value + 1) }}>Qayta urinish</button>
      </div> : !products ? <Loading className="merchant-empty">Mahsulotlar yuklanmoqda…</Loading>
        : !products.length ? <p className="merchant-empty">Hali mahsulot qo‘shilmagan.</p>
          : <div className="merchant-table-scroll"><table className="table merchant-table">
            <thead><tr><th>Mahsulot</th><th>Filial</th><th>Narx</th><th>Qoldiq</th><th>Reyting</th><th>Amallar</th></tr></thead>
            <tbody><ScrollBatch items={products} as="tr" columns={6}
              remote={{ hasMore: nextOffset != null, busy: offset !== loadedOffset, load: () => setOffset(nextOffset) }}>{(product) => <tr key={product._id}>
              <td><strong>{product.name}</strong><small>{product.category?.name}</small></td>
              <td>{product.branch?.name ?? 'Filial tanlanmagan'}</td>
              <td>{money(product.price)} / {unit(product.unit ?? 'item')}</td>
              <td>{number(product.stock, 3)} {unit(product.unit ?? 'item')}</td>
              <td>{product.rating?.value == null ? 'Baholanmagan' : <span className="merchant-rating"><Star size={15} />{number(product.rating.value, 1)} / 5</span>}</td>
              <td><div className="merchant-row-actions">
                <button className="btn btn-ghost btn-sm" type="button" disabled={!!editor} aria-label={`${product.name} — tahrirlash`}
                  onClick={() => { setNotice(''); setEditor({ product }) }}><Pencil size={15} /></button>
                <button className="btn btn-outline btn-sm" type="button"
                  aria-expanded={commentProductId === product._id}
                  aria-label={`${product.name} — izohlar`}
                  onClick={() => setCommentProductId((id) => id === product._id ? null : product._id)}><MessageSquare size={15} /> Izohlar</button>
              </div></td>
            </tr>}</ScrollBatch></tbody>
          </table></div>}
    </section>
    {commentProduct && <ProductComments key={commentProduct._id} product={commentProduct} onClose={() => setCommentProductId(null)} />}
  </>
}
