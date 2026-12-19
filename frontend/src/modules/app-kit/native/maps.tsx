/**
 * react-native-maps on the web, over the Google Maps JavaScript API.
 *
 * Covers what the apps use: MapView (initialRegion, customMapStyle,
 * onRegionChangeComplete, fitToCoordinates / animateToRegion / animateCamera),
 * Marker (custom React children, anchor, rotation), Polyline and Circle.
 * Key: VITE_GOOGLE_MAPS_API_KEY.
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { env } from '@/config/env'
import { flatten, toCss } from '../rn/style'

export const PROVIDER_GOOGLE = 'google'
export const PROVIDER_DEFAULT = undefined

export type LatLng = { latitude: number; longitude: number }
export type Region = LatLng & { latitudeDelta: number; longitudeDelta: number }
type EdgePadding = { top: number; right: number; bottom: number; left: number }

/* ---------------------------------------------------------------- loader */

let loading: Promise<any> | null = null

/** Loads the Maps JavaScript API once; resolves `google.maps`. */
export function loadGoogleMaps(): Promise<any> {
  const w = window as any
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps)
  if (loading) return loading
  if (!env.googleMapsApiKey) return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not set'))
  loading = new Promise((resolve, reject) => {
    w.__llMapsReady = async () => {
      try {
        await w.google.maps.importLibrary('maps')
        resolve(w.google.maps)
      } catch (e) {
        reject(e)
      }
    }
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(env.googleMapsApiKey)}&v=weekly&loading=async&region=IN&callback=__llMapsReady`
    s.async = true
    s.onerror = () => {
      loading = null
      reject(new Error('Google Maps failed to load'))
    }
    document.head.appendChild(s)
  })
  return loading
}

const toLL = (c: LatLng) => ({ lat: c.latitude, lng: c.longitude })
const zoomFor = (delta: number) => Math.max(2, Math.min(20, Math.log2(360 / Math.max(delta, 1e-6))))

/** "rgba(r,g,b,a)" → Google's separate colour + opacity. */
function color(c: string | undefined, fallback: string) {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/i.exec(c || '')
  if (m) return { color: `rgb(${m[1]},${m[2]},${m[3]})`, opacity: Number(m[4]) }
  return { color: c || fallback, opacity: 1 }
}

/* ---------------------------------------------------------------- MapView */

type Ctx = { gm: any; map: any }
const MapCtx = createContext<Ctx | null>(null)

type MapViewProps = {
  style?: any
  initialRegion?: Region
  customMapStyle?: any[]
  onRegionChangeComplete?: (r: Region) => void
  children?: React.ReactNode
  [key: string]: any
}

export default class MapView extends React.Component<MapViewProps, { ctx: Ctx | null; error: string | null }> {
  state = { ctx: null as Ctx | null, error: null as string | null }
  private el = React.createRef<HTMLDivElement>()
  private pending: ((c: Ctx) => void)[] = []
  private unmounted = false
  private created = false

  componentDidMount() {
    // StrictMode (dev) unmounts and remounts the same instance: reset the flag.
    this.unmounted = false
    loadGoogleMaps()
      .then((gm) => {
        if (this.unmounted || !this.el.current || this.created) return
        this.created = true
        const r = this.props.initialRegion
        const map = new gm.Map(this.el.current, {
          center: r ? toLL(r) : { lat: 12.9716, lng: 77.5946 },
          zoom: r ? zoomFor(r.longitudeDelta) : 12,
          disableDefaultUI: true,
          zoomControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
          keyboardShortcuts: false,
          styles: this.props.customMapStyle,
        })
        map.addListener('idle', () => {
          const cb = this.props.onRegionChangeComplete
          const c = map.getCenter()
          const b = map.getBounds()
          if (!cb || !c || !b) return
          const ne = b.getNorthEast()
          const sw = b.getSouthWest()
          cb({ latitude: c.lat(), longitude: c.lng(), latitudeDelta: Math.abs(ne.lat() - sw.lat()), longitudeDelta: Math.abs(ne.lng() - sw.lng()) })
        })
        const ctx = { gm, map }
        this.setState({ ctx })
        this.pending.splice(0).forEach((fn) => fn(ctx))
      })
      .catch((e) => !this.unmounted && this.setState({ error: e.message }))
  }

  componentDidUpdate(prev: MapViewProps) {
    if (prev.customMapStyle !== this.props.customMapStyle) this.state.ctx?.map.setOptions({ styles: this.props.customMapStyle })
  }

  componentWillUnmount() {
    this.unmounted = true
  }

  /** Runs now, or once the map has loaded. */
  private withMap(fn: (c: Ctx) => void) {
    if (this.state.ctx) fn(this.state.ctx)
    else this.pending.push(fn)
  }

  fitToCoordinates(coords: LatLng[], opts: { edgePadding?: EdgePadding; animated?: boolean } = {}) {
    if (!coords?.length) return
    this.withMap(({ gm, map }) => {
      const b = new gm.LatLngBounds()
      coords.forEach((c) => b.extend(toLL(c)))
      map.fitBounds(b, opts.edgePadding ?? 40)
    })
  }

  animateToRegion(region: Region, _duration?: number) {
    this.withMap(({ map }) => {
      map.panTo(toLL(region))
      map.setZoom(Math.round(zoomFor(region.longitudeDelta)))
    })
  }

  animateCamera(camera: { center?: LatLng; zoom?: number }, _opts?: { duration?: number }) {
    this.withMap(({ map }) => {
      if (camera.center) map.panTo(toLL(camera.center))
      if (camera.zoom != null) map.setZoom(camera.zoom)
    })
  }

  render() {
    const css = { position: 'relative', overflow: 'hidden', ...toCss(flatten(this.props.style)) } as React.CSSProperties
    return (
      <div className="rn-view" style={css}>
        <div ref={this.el} style={{ position: 'absolute', inset: 0 }} />
        {this.state.error ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, textAlign: 'center', color: '#646A88', fontSize: 12 }}>
            Map unavailable — {this.state.error}
          </div>
        ) : null}
        {this.state.ctx ? <MapCtx.Provider value={this.state.ctx}>{this.props.children}</MapCtx.Provider> : null}
      </div>
    )
  }
}

/* ---------------------------------------------------------------- Marker */

/** One OverlayView class per page, created after the API loads. */
let OverlayClass: any = null
function overlayClass(gm: any) {
  if (OverlayClass) return OverlayClass
  OverlayClass = class extends gm.OverlayView {
    div: HTMLDivElement
    pos: any
    anchor = { x: 0.5, y: 1 }
    rotation = 0
    constructor(div: HTMLDivElement, pos: any) {
      super()
      this.div = div
      this.pos = pos
    }
    onAdd() {
      this.getPanes().overlayMouseTarget.appendChild(this.div)
    }
    draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(this.pos)
      if (!p) return
      this.div.style.left = `${p.x}px`
      this.div.style.top = `${p.y}px`
      this.div.style.transform = `translate(${-this.anchor.x * 100}%, ${-this.anchor.y * 100}%) rotate(${this.rotation}deg)`
      this.div.style.transformOrigin = `${this.anchor.x * 100}% ${this.anchor.y * 100}%`
    }
    onRemove() {
      this.div.remove()
    }
    update(pos: any, anchor: { x: number; y: number }, rotation: number) {
      this.pos = pos
      this.anchor = anchor
      this.rotation = rotation
      this.draw()
    }
  }
  return OverlayClass
}

type MarkerProps = {
  coordinate: LatLng
  anchor?: { x: number; y: number }
  rotation?: number
  title?: string
  onPress?: () => void
  children?: React.ReactNode
  [key: string]: any
}

export function Marker({ coordinate, anchor = { x: 0.5, y: 1 }, rotation = 0, title, onPress, children }: MarkerProps) {
  const ctx = useContext(MapCtx)
  const [div] = useState(() => {
    const d = document.createElement('div')
    d.style.position = 'absolute'
    d.style.willChange = 'transform'
    return d
  })
  const overlay = useRef<any>(null)

  useEffect(() => {
    if (!ctx) return
    const Cls = overlayClass(ctx.gm)
    const o = new Cls(div, new ctx.gm.LatLng(toLL(coordinate)))
    o.setMap(ctx.map)
    overlay.current = o
    return () => {
      o.setMap(null)
      overlay.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, div])

  useEffect(() => {
    if (!ctx || !overlay.current) return
    overlay.current.update(new ctx.gm.LatLng(toLL(coordinate)), anchor, rotation)
  }, [ctx, coordinate.latitude, coordinate.longitude, anchor.x, anchor.y, rotation]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    div.title = title || ''
    div.style.cursor = onPress ? 'pointer' : 'default'
    div.onclick = onPress ? () => onPress() : null
  }, [div, title, onPress])

  return createPortal(children ?? <DefaultPin />, div)
}

function DefaultPin() {
  return (
    <svg width="26" height="36" viewBox="0 0 26 36" style={{ display: 'block' }}>
      <path d="M13 36C13 36 0 21 0 13a13 13 0 1 1 26 0c0 8-13 23-13 23z" fill="#D13238" />
      <circle cx="13" cy="13" r="5" fill="#fff" />
    </svg>
  )
}

/* ---------------------------------------------------------------- shapes */

export function Polyline({ coordinates, strokeColor, strokeWidth = 4, lineDashPattern }: { coordinates: LatLng[]; strokeColor?: string; strokeWidth?: number; lineDashPattern?: number[]; [key: string]: any }) {
  const ctx = useContext(MapCtx)
  const line = useRef<any>(null)
  useEffect(() => {
    if (!ctx) return
    line.current = new ctx.gm.Polyline({ map: ctx.map, clickable: false })
    return () => line.current?.setMap(null)
  }, [ctx])
  useEffect(() => {
    const c = color(strokeColor, '#128078')
    const [dash, gap] = lineDashPattern ?? []
    line.current?.setOptions({
      path: coordinates.map(toLL),
      strokeColor: c.color,
      strokeOpacity: dash ? 0 : c.opacity,
      strokeWeight: strokeWidth,
      // Google has no dashed stroke: hide the line and repeat a short segment along it.
      icons: dash
        ? [{ icon: { path: `M 0,0 0,${dash}`, strokeColor: c.color, strokeOpacity: c.opacity, strokeWeight: strokeWidth, scale: 1 }, offset: '0', repeat: `${dash + (gap ?? dash)}px` }]
        : [],
    })
  }, [ctx, coordinates, strokeColor, strokeWidth, lineDashPattern?.[0], lineDashPattern?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export function Circle({
  center,
  radius,
  fillColor,
  strokeColor,
  strokeWidth = 1,
}: {
  center: LatLng
  radius: number
  fillColor?: string
  strokeColor?: string
  strokeWidth?: number
  [key: string]: any
}) {
  const ctx = useContext(MapCtx)
  const circle = useRef<any>(null)
  useEffect(() => {
    if (!ctx) return
    circle.current = new ctx.gm.Circle({ map: ctx.map, clickable: false })
    return () => circle.current?.setMap(null)
  }, [ctx])
  useEffect(() => {
    const f = color(fillColor, 'rgba(18,128,120,0.15)')
    const s = color(strokeColor, '#128078')
    circle.current?.setOptions({ center: toLL(center), radius, fillColor: f.color, fillOpacity: f.opacity, strokeColor: s.color, strokeOpacity: s.opacity, strokeWeight: strokeWidth })
  }, [ctx, center.latitude, center.longitude, radius, fillColor, strokeColor, strokeWidth]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
