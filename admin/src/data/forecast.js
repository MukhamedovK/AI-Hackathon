import { productObservations, unitPrice } from './market.js'

function medianOfThree(prices) {
  return [...prices].sort((a, b) => a - b)[1]
}

export function forecastsFor(db, productId, merchantId) {
  const observations = productObservations(db, productId)
  return db.merchants.filter(({ id, active }) => active && (!merchantId || id === merchantId))
    .flatMap((merchant) => {
      const history = observations.filter((row) => row.merchantId === merchant.id)
        .sort((a, b) => a.date.localeCompare(b.date))
      if (history.length < 5) return []
      const prices = history.map(unitPrice)
      const errors = []
      // Walk forward through past observations. Each estimate sees only preceding prices.
      for (let index = Math.max(3, prices.length - 6); index < prices.length; index++) {
        errors.push(Math.abs(prices[index] - medianOfThree(prices.slice(index - 3, index))))
      }
      return [{
        merchant, estimate: medianOfThree(prices.slice(-3)),
        mae: errors.reduce((total, value) => total + value, 0) / errors.length,
      }]
    })
}
