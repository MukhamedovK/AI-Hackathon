import { Chart, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { Line } from 'react-chartjs-2'
import { Store } from 'lucide-react'
import { asMoney, dateLabel, money } from '../data/market.js'
import { displayName, unitLabel } from '../data/uzbek.js'
import { usePreferences } from '../data/preferences.js'

Chart.register(LineElement, LinearScale, PointElement, Tooltip)

const dayMs = 86_400_000
const minuteMs = 60_000
export default function BranchChartCard({ row, product }) {
  const { t, theme, language } = usePreferences()
  const latest = row.points.at(-1)
  const unit = t(unitLabel(product?.unit))
  const formatPrice = (price) => `${asMoney(price, language)} / ${unit}`
  const intraday = Boolean(latest?.observedAt)
  const time = new Intl.DateTimeFormat(language, { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const exactTime = new Intl.DateTimeFormat(language, { timeZone: 'Asia/Tashkent', timeStyle: 'medium', hourCycle: 'h23' })
  const tickLabel = (value) => intraday ? time.format(value * minuteMs) : dateLabel(value * dayMs, {}, language)
  const lineColor = theme === 'dark' ? '#a49bff' : '#5145df'
  const tickColor = theme === 'dark' ? '#aebad0' : '#586580'
  const data = {
    datasets: [{
      data: row.points.map(({ date, observedAt, price }) => ({
        x: intraday ? Date.parse(observedAt) / minuteMs : Date.parse(date) / dayMs, y: price,
      })),
      borderColor: lineColor,
      backgroundColor: lineColor,
      pointRadius: row.points.length > 30 ? 2 : 3,
      pointHoverRadius: 5,
      borderWidth: 2,
    }],
  }
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    parsing: false,
    interaction: { mode: 'nearest', axis: 'x', intersect: false },
    scales: {
      x: { type: 'linear', offset: true, grid: { display: false },
        ticks: { color: tickColor, precision: 0, maxTicksLimit: 5, maxRotation: 0, callback: tickLabel } },
      y: { grace: '8%', grid: { color: theme === 'dark' ? '#334158' : '#e1e6f0' },
        ticks: { color: tickColor, maxTicksLimit: 5, callback: (price) => money.format(price, language) } },
    },
    plugins: { tooltip: { callbacks: {
      title: ([point]) => intraday ? exactTime.format(point.parsed.x * minuteMs) : tickLabel(point.parsed.x),
      label: ({ parsed }) => formatPrice(parsed.y),
    } } },
  }
  return <li className="branch-chart-card min-w-0 rounded-xl border p-4">
    <div className="flex items-center gap-3">
      <span className="metric-icon indigo" aria-hidden="true"><Store size={17} /></span>
      <div className="min-w-0">
        <h3 className="break-words text-base font-semibold">{row.name}</h3>
        {row.company && <p className="break-words text-sm text-muted">{row.company}</p>}
      </div>
    </div>
    {latest ? <>
      <div className="my-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <strong className="text-lg tabular-nums">{formatPrice(latest.price)}</strong>
        <span className="text-xs text-muted">{t('So‘nggi narx ·')}{' '}
          {intraday ? exactTime.format(new Date(latest.observedAt)) : dateLabel(latest.date, { month: 'long' }, language)}</span>
      </div>
      <div className="relative h-44 min-w-0">
        <Line data={data} options={options} role="img" aria-label={t('{0} · {1} narxlar tarixi', row.name, displayName(product))} />
      </div>
    </> : <p className="my-3 text-sm text-muted">{t('Tanlangan davrda filial narxlari bo‘yicha kuzatuv yo‘q.')}</p>}
  </li>
}
