import { usePreferences } from '../data/preferences.js'
import { Link } from 'react-router-dom'
import { dateLabel } from '../data/market.js'
import { tenth } from '../data/uzbek.js'
import { Empty, FeedState, PanelTitle } from './Common.jsx'
import { ScrollBatch } from './ScrollBatch.jsx'

const legalSource = 'https://lex.uz/docs/-6907023'
const calendarDate = (date, language) => dateLabel(date, { day: 'numeric', month: 'long' }, language)
const increase = (percent, language) => `+${tenth.format(percent, language)}%`

export function CompetitionSignals({ feed }) {
  const { t, language } = usePreferences()
  return <section className="surface mb-5" aria-labelledby="competition-signals-heading">
    <PanelTitle title={<span id="competition-signals-heading">{t('Raqobat signallari')}</span>}
      help={t('Bir yoki ikki kun ichida bir xil mahsulot narxini oshirgan tarmoq filiallari.')} />
    {feed.rows.length ? <ul className="grid gap-3 px-4 pb-4"><ScrollBatch items={feed.rows} remote={feed.remote}>{(signal) =>
      signal.status !== 'review'
        ? <li className="rounded-lg border px-4 py-3 text-sm" key={signal.id}>
          <strong>{signal.product} · {calendarDate(signal.startDate, language)}{signal.endDate !== signal.startDate && ` – ${calendarDate(signal.endDate, language)}`}</strong>
          <p>{signal.branches.length}{' ' + t('ta tarmoq filialida oshish kuzatilgan.')}</p>
          {signal.status === 'local-increase'
            ? <p>{t('Kichik do‘konlarda ham narx oshgan.') + ' '}{signal.localIncreases.map(({ name, change }) => `${name} ${increase(change, language)}`).join(' · ')}</p>
            : <p>{t('Kichik do‘konlarning taqqoslanadigan narx kuzatuvlari yetarli emas.')}</p>}
          {signal.synthetic && <span className="badge badge-outline mt-2">{t('Sintetik ma’lumot')}</span>}
        </li> : <li className="competition-card rounded-xl border p-4" key={signal.id}>
        <p className="text-sm text-muted">{calendarDate(signal.startDate, language)}
          {signal.endDate !== signal.startDate && ` – ${calendarDate(signal.endDate, language)}`}</p>
        <h3 className="mt-1 text-lg font-semibold">{signal.product} · {signal.branches.length}{' ' + t('ta filialda narx oshgan')}</h3>
        <p className="mt-1 text-sm">{signal.chainCount}{' ' + t('ta savdo tarmog‘i ·') + ' '}{increase(signal.minChange, language)} – {increase(signal.maxChange, language)}</p>
        <ul className="mt-3 flex flex-wrap gap-2">{signal.branches.map(({ id, merchant, name, change }) => <li key={id}>
          <Link className="competition-branch text-link rounded-lg px-3 py-1.5 text-sm" to={`/alerts?focus=${id}`}>
            {merchant} · {name} · {increase(change, language)}
          </Link>
        </li>)}</ul>
        <p className="mt-4 text-sm">{t('Taqqoslangan kichik sotuvchilarda narx oshmagan:') + ' '}{signal.localSellers.join(', ')}.</p>
        <p className="text-sm text-muted">{t('Tashqi omillar va oshish sabablarini alohida tekshirish kerak.')}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="badge badge-warning">{t('Tekshirish tavsiya etiladi')}</span>
          {signal.synthetic && <span className="badge badge-outline">{t('Sintetik ma’lumot')}</span>}
          <a className="text-link" href={legalSource} target="_blank" rel="noopener noreferrer">{t('VMQ 256, 4-ilova, 8-band')}</a>
        </div>
      </li>}</ScrollBatch></ul> : <FeedState feed={feed} label={t('Raqobat signallari yuklanmoqda…')}>
      <Empty>{t('Hozircha narx kuzatuvlari bilan tasdiqlangan signal yo‘q.')}</Empty>
    </FeedState>}
    {feed.error && feed.rows.length > 0 && <button className="btn btn-outline m-4" onClick={feed.retry}>{t('Qayta urinish')}</button>}
  </section>
}
