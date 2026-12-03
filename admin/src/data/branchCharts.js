const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', dateStyle: 'short' })
const tashkentDay = (value) => localDate.format(new Date(value))

export function branchObservationSeries(branches, observations) {
  const charts = new Map(branches.map(({ id, name, company }) => [id, { id, name, company, points: [] }]))
  // The backend returns observations newest first, including across page boundaries.
  for (const row of observations) {
    const chart = charts.get(row.branchId)
    const time = Date.parse(row.observedAt)
    if (!chart || !Number.isFinite(time) || time > Date.now() || !Number.isFinite(row.price) || !(row.quantity > 0)) continue
    chart.points.push({ date: tashkentDay(time), observedAt: row.observedAt, price: row.price / row.quantity })
  }
  return [...charts.values()].map((chart) => ({
    ...chart, points: chart.points.reverse(),
  }))
}

export function filterBranchSeries(rows, branchId, days) {
  const start = new Date(tashkentDay(Date.now()) + 'T00:00:00+05:00')
  if (days !== 'all') start.setUTCDate(start.getUTCDate() - Number(days) + 1)
  const firstDay = days === 'all' ? '' : tashkentDay(start)
  return rows.filter(({ id }) => !branchId || id === branchId).map((row) => {
    const points = row.points.filter(({ date }) => date >= firstDay)
    if (Number(days) === 1) return { ...row, points }
    const daily = new Map(points.map(({ date, price }) => [date, { date, price }]))
    return { ...row, points: [...daily.values()] }
  })
}
