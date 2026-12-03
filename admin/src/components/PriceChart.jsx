import { useEffect, useId, useRef, useState } from 'react'
import { decimal, tenth, unitLabel } from '../data/uzbek.js'
import { dateLabel, money } from '../data/market.js'
import { Empty } from './Common.jsx'

const colors = ['#5145df', '#00a58b', '#e47b38', '#ad53c0', '#2685bf', '#b39318', '#677e9b']

function plotBounds(width, height) {
  return { left: width < 450 ? 52 : 64, right: width - 15, top: 16, bottom: height - 34 }
}

function datePosition(dates, { left, right }) {
  const first = Date.parse(dates[0])
  const last = Date.parse(dates.at(-1))
  return (date) => first === last ? (left + right) / 2
    : left + (Date.parse(date) - first) / (last - first) * (right - left)
}

function draw(canvas, series, dates, activeDate) {
  const { width, height } = canvas.getBoundingClientRect()
  if (!width || !height) return

  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const context = canvas.getContext('2d')
  if (!context) return
  context.scale(canvas.width / width, canvas.height / height)

  const values = series.flatMap(({ points }) => points.map(({ value }) => value))
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = Math.max((high - low) * 0.15, high * 0.04, 1)
  const min = Math.max(0, low - pad)
  const max = high + pad
  const bounds = plotBounds(width, height)
  const { left, right, top, bottom } = bounds
  const x = datePosition(dates, bounds)
  const y = (value) => bottom - (value - min) / (max - min) * (bottom - top)

  context.font = '12px system-ui'
  context.textAlign = 'right'
  context.fillStyle = '#66728a'
  context.strokeStyle = '#e8ebf3'
  for (let grid = 0; grid <= 4; grid++) {
    const position = top + (bottom - top) * grid / 4
    const value = max - (max - min) * grid / 4
    context.fillText(money.format(value), left - 8, position + 4, left - 10)
    context.beginPath()
    context.moveTo(left, position)
    context.lineTo(right, position)
    context.stroke()
  }
  context.textAlign = 'center'
  const slots = Math.min(dates.length, width < 500 ? 3 : 6)
  for (let index = 0; index < slots; index++) {
    const date = dates[Math.round(index * (dates.length - 1) / Math.max(1, slots - 1))]
    const labelX = Math.min(width - 25, Math.max(left, x(date)))
    context.fillText(dateLabel(date), labelX, bottom + 23)
  }

  context.strokeStyle = '#9b98c8'
  context.setLineDash([4, 4])
  context.beginPath()
  context.moveTo(x(activeDate), top)
  context.lineTo(x(activeDate), bottom)
  context.stroke()
  context.setLineDash([])

  for (const { points, color } of series) {
    context.strokeStyle = color
    context.lineWidth = 2.4
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(x(points[0].date), y(points[0].value))
    for (const point of points.slice(1)) context.lineTo(x(point.date), y(point.value))
    context.stroke()
    context.fillStyle = color
    for (const point of points) {
      context.beginPath()
      context.arc(x(point.date), y(point.value), 3, 0, Math.PI * 2)
      context.fill()
    }
  }

  for (const { points, color } of series) {
    const point = points.find(({ date }) => date === activeDate)
    if (!point) continue
    context.beginPath()
    context.arc(x(point.date), y(point.value), 5, 0, Math.PI * 2)
    context.fillStyle = color
    context.strokeStyle = '#ffffff'
    context.lineWidth = 2
    context.fill()
    context.stroke()
  }
}

function closestDate(event, dates) {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
  const pointerX = event.clientX - left
  const pointerY = event.clientY - top
  const bounds = plotBounds(width, height)
  const slop = 8
  if (pointerX < bounds.left - slop || pointerX > bounds.right + slop
    || pointerY < bounds.top - slop || pointerY > bounds.bottom + slop) return null

  const x = datePosition(dates, bounds)
  return dates.reduce((closest, date) =>
    Math.abs(x(date) - pointerX) < Math.abs(x(closest) - pointerX) ? date : closest)
}

const signed = (value, formatter) => (value > 0 ? '+' : '') + formatter.format(value)

