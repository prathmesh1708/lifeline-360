import { useEffect, useRef, useState } from 'react'
import { Crosshair, MapPin, Search } from 'lucide-react'
import { loadGoogleMaps } from '@/modules/app-kit/native/maps'

const BENGALURU = { lat: 12.9716, lng: 77.5946 }
const ok = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && p.lat !== '' && p.lng !== ''
const round6 = (n) => Math.round(n * 1e6) / 1e6

/** Places address components → the panels' address fields. */
function addressFields(place) {
  const comp = (...types) => {
    for (const t of types) {
      const c = place.addressComponents?.find((x) => x.types.includes(t))
      if (c) return c.longText
    }
    return ''
  }
  return {
    formattedAddress: (place.formattedAddress || '').replace(/, India$/, ''),
    name: place.displayName || '',
    area: comp('sublocality_level_1', 'sublocality', 'neighborhood'),
    city: comp('locality', 'administrative_area_level_2'),
    state: comp('administrative_area_level_1'),
    pincode: comp('postal_code'),
  }
}

/**
 * Map position picker for the web panels (and admin): Google address search,
 * a map whose centre pin you drag into place, and "use this device".
 *
 * `value` {lat, lng} (or empty strings), `onChange({lat, lng})` on every move,
 * `onAddress(fields)` only when the user picks a search result.
 */
export default function LocationPicker({ value, onChange, onAddress, height = 260, className = '' }) {
  const el = useRef(null)
  const map = useRef(null)
  const gm = useRef(null)
  const token = useRef(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [locating, setLocating] = useState(false)
  const picked = useRef(false) // the query was just set from a pick: don't search it again

  // Create the map once.
  useEffect(() => {
    let cancelled = false
    loadGoogleMaps()
      .then(async (g) => {
        if (cancelled || !el.current) return
        await g.importLibrary('places')
        gm.current = g
        const start = ok(value) ? { lat: Number(value.lat), lng: Number(value.lng) } : BENGALURU
        map.current = new g.Map(el.current, {
          center: start,
          zoom: ok(value) ? 17 : 11,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
        })
        map.current.addListener('dragend', () => {
          const c = map.current.getCenter()
          onChangeRef.current({ lat: round6(c.lat()), lng: round6(c.lng()) })
        })
      })
      .catch((e) => setError(e.message))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Follow outside changes (device location, typed coordinates).
  useEffect(() => {
    if (!map.current || !ok(value)) return
    const c = map.current.getCenter()
    const next = { lat: Number(value.lat), lng: Number(value.lng) }
    if (Math.abs(c.lat() - next.lat) > 1e-6 || Math.abs(c.lng() - next.lng) > 1e-6) {
      map.current.panTo(next)
      if (map.current.getZoom() < 15) map.current.setZoom(17)
    }
  }, [value?.lat, value?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  // Address suggestions while typing.
  useEffect(() => {
    const q = query.trim()
    if (picked.current) {
      picked.current = false
      return
    }
    if (q.length < 3 || !gm.current) {
      setSuggestions([])
      return
    }
    const t = setTimeout(async () => {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = gm.current.places
        token.current ||= new AutocompleteSessionToken()
        const c = map.current?.getCenter()
        const { suggestions: list } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          sessionToken: token.current,
          includedRegionCodes: ['in'],
          ...(c ? { locationBias: { center: { lat: c.lat(), lng: c.lng() }, radius: 50000 } } : {}),
        })
        setSuggestions(list.map((s) => s.placePrediction).filter(Boolean).slice(0, 5))
      } catch {
        setSuggestions([])
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  const pick = async (prediction) => {
    setSuggestions([])
    picked.current = true
    setQuery(prediction.mainText?.text || prediction.text?.text || '')
    try {
      const place = prediction.toPlace()
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'addressComponents', 'displayName'] })
      token.current = null // the session ends with the details call
      const p = { lat: round6(place.location.lat()), lng: round6(place.location.lng()) }
      onChange(p)
      onAddress?.(addressFields(place))
    } catch {
      setError('Could not open that place — try another, or drag the map.')
    }
  }

  const locate = () => {
    if (!navigator.geolocation) return setError('This browser can’t share its location.')
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        onChange({ lat: round6(pos.coords.latitude), lng: round6(pos.coords.longitude) })
      },
      () => {
        setLocating(false)
        setError('Couldn’t get this device’s location. Allow location access, or search for the address.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  return (
    <div className={className}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the address on Google Maps"
          aria-label="Search address"
          className="h-11 w-full rounded-xl border border-ink-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        {suggestions.length ? (
          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-ink-100 bg-white shadow-lg">
            {suggestions.map((s) => (
              <li key={s.placeId}>
                <button type="button" onClick={() => pick(s)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-ink-50">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                  <span>
                    <span className="block text-sm font-semibold text-ink-900">{s.mainText?.text || s.text?.text}</span>
                    {s.secondaryText?.text ? <span className="block text-xs text-ink-500">{s.secondaryText.text}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="relative mt-3 overflow-hidden rounded-xl border border-ink-200 bg-ink-50" style={{ height }}>
        <div ref={el} className="absolute inset-0" />
        {/* Fixed centre pin: drag the map underneath it. */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full">
          <svg width="30" height="42" viewBox="0 0 30 42" aria-hidden>
            <path d="M15 42S0 25 0 15a15 15 0 1 1 30 0c0 10-15 27-15 27z" fill="#D13238" />
            <circle cx="15" cy="15" r="6" fill="#fff" />
          </svg>
        </div>
        {error && !map.current ? <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-ink-500">Map unavailable — {error}</p> : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={locate} disabled={locating} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-semibold hover:bg-ink-50 disabled:opacity-60">
          <Crosshair className="size-4" aria-hidden /> {locating ? 'Locating…' : 'Use this device’s location'}
        </button>
        <span className="text-xs text-ink-500">{ok(value) ? `Pin: ${Number(value.lat).toFixed(5)}, ${Number(value.lng).toFixed(5)} — drag the map to adjust` : 'Search or drag the map to place the pin'}</span>
      </div>
      {error && map.current ? <p className="mt-1 text-xs font-medium text-emergency-700">{error}</p> : null}
    </div>
  )
}
