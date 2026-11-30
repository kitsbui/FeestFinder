'use client';
/**
 * The map where an organiser sets a venue's pin (Studio): a draggable pin, and a click moves it.
 * A point counts only inside a launched city's box, and the city follows the pin (`onPick`).
 * It loads only once it is near the screen, like the other maps (MapLibre and its style).
 */
import { useEffect, useRef, useState } from 'react';
import { FF } from '@/runtime/ff';
import { type Lang, pick } from '../copy';
import { STUDIO } from './copy';
import { type City, cityAtPoint } from './wizard-model';

const STYLE = '/map/style.json';
const DOT = 'block size-5 cursor-grab rounded-full border-2 border-surface-0 bg-info shadow-md active:cursor-grabbing';

type LngLat = { lng: number; lat: number };
/** The parts of MapLibre this box uses; the library itself comes through FF.loadMap(). */
interface MapLike {
  on(ev: 'click', fn: (e: { lngLat: LngLat }) => void): unknown;
  remove(): void;
}
interface MarkerLike {
  setLngLat(ll: [number, number]): MarkerLike;
  addTo(map: MapLike): MarkerLike;
  getLngLat(): LngLat;
  getElement(): HTMLElement;
  on(ev: 'dragend', fn: () => void): MarkerLike;
}
interface MapLib {
  Map: new (opts: Record<string, unknown>) => MapLike;
  Marker: new (opts: { element: HTMLElement; draggable: boolean }) => MarkerLike;
}

/** The same entry kd-map.ts keeps, so the style is read once per page. */
function kdStyle(): Promise<object | string> {
  return FF.once('kd:map-style', () => fetch(STYLE).then((r) => (r.ok ? r.json() : STYLE), () => STYLE));
}

/** Where the pin shows: the stored pin, else the chosen city's centre (not stored until the organiser moves it). */
function spot(pin: { lat: number; lng: number } | null, city: City | undefined): [number, number] | null {
  if (pin) return [pin.lng, pin.lat];
  return city?.center ?? null;
}

function useNear(ref: React.RefObject<HTMLDivElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return near;
}

export function PinMap({ lang, cities, city, pin, onPick }: {
  lang: Lang;
  /** The launched cities (/meta/discovery): a point counts only inside one of their boxes. */
  cities: City[];
  /** The city the event is in: a pin with no stored point starts at its centre. */
  city: City | undefined;
  pin: { lat: number; lng: number } | null;
  onPick: (p: { lat: number; lng: number; city: string }) => void;
}) {
  const T = pick(STUDIO, lang);
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const [refused, setRefused] = useState(false);
  const map = useRef<MapLike | null>(null);
  const marker = useRef<MarkerLike | null>(null);
  // The latest props, for the map's listeners (which are made once).
  const now = useRef({ cities, city, pin, onPick });
  useEffect(() => { now.current = { cities, city, pin, onPick }; });

  useEffect(() => {
    if (!near || !ref.current) return;
    let dead = false;
    let made: MapLike | null = null;
    Promise.all([FF.loadMap().then((F: { load(asset: (url: string) => string): Promise<MapLib> }) => F.load(FF.asset)), kdStyle()]).then(([m, style]: [MapLib, object | string]) => {
      if (dead || !ref.current) return;
      const { pin: p, city: c } = now.current;
      const view = p
        ? { center: [p.lng, p.lat] as [number, number], zoom: 15 }
        : c?.bbox ? { bounds: c.bbox, fitBoundsOptions: { padding: 24, maxZoom: 14 } } : { center: [0, 0] as [number, number], zoom: 1 };
      const mp = new m.Map({
        container: ref.current,
        style,
        ...view,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        renderWorldCopies: false,
        maxZoom: 17,
        minZoom: 0,
      });
      made = mp;
      const node = document.createElement('span');
      node.className = DOT;
      const mk = new m.Marker({ element: node, draggable: true }).setLngLat([0, 0]).addTo(mp);
      map.current = mp;
      marker.current = mk;
      const start = spot(now.current.pin, now.current.city);
      if (start) mk.setLngLat(start); else node.style.display = 'none';

      // A point lands only inside a launched city; the marker goes back to the last stored spot otherwise.
      const settle = (lng: number, lat: number) => {
        const next = cityAtPoint(now.current.cities, lat, lng);
        if (!next) {
          const back = spot(now.current.pin, now.current.city);
          if (back) mk.setLngLat(back);
          setRefused(true);
          return;
        }
        setRefused(false);
        now.current.onPick({ lat, lng, city: next.slug });
      };
      mk.on('dragend', () => { const ll = mk.getLngLat(); settle(ll.lng, ll.lat); });
      mp.on('click', (e) => settle(e.lngLat.lng, e.lngLat.lat));
    }).catch(() => { /* the box stays empty; the address field still works */ });
    return () => {
      dead = true;
      made?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [near]);

  // Follows the stored pin or the city's centre, whichever the form now has.
  const at = spot(pin, city);
  const where = at ? at.join(',') : '';
  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    const s = spot(now.current.pin, now.current.city);
    mk.getElement().style.display = s ? '' : 'none';
    if (s) mk.setLngLat(s);
  }, [where]);

  return (
    <div className="flex flex-col gap-2">
      <div ref={ref} className="h-56 w-full overflow-hidden rounded-md border border-line-2 bg-surface-1" />
      {refused ? <span className="kd-s text-bad">{T.fPinOutside}</span> : null}
    </div>
  );
}