function PriceDetails({ id, date, series, unit }) {
  return <div className="chart-details" id={id}>
    <p className="chart-details-date">{dateLabel(date, { month: 'long', year: 'numeric' })}</p>
    <ul className="chart-details-list">
      {series.map(({ id, name, color, points }) => {
        const index = points.findIndex((point) => point.date === date)
        if (index < 0) return null
        const { value } = points[index]
        const previous = points[index - 1]?.value
        const change = previous === undefined ? null : value - previous
        return <li key={id}>
          <span className="chart-seller"><span className="chart-dot" style={{ backgroundColor: color }} />{name}</span>
          <strong>{decimal.format(value)} so‘m / {unit}</strong>
          {change === null ? <span className="chart-change">Davrdagi birinchi kuzatuv</span>
            : <span className={`chart-change ${change > 0 ? 'chart-rise' : change < 0 ? 'chart-fall' : ''}`}>
              {change === 0 ? 'O‘zgarish yo‘q' : <>
                {signed(change, decimal)} so‘m
                {previous > 0 && ` (${signed(change / previous * 100, tenth)}%)`}
              </>}
            </span>}
        </li>
      })}
    </ul>
  </div>
}

function InteractivePriceChart({ series, unit }) {
  const canvasRef = useRef(null)
  const hintId = useId()
  const detailsId = useId()
  const [selectedDate, setSelectedDate] = useState(null)
  const [hoveredDate, setHoveredDate] = useState(null)
  const dates = [...new Set(series.flatMap(({ points }) => points.map(({ date }) => date)))].sort()
  const currentDate = dates.includes(selectedDate) ? selectedDate : dates.at(-1)
  const activeDate = dates.includes(hoveredDate) ? hoveredDate : currentDate
  const currentIndex = dates.indexOf(currentDate)
  const label = unitLabel(unit)

  useEffect(() => {
    const canvas = canvasRef.current
    const render = () => draw(canvas, series, dates, activeDate)
    render()
    const observer = new ResizeObserver(render)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [series, dates, activeDate])

  function selectDate(date) {
    setHoveredDate(null)
    setSelectedDate(date)
  }

  function moveSelection(event) {
    const offsets = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }
    let nextIndex
    if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = dates.length - 1
    else if (Object.hasOwn(offsets, event.key)) {
      nextIndex = Math.max(0, Math.min(dates.length - 1, currentIndex + offsets[event.key]))
    } else return
    event.preventDefault()
    selectDate(dates[nextIndex])
  }

  return <div>
    <div className="chart-caption">
      <p className="chart-unit">1 {label} uchun, so‘mda</p>
      <p className="chart-hint" id={hintId}>Narxni ko‘rish uchun nuqtani tanlang yoki strelka tugmalaridan foydalaning.</p>
    </div>
    <div className="price-plot" role="slider" tabIndex={0} aria-label="Narxlar tarixi sanasi"
      aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={currentIndex + 1}
      aria-valuetext={dateLabel(currentDate, { month: 'long', year: 'numeric' })}
      aria-describedby={hintId} aria-controls={detailsId}
      onKeyDown={moveSelection}
      onPointerMove={(event) => { if (event.pointerType !== 'touch') setHoveredDate(closestDate(event, dates)) }}
      onPointerLeave={() => setHoveredDate(null)}
      onClick={(event) => {
        const date = closestDate(event, dates)
        if (date) selectDate(date)
      }}>
      <canvas ref={canvasRef} className="price-canvas" aria-hidden="true" />
    </div>
    <ul className="chart-legend">{series.map(({ id, name, color }) => <li key={id}>
      <span className="chart-dot" style={{ backgroundColor: color }} />{name}
    </li>)}</ul>
    <PriceDetails id={detailsId} date={activeDate} series={series} unit={label} />
  </div>
}

export function PriceChart({ series, unit }) {
  if (!series.length) return <Empty>Tanlangan mahsulot bo‘yicha narxlar tarixi mavjud emas.</Empty>

  const coloredSeries = series.map((line, index) => ({ ...line, color: colors[index % colors.length] }))
  return <InteractivePriceChart series={coloredSeries} unit={unit} />
}
