import { useSyncExternalStore } from 'react'
import { hasActiveRequests, subscribeToRequests } from '../data/requestActivity.js'

export function RequestProgress() {
  const active = useSyncExternalStore(subscribeToRequests, hasActiveRequests)
  return active ? <div className="request-progress" aria-hidden="true"><span /></div> : null
}

export function LoadingSpinner() {
  return <span className="fetch-spinner" aria-hidden="true" />
}

export function Loading({ children, className = '' }) {
  return <div className={`fetch-loading ${className}`} role="status">
    <LoadingSpinner /><span>{children}</span>
  </div>
}
