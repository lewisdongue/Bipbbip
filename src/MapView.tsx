import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { supabase } from './supabase';
import { t, isFr } from './i18n';
import CMR from './cameroon.json';

// Cameroon only: bounds, the country outline, and a dark veil over every other country
const CM_BOUNDS: [[number, number], [number, number]] = [[7.6, 1.0], [17.1, 13.6]];
const inCM = (lat: number, lng: number) => lng > 8.4 && lng < 16.3 && lat > 1.6 && lat < 13.2;

type Cell = { lat: number; lng: number; n: number };
const YAOUNDE: [number, number] = [3.848, 11.502];

/* The map of Yaoundé and all of Cameroon (OpenStreetMap: every quartier, street and place),
   with where people are right now — counted by area, never one by one. */
export default function MapView(props: { me: { lat: number; lng: number } | null; goRadar: () => void }) {
  const [gen, setGen] = useState(0);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') setGen((g) => g + 1); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pageshow', onVis); };
  }, []);
  return <MapInner key={gen} {...props} rebuild={() => setGen((g) => g + 1)} />;
}

function MapInner({ me, goRadar, rebuild }: { me: { lat: number; lng: number } | null; goRadar: () => void; rebuild: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marks = useRef<maplibregl.Marker[]>([]);
  const meMark = useRef<maplibregl.Marker | null>(null);
  const [sel, setSel] = useState<{ n: number; place: string } | null>(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = new maplibregl.Map({
      container: box.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: me && inCM(me.lat, me.lng) ? [me.lng, me.lat] : [YAOUNDE[1], YAOUNDE[0]],
      preserveDrawingBuffer: false, fadeDuration: 0,
      zoom: 13.5, minZoom: 5.2, maxZoom: 18,
      maxBounds: CM_BOUNDS,
      attributionControl: { compact: true },
      dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    // iPhone: the GPU drawing can be dropped (background, memory): rebuild instead of staying black
    const canvas = m.getCanvas();
    const lost = (e: Event) => { e.preventDefault(); window.setTimeout(rebuild, 200); };
    canvas.addEventListener('webglcontextlost', lost);
    let loaded = false;
    const guard = window.setTimeout(() => { if (!loaded) rebuild(); }, 9000);
    m.on('load', () => { loaded = true; window.clearTimeout(guard); m.resize(); });
    m.on('load', () => {
      const ring = CMR as [number, number][];
      m.addSource('cm-mask', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ring] } } });
      m.addLayer({ id: 'cm-mask', type: 'fill', source: 'cm-mask', paint: { 'fill-color': '#0B0A10', 'fill-opacity': 1 } });
      m.addSource('cm-border', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } } });
      m.addLayer({ id: 'cm-border', type: 'line', source: 'cm-border', paint: { 'line-color': '#FF4D6D', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.5, 12, 3], 'line-opacity': 0.8 } });
      // brighter place names: quartiers, villages, cities stand out on the dark map
      const paint = (id: string, k: string, v: unknown) => { try { m.setPaintProperty(id, k, v); } catch { /* */ } };
      // Bipbbip night palette: deep plum ground, real blue water, green parks, glowing streets
      for (const l of m.getStyle().layers || []) {
        const id = l.id;
        if (id === 'background') paint(id, 'background-color', '#15121D');
        if (id === 'water') paint(id, 'fill-color', '#1D4E7E');
        if (id === 'waterway') paint(id, 'line-color', '#2A6AA6');
        if (id === 'landuse_park') paint(id, 'fill-color', '#1E4A33');
        if (id === 'landcover_wood') { paint(id, 'fill-color', '#1A3D2B'); paint(id, 'fill-opacity', 0.75); }
        if (id === 'landuse_residential') { paint(id, 'fill-color', '#231C30'); paint(id, 'fill-opacity', 0.7); }
        if (id === 'building') { paint(id, 'fill-color', '#2A2236'); paint(id, 'fill-outline-color', '#3A3048'); }
        if (id.startsWith('aeroway')) paint(id, l.type === 'fill' ? 'fill-color' : 'line-color', '#3A3048');
        if (l.type === 'line' && id.startsWith('highway')) {
          const c = id.includes('motorway') ? (id.includes('casing') ? '#7A2B3E' : '#FF5E7E')
            : id.includes('major') ? (id.includes('casing') ? '#2E2338' : '#B98A47')
            : id.includes('path') ? '#4A4058' : '#3D3550';
          paint(id, 'line-color', c);
          if (id.includes('major_inner')) paint(id, 'line-opacity', 0.85);
        }
        if (l.type === 'line' && id.startsWith('railway')) paint(id, 'line-color', '#5B4E73');
        if (l.type === 'line' && id.startsWith('boundary')) paint(id, 'line-color', '#6B5A86');
        if (l.type !== 'symbol') continue;
        const isPlace = l.id.startsWith('place_');
        try {
          m.setPaintProperty(l.id, 'text-color', isPlace ? (l.id.includes('city') || l.id.includes('town') ? '#FFFFFF' : '#FFD27A') : l.id.startsWith('water') ? '#7FB4E6' : '#E4DEEE');
          m.setPaintProperty(l.id, 'text-halo-color', 'rgba(0,0,0,0.85)');
          if (isPlace) m.setLayoutProperty(l.id, 'text-size', l.id.includes('city') ? 14 : 12);
          if (l.id === 'place_other' || l.id === 'place_suburb') m.setLayerZoomRange(l.id, 11, 18);
        } catch { /* layer without text */ }
      }
    });
    map.current = m;
    // phones: the container gets its real size a moment after the tab opens — resize until it is right
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    const fix = [60, 300, 900].map((ms) => window.setTimeout(() => m.resize(), ms));
    return () => { ro.disconnect(); fix.forEach(clearTimeout); window.clearTimeout(guard); canvas.removeEventListener('webglcontextlost', lost); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !me || !inCM(me.lat, me.lng)) return;
    if (!meMark.current) {
      const el = document.createElement('div');
      el.className = 'mk-me';
      el.innerHTML = `<span>${t.you}</span>`;
      meMark.current = new maplibregl.Marker({ element: el }).setLngLat([me.lng, me.lat]).addTo(m);
    } else meMark.current.setLngLat([me.lng, me.lat]);
  }, [me]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const { data } = await supabase.rpc('heat');
      const m = map.current;
      if (!live || !m || !data) return;
      const cells = data as Cell[];
      setTotal(cells.filter((c) => inCM(c.lat, c.lng)).reduce((a, c) => a + c.n, 0));
      marks.current.forEach((x) => x.remove());
      marks.current = cells.filter((c) => inCM(c.lat, c.lng)).map((c) => {
        const size = Math.round(Math.min(72, 34 + Math.sqrt(c.n) * 8));
        const el = document.createElement('div');
        el.className = 'mk-heat';
        el.innerHTML = `<span style="width:${size}px;height:${size}px">${c.n}</span>`;
        el.addEventListener('click', async () => {
          setSel({ n: c.n, place: '' });
          try {
            const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${c.lat}&longitude=${c.lng}&localityLanguage=${isFr ? 'fr' : 'en'}`).then((x) => x.json());
            setSel({ n: c.n, place: [r.locality, r.city].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i).join(', ') });
          } catch { /* name stays empty */ }
        });
        return new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(m);
      });
    };
    const first = window.setTimeout(load, 300);
    const id = setInterval(load, 30000);
    return () => { live = false; clearTimeout(first); clearInterval(id); };
  }, []);

  return (
    <div className="mapwrap">
      <div ref={box} className="mapbox" />
      <div className="map-top">
        <div className="map-pill"><b>{total.toLocaleString(isFr ? 'fr-FR' : 'en-US').replace(/\u202f/g, ' ')}</b> {t.mapActive}</div>
      </div>
      <div className="map-btns">
        <button className="round" aria-label={t.mapMe} onClick={() => map.current?.flyTo(me && inCM(me.lat, me.lng) ? { center: [me.lng, me.lat], zoom: 15 } : { center: [YAOUNDE[1], YAOUNDE[0]], zoom: 13.5 })}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F3F0" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
        <button className="round" aria-label="Cameroun" onClick={() => map.current?.fitBounds([[8.4, 1.6], [16.3, 13.1]], { padding: 20 })}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F3F0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
        </button>
      </div>
      {sel && (
        <div className="map-card">
          <div className="map-card-n">{sel.n}</div>
          <div className="tx"><b>{t.mapHere(sel.n)}</b><span>{sel.place || '…'}</span></div>
          <button className="bip" onClick={goRadar}>{t.radar}</button>
        </div>
      )}
      {!sel && <p className="map-hint">{t.mapHint}</p>}
    </div>
  );
}
