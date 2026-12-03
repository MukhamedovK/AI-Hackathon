import { useEffect, useState } from 'react'

export const cartItemKey = (product, branch) => JSON.stringify([product.id, branch.id])

function readCart(storageKey) {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey))
    return Array.isArray(entries) ? entries.filter(({ id, productId, name, unit, unitPrice, branch, merchant } = {}) =>
      typeof id === 'string' && typeof productId === 'string' && typeof name === 'string'
      && typeof unit === 'string' && Number.isFinite(unitPrice) && unitPrice >= 0
      && typeof branch?.id === 'string' && typeof merchant?.name === 'string') : []
  } catch {
    return []
  }
}

export function useShopperCart(userId) {
  const storageKey = `marketwatch-shopper-cart:${userId}`
  const [cart, setCart] = useState(() => readCart(storageKey))

  useEffect(() => {
    try {
      if (cart.length) localStorage.setItem(storageKey, JSON.stringify(cart))
      else localStorage.removeItem(storageKey)
    } catch {
      // The cart remains usable in this session when browser storage is blocked.
    }
  }, [cart, storageKey])

  function addToCart(product, offer) {
    const { branch, merchant, productId, unitPrice } = offer
    if (!branch?.id) return
    const id = cartItemKey(product, branch)
    setCart((entries) => entries.some((entry) => entry.id === id) ? entries : [...entries, {
      id, productId, unitPrice, branch,
      merchant: { name: merchant.name, region: merchant.region },
      name: product.name, category: product.category, unit: product.unit,
    }])
  }

  function removeFromCart(id) {
    setCart((entries) => entries.filter((entry) => entry.id !== id))
  }

  return { cart, addToCart, removeFromCart }
}
