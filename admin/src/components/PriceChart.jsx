import { useEffect, useRef } from 'react'
import { unitLabel } from '../data/uzbek.js'
import { dateLabel, money } from '../data/market.js'
import { Empty } from './Common.jsx'

const colors = ['#5145df', '#00a58b', '#e47b38', '#ad53c0', '#2685bf', '#b39318', '#677e9b']

function draw(canvas, series) {
  const { width, height } = canvas.getBoundingClientRect()
  if (!width || !height) return
  const ratio = window.devicePixelRatio || 1
  canvas.width = width * ratio
  canvas.height = height * ratio
  const context = canvas.getContext('2d')
  context.scale(ratio, ratio)
  const points = series.flatMap((line) => line.points)
  const dates = [...new Set(points.map(({ date }) => date))].sort()
  const values = points.map(({ value }) => value)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = Math.max((high - low) * 0.15, high * 0.04, 1)
  const min = Math.max(0, low - pad)
  const max = high + pad
  const left = width < 450 ? 52 : 64
  const right = width - 15
  const top = 16
  const bottom = height - 34
  const dateMin = Date.parse(dates[0])
  const dateMax = Date.parse(dates.at(-1))
  const x = (date) => dateMin === dateMax ? (left + right) / 2
    : left + (Date.parse(date) - dateMin) / (dateMax - dateMin) * (right - left)
  const y = (value) => bottom - (value - min) / (max - min) * (bottom - top)

  context.font = '12px system-ui'
  context.textAlign = 'right'
  context.fillStyle = '#66728a'
  context.strokeStyle = '#e8ebf3'
  for (let grid = 0; grid <= 4; grid++) {
    const position = top + (bottom - top) * grid / 4
    const value = max - (max - min) * grid / 4
    context.fillText(money.format(value), left - 8, position + 4)
    context.beginPath()
    context.moveTo(left, position)
    context.lineTo(right, position)
    context.stroke()
  }
  context.textAlign = 'center'
  const slots = Math.min(dates.length, width < 500 ? 3 : 6)
  // Evenly sample observed dates without inventing values for missing dates.
  for (let index = 0; index < slots; index++) {
    const date = dates[Math.round(index * (dates.length - 1) / Math.max(1, slots - 1))]
    const labelX = Math.min(width - 25, Math.max(left, x(date)))
    context.fillText(dateLabel(date), labelX, bottom + 23)
  }

  series.forEach(({ points: line }, index) => {
    const color = colors[index % colors.length]
    context.strokeStyle = color
    context.lineWidth = 2.4
    context.lineJoin = 'round'
    context.beginPath()
    for (const [pointIndex, point] of line.entries()) {
      if (pointIndex === 0) context.moveTo(x(point.date), y(point.value))
      else context.lineTo(x(point.date), y(point.value))
    }
    context.stroke()
    context.fillStyle = color
    for (const point of line) {
      context.beginPath()
      context.arc(x(point.date), y(point.value), 2.8, 0, Math.PI * 2)
      context.fill()
    }
  })
}

export function PriceChart({ series, unit }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    draw(canvas, series)
    const observer = new ResizeObserver(() => draw(canvas, series))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [series])

  if (!series.length) return <Empty>Tanlangan mahsulot bo‘yicha narxlar tarixi mavjud emas.</Empty>

  return <div>
    <p className="chart-unit">1 {unitLabel(unit)} uchun, so‘mda</p>
    <canvas ref={ref} className="price-canvas" role="img" aria-label={`1 ${unitLabel(unit)} uchun narxlar tarixi (so‘mda): ${series.map(({ name }) => name).join(', ')}`} />
    <ul className="chart-legend">{series.map(({ name }, index) => <li key={name}>
      <span style={{ backgroundColor: colors[index % colors.length] }} />{name}
    </li>)}</ul>
  </div>
}
