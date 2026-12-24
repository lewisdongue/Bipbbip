import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from './supabase';
import { t, isFr } from './i18n';

type Cell = { lat: number; lng: number; n: number };
const YAOUNDE: [number, number] = [3.848, 11.502];

/* The map of Yaoundé and all of Cameroon (OpenStreetMap: every quartier, street and place),
   with where people are right now — counted by area, never one by one. */
export default function MapView({ me, goRadar }: { me: { lat: number; lng: number } | null; goRadar: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const meMark = useRef<L.Marker | null>(null);
  const [sel, setSel] = useState<{ n: number; place: string } | null>(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: false, attributionControl: true, minZoom: 5, maxZoom: 18, maxBounds: [[-5, 0], [16, 22]], maxBoundsViscosity: 0.8 })
      .setView(me ? [me.lat, me.lng] : YAOUNDE, 14);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd', maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    setTimeout(() => m.invalidateSize(), 50);
    return () => { m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !me) return;
    const icon = L.divIcon({ className: 'mk-me', html: `<span>${t.you}</span>`, iconSize: [46, 46] });
    if (!meMark.current) meMark.current = L.marker([me.lat, me.lng], { icon, zIndexOffset: 1000 }).addTo(m);
    else meMark.current.setLatLng([me.lat, me.lng]);
  }, [me]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const { data } = await supabase.rpc('heat');
      if (!live || !layer.current || !data) return;
      const cells = data as Cell[];
      setTotal(cells.reduce((a, c) => a + c.n, 0));
      layer.current.clearLayers();
      for (const c of cells) {
        const size = Math.round(Math.min(72, 34 + Math.sqrt(c.n) * 8));
        const icon = L.divIcon({ className: 'mk-heat', html: `<span style="width:${size}px;height:${size}px">${c.n}</span>`, iconSize: [size, size] });
        L.marker([c.lat, c.lng], { icon }).on('click', async () => {
          setSel({ n: c.n, place: '' });
          try {
            const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${c.lat}&longitude=${c.lng}&localityLanguage=${isFr ? 'fr' : 'en'}`).then((x) => x.json());
            setSel({ n: c.n, place: [r.locality, r.city].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i).join(', ') });
          } catch { /* name stays empty */ }
        }).addTo(layer.current);
      }
    };
    load();
    const id = setInterval(load, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);

  return (
    <div className="mapwrap">
      <div ref={box} className="mapbox" />
      <div className="map-top">
        <div className="map-pill"><b>{total.toLocaleString(isFr ? 'fr-FR' : 'en-US').replace(/\u202f/g, ' ')}</b> {t.mapActive}</div>
      </div>
      <div className="map-btns">
        <button className="round" aria-label={t.mapMe} onClick={() => me && map.current?.flyTo([me.lat, me.lng], 15)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F3F0" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
        <button className="round" aria-label="Cameroun" onClick={() => map.current?.flyTo([5.7, 12.3], 6)}>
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
