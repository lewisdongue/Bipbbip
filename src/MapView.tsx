import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { supabase } from './supabase';
import { t, isFr } from './i18n';

type Cell = { lat: number; lng: number; n: number };
const YAOUNDE: [number, number] = [3.848, 11.502];

/* The map of Yaoundé and all of Cameroon (OpenStreetMap: every quartier, street and place),
   with where people are right now — counted by area, never one by one. */
export default function MapView({ me, goRadar }: { me: { lat: number; lng: number } | null; goRadar: () => void }) {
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
      center: me ? [me.lng, me.lat] : [YAOUNDE[1], YAOUNDE[0]],
      zoom: 13.5, minZoom: 4.5, maxZoom: 18,
      maxBounds: [[3, -3], [22, 15]],
      attributionControl: { compact: true },
      dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.on('load', () => {
      // brighter place names: quartiers, villages, cities stand out on the dark map
      const paint = (id: string, k: string, v: unknown) => { try { m.setPaintProperty(id, k, v); } catch { /* */ } };
      for (const l of m.getStyle().layers || []) {
        if (l.id === 'background') paint(l.id, 'background-color', '#121216');
        if (l.id === 'water') paint(l.id, 'fill-color', '#16202C');
        if (l.id === 'landuse_park' || l.id === 'landcover_wood') paint(l.id, 'fill-color', '#15201A');
        if (l.id === 'building') paint(l.id, 'fill-color', '#1A1A20');
        if (l.type === 'line' && l.id.startsWith('highway')) paint(l.id, 'line-color', l.id.includes('minor') || l.id.includes('path') ? '#2B2B33' : l.id.includes('casing') ? '#3A3A44' : '#4A4A55');
        if (l.type !== 'symbol') continue;
        const isPlace = l.id.startsWith('place_');
        try {
          m.setPaintProperty(l.id, 'text-color', isPlace ? '#D9D6DE' : '#8E8B97');
          m.setPaintProperty(l.id, 'text-halo-color', 'rgba(0,0,0,0.85)');
          if (isPlace) m.setLayoutProperty(l.id, 'text-size', l.id.includes('city') ? 14 : 12);
          if (l.id === 'place_other' || l.id === 'place_suburb') m.setLayerZoomRange(l.id, 11, 18);
        } catch { /* layer without text */ }
      }
    });
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !me) return;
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
      setTotal(cells.reduce((a, c) => a + c.n, 0));
      marks.current.forEach((x) => x.remove());
      marks.current = cells.map((c) => {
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
        <button className="round" aria-label={t.mapMe} onClick={() => me && map.current?.flyTo({ center: [me.lng, me.lat], zoom: 15 })}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F3F0" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
        <button className="round" aria-label="Cameroun" onClick={() => map.current?.flyTo({ center: [12.3, 5.7], zoom: 5.4 })}>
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
