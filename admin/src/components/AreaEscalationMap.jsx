import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '../data/preferences.js'
import { tenth } from '../data/uzbek.js'
import { Empty, PanelTitle } from './Common.jsx'
import { Loading } from './Loading.jsx'

const width = 1200
const height = 620
const areaCodes = {
  'UZ-AN': 'andijan', 'UZ-BU': 'bukhara', 'UZ-FA': 'fergana', 'UZ-JI': 'jizzakh',
  'UZ-QR': 'karakalpakstan', 'UZ-QA': 'kashkadarya', 'UZ-XO': 'khorezm',
  'UZ-NG': 'namangan', 'UZ-NW': 'navoi', 'UZ-SA': 'samarkand', 'UZ-SU': 'surkhandarya',
  'UZ-SI': 'syrdarya', 'UZ-TK': 'tashkent-city', 'UZ-TO': 'tashkent-region',
}
// Illustrative fills for regions without an alert, kept outside the monitoring API.
const demoChanges = {
  andijan: 16, bukhara: 46, fergana: 8, jizzakh: 22, karakalpakstan: 6, kashkadarya: 31,
  khorezm: 15, namangan: 42, navoi: 19, samarkand: 12, surkhandarya: 5, syrdarya: 28,
  'tashkent-city': 51, 'tashkent-region': 9,
}
const bands = [
  { under: 10, color: '#5dab76', label: '< 10%' },
  { under: 25, color: '#edce62', label: '10–<25%' },
  { under: 40, color: '#ed974e', label: '25–<40%' },
  { under: Infinity, color: '#d75458', label: '≥ 40%' },
]
const noData = { color: '#cbd5e1', label: 'Kuzatuv yo‘q' }
const bandFor = (change) => Number.isFinite(change) ? bands.find(({ under }) => change < under) : noData

function projectAreas(features) {
  const shapes = features.map(({ properties, geometry }) => ({
    code: areaCodes[properties.shapeISO], name: properties.shapeName,
    polygons: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
  }))
  const radians = Math.PI / 180
  const east = (longitude) => longitude * Math.cos(41 * radians)
  let left = Infinity
  let right = -Infinity
  let top = -Infinity
  let bottom = Infinity
  for (const { polygons } of shapes) for (const polygon of polygons) for (const ring of polygon) {
    for (const [longitude, latitude] of ring) {
      left = Math.min(left, east(longitude))
      right = Math.max(right, east(longitude))
      top = Math.max(top, latitude)
      bottom = Math.min(bottom, latitude)
    }
  }
  const scale = Math.min((width - 48) / (right - left), (height - 44) / (top - bottom))
  const xOffset = (width - (right - left) * scale) / 2
  const yOffset = (height - (top - bottom) * scale) / 2
  return shapes.map(({ code, name, polygons }) => {
    const path = new Path2D()
    for (const polygon of polygons) for (const ring of polygon) {
      ring.forEach(([longitude, latitude], index) => {
        const x = xOffset + (east(longitude) - left) * scale
        const y = yOffset + (top - latitude) * scale
        if (index === 0) path.moveTo(x, y)
        else path.lineTo(x, y)
      })
      path.closePath()
    }
    return { code, name, path }
  })
}

