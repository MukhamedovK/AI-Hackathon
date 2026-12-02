import { useCallback, useEffect, useRef, useState } from 'react'
import { circleMarker, map, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'

const uzbekistan = [41.4, 64.6]
const rounded = (value) => Number(value.toFixed(6))

function coordinates({ lat, lng }) {
  return { latitude: rounded(lat), longitude: rounded(lng) }
}

export default function BranchMap({ position, onSelect }) {
  const element = useRef(null)
  const instance = useRef(null)
  const pin = useRef(null)
  const initialPosition = useRef(position)
  const locationRequest = useRef(0)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')

  const selectPoint = useCallback((point) => {
    locationRequest.current++
    setLocating(false)
    setLocationError('')
    onSelect(coordinates(point))
  }, [onSelect])

  function findLocation() {
    if (!navigator.geolocation) {
      setLocationError('Brauzer joylashuvni aniqlash imkonini bermaydi. Xaritadan joy tanlang.')
      return
    }
    const request = ++locationRequest.current
    setLocating(true)
    setLocationError('')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const picker = instance.current
      if (request !== locationRequest.current || !picker) return
      const point = { lat: coords.latitude, lng: coords.longitude }
      picker.setView([point.lat, point.lng], 16)
      selectPoint(point)
    }, (error) => {
      if (request !== locationRequest.current || !instance.current) return
      setLocating(false)
      setLocationError(error.code === 1
        ? 'Joylashuvga ruxsat berilmadi. Brauzer sozlamalarini tekshiring yoki xaritadan joy tanlang.'
        : 'Joylashuv aniqlanmadi. Qayta urining yoki xaritadan joy tanlang.')
    }, { enableHighAccuracy: true, timeout: 10000 })
  }

  useEffect(() => {
    const saved = initialPosition.current
    const picker = map(element.current, { scrollWheelZoom: false })
      .setView(saved ? [saved.latitude, saved.longitude] : uzbekistan, saved ? 14 : 6)
    instance.current = picker
    picker.zoomControl.setPosition('topright')
    picker.attributionControl.setPrefix(false)
    tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(picker)
    picker.on('click', ({ latlng }) => selectPoint(latlng.wrap()))
    return () => {
      picker.remove()
      instance.current = null
      pin.current = null
    }
  }, [selectPoint])

  useEffect(() => {
    if (!position || !instance.current) return
    const point = [position.latitude, position.longitude]
    if (pin.current) pin.current.setLatLng(point)
    else pin.current = circleMarker(point, {
      radius: 9, color: '#fff', weight: 3, fillColor: '#146045', fillOpacity: 1, interactive: false,
    }).addTo(instance.current)
  }, [position])

  return <fieldset className="branch-map-field">
    <legend>Filial joylashuvi</legend>
    <p className="text-sm">Xaritada filial joyini bosing yoki xarita markazini belgilang.</p>
    <div ref={element} className="branch-map" role="region" aria-label="Filial joylashuvi xaritasi" />
    <div className="merchant-actions items-center">
      <button className="btn btn-outline btn-sm" type="button" onClick={findLocation} disabled={locating}>
        {locating ? 'Joylashuv aniqlanmoqda…' : 'Joylashuvimni topish'}
      </button>
      <button className="btn btn-outline btn-sm" type="button" onClick={() => {
        if (instance.current) selectPoint(instance.current.getCenter().wrap())
      }}>Xarita markazini belgilash</button>
      <span role="status">{position
        ? `${position.latitude.toFixed(6)}, ${position.longitude.toFixed(6)}`
        : 'Joylashuv belgilanmagan'}</span>
    </div>
    {locationError && <p className="form-error" role="alert">{locationError}</p>}
  </fieldset>
}
