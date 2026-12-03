import { Link } from 'react-router-dom'
import { dateLabel } from '../data/market.js'
import { tenth } from '../data/uzbek.js'
import { Empty, FeedState, PanelTitle } from './Common.jsx'
import { ScrollBatch } from './ScrollBatch.jsx'

const legalSource = 'https://lex.uz/docs/-6907023'
const calendarDate = (date) => dateLabel(date, { day: 'numeric', month: 'long' })
const increase = (percent) => `+${tenth.format(percent)}%`

export function CompetitionSignals({ feed }) {
  return <section className="surface mb-5" aria-labelledby="competition-signals-heading">
    <PanelTitle title={<span id="competition-signals-heading">Raqobat signallari</span>}
      help="Bir yoki ikki kun ichida bir xil mahsulot narxini oshirgan tarmoq filiallari." />
    {feed.rows.length ? <ul className="grid gap-3 px-4 pb-4"><ScrollBatch items={feed.rows} remote={feed.remote}>{(signal) =>
      signal.status !== 'review'
        ? <li className="rounded-lg border px-4 py-3 text-sm" key={signal.id}>
          <strong>{signal.product} · {calendarDate(signal.startDate)}{signal.endDate !== signal.startDate && ` – ${calendarDate(signal.endDate)}`}</strong>
          <p>{signal.branches.length} ta tarmoq filialida oshish kuzatilgan.</p>
          {signal.status === 'local-increase'
            ? <p>Kichik do‘konlarda ham narx oshgan. {signal.localIncreases.map(({ name, change }) => `${name} ${increase(change)}`).join(' · ')}</p>
            : <p>Kichik do‘konlarning taqqoslanadigan narx kuzatuvlari yetarli emas.</p>}
          {signal.synthetic && <span className="badge badge-outline mt-2">Sintetik ma’lumot</span>}
        </li> : <li className="rounded-xl border border-amber-200 bg-amber-50 p-4" key={signal.id}>
        <p className="text-sm text-muted">{calendarDate(signal.startDate)}
          {signal.endDate !== signal.startDate && ` – ${calendarDate(signal.endDate)}`}</p>
        <h3 className="mt-1 text-lg font-semibold">{signal.product} · {signal.branches.length} ta filialda narx oshgan</h3>
        <p className="mt-1 text-sm">{signal.chainCount} ta savdo tarmog‘i · {increase(signal.minChange)} – {increase(signal.maxChange)}</p>
        <ul className="mt-3 flex flex-wrap gap-2">{signal.branches.map(({ id, merchant, name, change }) => <li key={id}>
          <Link className="text-link rounded-lg bg-white px-3 py-1.5 text-sm" to={`/alerts?focus=${id}`}>
            {merchant} · {name} · {increase(change)}
          </Link>
        </li>)}</ul>
        <p className="mt-4 text-sm">Taqqoslangan kichik sotuvchilarda narx oshmagan: {signal.localSellers.join(', ')}.</p>
        <p className="text-sm text-muted">Tashqi omillar va oshish sabablarini alohida tekshirish kerak.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="badge badge-warning">Tekshirish tavsiya etiladi</span>
          {signal.synthetic && <span className="badge badge-outline">Sintetik ma’lumot</span>}
          <a className="text-link" href={legalSource} target="_blank" rel="noopener noreferrer">VMQ 256, 4-ilova, 8-band</a>
        </div>
      </li>}</ScrollBatch></ul> : <FeedState feed={feed} label="Raqobat signallari yuklanmoqda…">
      <Empty>Hozircha narx kuzatuvlari bilan tasdiqlangan signal yo‘q.</Empty>
    </FeedState>}
    {feed.error && feed.rows.length > 0 && <button className="btn btn-outline m-4" onClick={feed.retry}>Qayta urinish</button>}
    <div className="panel-footer"><a className="text-link" href={`${import.meta.env.BASE_URL}next-stage.html`}
      target="_blank" rel="noopener noreferrer">Keyingi bosqich slaydi</a></div>
  </section>
}
