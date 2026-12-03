import { getAdapter } from 'axios'

let activeRequests = 0
const listeners = new Set()

export const hasActiveRequests = () => activeRequests > 0

export function subscribeToRequests(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function trackRequests(client) {
  const send = getAdapter(client.defaults.adapter)
  client.defaults.adapter = async (config) => {
    activeRequests += 1
    if (activeRequests === 1) listeners.forEach((listener) => listener())
    try {
      return await send(config)
    } finally {
      activeRequests -= 1
      if (!activeRequests) listeners.forEach((listener) => listener())
    }
  }
}
