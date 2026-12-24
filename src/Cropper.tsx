import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';

/* Quick square crop for gallery photos: drag to move, pinch (or the slider) to zoom. */
export default function Cropper({ file, onDone, onCancel }: { file: File; onDone: (f: File) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [z, setZ] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const S = Math.min(320, window.innerWidth - 48);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = u;
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // image drawn to cover the square at zoom 1
  const base = img ? S / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const w = img ? img.naturalWidth * base * z : 0, h = img ? img.naturalHeight * base * z : 0;
  const clamp = (o: { x: number; y: number }, zz = z) => {
    if (!img) return o;
    const ww = img.naturalWidth * base * zz, hh = img.naturalHeight * base * zz;
    const mx = (ww - S) / 2, my = (hh - S) / 2;
    return { x: Math.max(-mx, Math.min(mx, o.x)), y: Math.max(-my, Math.min(my, o.y)) };
  };

  const down = (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: React.PointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!pinch.current) pinch.current = { d, z };
      const nz = Math.max(1, Math.min(4, pinch.current.z * (d / pinch.current.d)));
      setZ(nz); setOff((o) => clamp(o, nz));
    } else {
      setOff((o) => clamp({ x: o.x + e.clientX - prev.x, y: o.y + e.clientY - prev.y }));
    }
  };
  const up = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null; };

  const done = () => {
    if (!img) return;
    const c = document.createElement('canvas');
    c.width = c.height = 900;
    const k = 900 / S;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    const x = (S - w) / 2 + off.x, y = (S - h) / 2 + off.y;
    ctx.drawImage(img, x * k, y * k, w * k, h * k);
    c.toBlob((bl) => { if (bl) onDone(new File([bl], 'photo.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
  };

  return (
    <div className="crop">
      <h2>{t.cropTitle}</h2>
      <p>{t.cropHint}</p>
      <div ref={box} className="crop-box" style={{ width: S, height: S }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {img && <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(${(S - w) / 2 + off.x}px, ${(S - h) / 2 + off.y}px)` }} />}
        <div className="crop-ring" />
      </div>
      <input className="crop-zoom" type="range" min={1} max={4} step={0.01} value={z} onChange={(e) => { const nz = Number(e.target.value); setZ(nz); setOff((o) => clamp(o, nz)); }} />
      <div className="crop-acts">
        <button className="cta soft" onClick={onCancel}>{t.cancel}</button>
        <button className="cta" disabled={!img} onClick={done}>{t.cropOk}</button>
      </div>
    </div>
  );
}
