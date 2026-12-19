import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from '@/modules/app-kit/rn';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from '@/modules/app-kit/native/maps';
import { Bike, House, Store } from 'lucide-react';
import { decodePolyline, type LatLng } from './LiveMap';
import type { RiderTrack } from '../api/medicine';
import { colors } from '../theme';

/**
 * A medicine delivery on the map: the rider moving live, your door, and the
 * route between them. The part already driven is dropped from the line. With
 * no road route from Google, a dashed direct line is drawn instead.
 */

const ok = (p?: LatLng | null): p is LatLng => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
const ll = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });
const GLIDE_MS = 1200;
const STEP_MS = 60;

/** Flat-earth metres between two points; fine at city scale. */
const metres = (a: LatLng, b: LatLng) => Math.hypot((b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 110540);

/** Slides from the last GPS fix to the new one instead of jumping. */
function useGlide(to: LatLng | null): LatLng | null {
  const [at, setAt] = useState<LatLng | null>(to);
  const now = useRef<LatLng | null>(to);
  useEffect(() => {
    const put = (p: LatLng | null) => {
      now.current = p;
      setAt(p);
    };
    const from = now.current;
    // First fix, or too far to be a move (the app was away): go straight there.
    if (!to || !from || metres(from, to) > 2000) {
      put(to);
      return undefined;
    }
    if (from.lat === to.lat && from.lng === to.lng) return undefined;
    const began = Date.now();
    const t = setInterval(() => {
      const k = Math.min(1, (Date.now() - began) / GLIDE_MS);
      put({ lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k });
      if (k === 1) clearInterval(t);
    }, STEP_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to?.lat, to?.lng]);
  return at;
}

/** The route still ahead: from the rider, joining the path at its closest spot. */
function ahead(path: LatLng[], rider: LatLng, via: LatLng | null): LatLng[] {
  // Before pickup only the stretch up to the pharmacy can be behind them: the way
  // on to the customer may use the same streets.
  let last = path.length - 1;
  if (via) path.forEach((p, i) => { if (metres(p, via) < metres(path[last], via)) last = i; });
  const kx = 111320 * Math.cos((rider.lat * Math.PI) / 180);
  const ky = 110540;
  let best = { d: Infinity, i: 0, p: path[0] };
  for (let i = 0; i < Math.max(1, last); i++) {
    const ax = (path[i].lng - rider.lng) * kx;
    const ay = (path[i].lat - rider.lat) * ky;
    const dx = (path[i + 1].lng - path[i].lng) * kx;
    const dy = (path[i + 1].lat - path[i].lat) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best.d) best = { d, i, p: { lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t, lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t } };
  }
  return [rider, best.p, ...path.slice(best.i + 1)];
}

export function DeliveryMap({ track, home, height }: { track: RiderTrack | null; home: LatLng | null; height: number }) {
  const map = useRef<MapView>(null);
  const rider = useGlide(track && ok(track.rider) ? track.rider : null);
  const via = track && ok(track.via) ? track.via : null;
  const path = useMemo(() => decodePolyline(track?.polyline), [track?.polyline]);
  const road = path.length > 1;
  const line = !rider ? [] : road ? ahead(path, rider, via) : [rider, via, home].filter(ok);

  const fit = (animated = true) => {
    const pts = [track?.rider, via, home, ...path.filter((_, i) => i % 8 === 0)].filter(ok);
    if (pts.length > 1) map.current?.fitToCoordinates(pts.map(ll), { edgePadding: { top: 50, right: 45, bottom: 40, left: 45 }, animated });
    else if (pts.length === 1) map.current?.animateToRegion({ ...ll(pts[0]), latitudeDelta: 0.015, longitudeDelta: 0.015 }, 400);
  };
  // Frame the whole trip when it starts or re-routes, not on every move: you may have zoomed in.
  useEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(track), track?.polyline, via?.lat, via?.lng, home?.lat, home?.lng]);

  const start = home ?? track?.rider;
  if (!ok(start)) return null;
  return (
    <View style={{ height, overflow: 'hidden', borderRadius: 12, backgroundColor: '#E8ECEA' }}>
      <MapView
        ref={map}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        style={{ flex: 1 }}
        initialRegion={{ ...ll(start), latitudeDelta: 0.02, longitudeDelta: 0.02 }}
        onMapReady={() => fit(false)}
        toolbarEnabled={false}
        showsCompass={false}
        showsMyLocationButton={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        {line.length > 1 && road ? <Polyline coordinates={line.map(ll)} strokeColor="rgba(28,35,64,0.25)" strokeWidth={9} /> : null}
        {line.length > 1 ? <Polyline key={road ? 'road' : 'direct'} coordinates={line.map(ll)} strokeColor={colors.teal} strokeWidth={road ? 5 : 4} lineDashPattern={road ? undefined : [10, 8]} /> : null}
        {via ? <Pin at={via} title="Pharmacy" color={colors.ink}><Store size={14} color="#FFFFFF" /></Pin> : null}
        {ok(home) ? <Pin at={home} title="You" color={colors.ink}><House size={14} color="#FFFFFF" /></Pin> : null}
        {rider ? <Pin at={rider} title="Delivery partner" color={colors.teal} size={38}><Bike size={20} color="#FFFFFF" /></Pin> : null}
      </MapView>
    </View>
  );
}

function Pin({ at, title, color, size = 28, children }: { at: LatLng; title: string; color: string; size?: number; children: React.ReactNode }) {
  // Android takes a picture of the marker; give the icon a moment to draw before that stops.
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setDrawing(false), 1000);
    return () => clearTimeout(t);
  }, []);
  return (
    <Marker coordinate={ll(at)} anchor={{ x: 0.5, y: 0.5 }} title={title} tracksViewChanges={drawing}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', boxShadow: '0px 1px 4px rgba(0,0,0,0.35)' }}>{children}</View>
    </Marker>
  );
}