export function AreaEscalationMap({ report, busy, error }) {
  const { t, language, theme } = usePreferences()
  const [shapes, setShapes] = useState([])
  const [mapError, setMapError] = useState(false)
  const [selection, setSelection] = useState('')
  const [showDemo, setShowDemo] = useState(() => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname))
  const canvas = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}uzbekistan-adm1.geojson`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Missing boundary data')
        return response.json()
      })
      .then(({ features }) => setShapes(projectAreas(features)))
      .catch(() => { if (!controller.signal.aborted) setMapError(true) })
    return () => controller.abort()
  }, [])

  const regions = useMemo(() => {
    const stats = new Map(report?.areas.map((area) => [area.code, area]) ?? [])
    return shapes.map((shape) => {
      const area = { ...shape, ...stats.get(shape.code) }
      const synthetic = showDemo && !Number.isFinite(area.maxChange) && Number.isFinite(demoChanges[area.code])
      return synthetic ? { ...area, synthetic, maxChange: demoChanges[area.code] } : area
    })
  }, [report, shapes, showDemo])
  const selected = regions.find(({ code }) => code === selection)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, width, height)
    for (const { path, maxChange } of regions) {
      context.fillStyle = bandFor(maxChange).color
      context.fill(path, 'evenodd')
      context.strokeStyle = theme === 'dark' ? '#34425b' : '#fff'
      context.lineWidth = 2
      context.stroke(path)
    }
    if (selected) {
      context.strokeStyle = theme === 'dark' ? '#fafafa' : '#192841'
      context.lineWidth = 3
      context.stroke(selected.path)
    }
  }, [regions, selected, theme])

  function pickRegion(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) * width / rect.width
    const y = (event.clientY - rect.top) * height / rect.height
    const context = event.currentTarget.getContext('2d')
    const region = regions.findLast(({ path }) => context?.isPointInPath(path, x, y, 'evenodd'))
    if (region) setSelection(region.code)
  }

  const formatChange = (change) => Number.isFinite(change) ? `+${tenth.format(change, language)}%` : t(noData.label)

  return <section className="surface mb-5" aria-label={t('O‘zbekiston bo‘yicha narx oshishi')}>
    <PanelTitle title={t('O‘zbekiston bo‘yicha narx oshishi')}
      help={t('So‘nggi {0} kunda ogohlantirishlarda qayd etilgan eng katta narx oshishi.', report?.days ?? 30)}>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="toggle toggle-primary toggle-sm" checked={showDemo}
          onChange={(event) => setShowDemo(event.target.checked)} />
        {t('Demo ranglari')}
      </label>
    </PanelTitle>
    {mapError ? <Empty>{t('Xaritani yuklab bo‘lmadi.')}</Empty>
      : !shapes.length || busy ? <Loading className="p-6">{t('Xarita yuklanmoqda…')}</Loading>
        : <>
          {!report && <Empty>{t(error || 'Hududlar bo‘yicha ma’lumot yuklanmadi.')}</Empty>}
          <div className="escalation-map mx-4 rounded-xl border border-[var(--line)]">
            <canvas ref={canvas} width={width} height={height} className="block h-auto w-full cursor-pointer"
              aria-hidden="true" onClick={pickRegion} />
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 px-4 pt-3 text-sm">
            {[...bands, noData].map(({ color, label }) => <li className="flex items-center gap-2" key={label}>
              <span className="size-3 rounded-sm" style={{ backgroundColor: color }} aria-hidden="true" />{t(label)}
            </li>)}
          </ul>
          {showDemo && regions.some(({ synthetic }) => synthetic) && <p className="px-4 pt-2 text-sm text-muted">
            {t('* Ogohlantirish yozuvi yo‘q hududlarda sintetik qiymat ko‘rsatilgan.')}
          </p>}
          <p className="px-4 pt-3 text-sm" aria-live="polite">{selected
            ? <><strong>{selected.name}</strong> · {formatChange(selected.maxChange)}
              {selected.synthetic ? ` · ${t('Sintetik ma’lumot')}`
                : selected.count ? ` · ${t('{0} ta ogohlantirish', selected.count)}` : ''}</>
            : t('Ma’lumotni ko‘rish uchun hududni tanlang.')}</p>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {regions.map(({ code, name, maxChange, synthetic }) => <button key={code} type="button" className="btn btn-outline btn-xs"
              aria-pressed={code === selection} onClick={() => setSelection(code)}>
              <span className="size-2.5 rounded-full" style={{ backgroundColor: bandFor(maxChange).color }} aria-hidden="true" />
              {name}<span className="text-muted">{Number.isFinite(maxChange) && `${formatChange(maxChange)}${synthetic ? '*' : ''}`}</span>
            </button>)}
          </div>
          <p className="px-4 pb-4 text-xs text-muted">
            <a className="text-link" href="https://www.geoboundaries.org/api/current/gbOpen/UZB/ADM1/" target="_blank" rel="noreferrer">geoBoundaries</a>
            {' · © '}
            <a className="text-link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors · ODbL</a>
          </p>
        </>}
  </section>
}
