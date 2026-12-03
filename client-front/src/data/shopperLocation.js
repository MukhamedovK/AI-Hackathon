const keyFor = (userId) => `marketwatch-shopper-location:${userId}`

export function readShopperLocation(userId) {
  try {
    const point = JSON.parse(localStorage.getItem(keyFor(userId)))
    if (Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90
      && Number.isFinite(point?.longitude) && Math.abs(point.longitude) <= 180) return point
  } catch {
    // The browser may disable storage.
  }
  return null
}

export function storeShopperLocation(userId, point) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(point))
  } catch {
    // Location still works for the current session without storage.
  }
}

export function findShopperLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Brauzer joylashuvni aniqlash imkonini bermaydi.'))
      return
    }
    navigator.geolocation.getCurrentPosition(({ coords }) => resolve({
      latitude: Number(coords.latitude.toFixed(5)), longitude: Number(coords.longitude.toFixed(5)),
    }), ({ code }) => reject(new Error(code === 1 ? 'Joylashuvga ruxsat berilmadi.' : 'Joylashuv aniqlanmadi.')),
    { timeout: 10000, maximumAge: 60000 })
  })
}
