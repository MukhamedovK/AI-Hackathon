import { useState } from 'react'
import { findRetailerBrand, normalizeRetailerName } from '../data/retailerBrands.js'

export function RetailerLogo({ name = '', compact = false }) {
  const normalized = normalizeRetailerName(name)
  const brand = findRetailerBrand(name)
  const [failedSource, setFailedSource] = useState(null)
  const source = brand?.logo
  const showLogo = source && source !== failedSource
  const words = normalized.match(/[\p{L}\p{N}]+(?:[‘’ʻ'\u02bc][\p{L}\p{N}]+)*/gu) ?? []
  const initials = words.slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()
  let hue = 0
  for (const character of normalized) hue = (hue * 31 + character.codePointAt(0)) % 360

  return <span aria-hidden="true" className={`retailer-logo${compact ? ' retailer-logo-compact' : ''}${showLogo ? ` retailer-logo-${brand.id}` : ' retailer-logo-fallback'}`}
    style={showLogo ? undefined : { '--retailer-hue': hue }}>
    {showLogo ? <img src={source} alt="" loading="lazy" decoding="async" onError={() => setFailedSource(source)} />
      : initials || '·'}
  </span>
}
