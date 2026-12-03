import { useEffect, useRef } from 'react'
import { divIcon, layerGroup, map, marker, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { money, unit } from '../data/catalog.js'
import { findDemoRetailerPhone, findRetailerBrand } from '../data/retailerBrands.js'

const bands = [
  { key: 'cheap', label: 'Arzon' },
  { key: 'middle', label: 'O‘rtacha' },
  { key: 'expensive', label: 'Qimmat' },
]

export default function ProductPriceMap({ offers, measure, showDemoContact }) {
  const element = useRef(null)

  useEffect(() => {
    const picker = map(element.current, { scrollWheelZoom: false }).setView([41.4, 64.6], 6)
    picker.attributionControl.setPrefix(false)
    tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(picker)
    const pins = layerGroup().addTo(picker)
    const low = Math.min(...offers.map(({ unitPrice }) => unitPrice))
    const high = Math.max(...offers.map(({ unitPrice }) => unitPrice))
    const bandFor = ({ unitPrice }) => bands[high === low ? 0 : Math.min(2, Math.floor((unitPrice - low) / (high - low) * 3))]
    const locations = new Map()
    for (const offer of offers) {
      const { latitude, longitude } = offer.coordinates
      const key = latitude + ':' + longitude
      if (!locations.has(key)) locations.set(key, { point: [latitude, longitude], offers: [] })
      locations.get(key).offers.push(offer)
    }

    for (const { point, offers: local } of locations.values()) {
      const popup = document.createElement('div')
      for (const offer of local) {
        const line = document.createElement('div')
        line.className = 'price-map-popup-row'
        const title = document.createElement('strong')
        const website = findRetailerBrand(offer.merchant)?.website
        if (website) {
          const link = document.createElement('a')
          link.href = website
          link.target = '_blank'
          link.rel = 'noopener noreferrer'
          link.setAttribute('aria-label', offer.merchant + ' rasmiy sayti yangi tabda ochiladi')
          link.textContent = offer.merchant
          title.append(link, ' · ' + offer.branch)
        } else title.textContent = offer.merchant + ' · ' + offer.branch
        const price = document.createElement('p')
        price.textContent = bandFor(offer).label + ' · ' + money(offer.unitPrice) + ' / ' + unit(measure)
        line.append(title, price)
        if (offer.address) {
          const address = document.createElement('small')
          address.textContent = offer.address
          line.append(address)
        }
        const phone = showDemoContact && !website && findDemoRetailerPhone(offer.merchant)
        if (phone) {
          const contact = document.createElement('p')
          contact.textContent = 'Demo telefon ' + phone
          line.append(contact)
        }
        popup.append(line)
      }
      const cheapest = local.reduce((best, offer) => offer.unitPrice < best.unitPrice ? offer : best)
      const badge = document.createElement('span')
      badge.className = 'price-map-dot price-map-' + bandFor(cheapest).key
      marker(point, {
        icon: divIcon({ className: 'price-map-pin', html: badge, iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: cheapest.branch + ' · ' + money(cheapest.unitPrice),
      }).bindPopup(popup).addTo(pins)
    }
    picker.fitBounds([...locations.values()].map(({ point }) => point), { maxZoom: 15, padding: [28, 28] })
    return () => picker.remove()
  }, [offers, measure, showDemoContact])

  return <div className="price-map-wrap">
    <div ref={element} className="product-price-map" role="region" aria-label="Mahsulot narxlari xaritasi" />
    <div className="price-map-legend">{bands.map(({ key, label }) =>
      <span key={key}><i className={'price-map-dot price-map-' + key} aria-hidden="true" />{label}</span>)}</div>
  </div>
}
