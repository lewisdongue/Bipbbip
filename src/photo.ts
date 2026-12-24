import { supabase, SUPABASE_URL } from './supabase';

/* Profile photos: the sharp one is private (only you, a match, or someone who paid to reveal can open it);
   the public one is lightly blurred: silhouette, hair, skin, outfit, but not a recognisable face. */

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = url;
  });
}
function square(img: HTMLImageElement, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  // keep the top part of portrait photos (that's where the face is)
  const sx = (img.naturalWidth - s) / 2, sy = img.naturalHeight > img.naturalWidth ? (img.naturalHeight - s) * 0.25 : 0;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
  return c;
}
function lightBlur(src: HTMLCanvasElement, size = 240): HTMLCanvasElement {
  // shrink then grow: a soft, even blur that works on every phone browser
  const small = document.createElement('canvas');
  small.width = small.height = 13;
  const sctx = small.getContext('2d')!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(src, 0, 0, 13, 13);
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if ('filter' in ctx) ctx.filter = "blur(3px)";
  ctx.drawImage(small, -6, -6, size + 12, size + 12);
  return out;
}
const blob = (c: HTMLCanvasElement, q = 0.86) => new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', q));

export async function uploadPhoto(file: File): Promise<number> {
  const { data } = await supabase.auth.getUser();
  const uid = data.user!.id;
  const img = await load(file);
  const sharp = square(img, 720);
  const blurred = lightBlur(square(img, 480));
  const [a, b] = await Promise.all([blob(sharp, 0.8), blob(blurred, 0.72)]);
  const up1 = await supabase.storage.from('photos').upload(`${uid}/main.jpg`, a, { upsert: true, contentType: 'image/jpeg' });
  if (up1.error) throw up1.error;
  const up2 = await supabase.storage.from('blur').upload(`${uid}/b.jpg`, b, { upsert: true, contentType: 'image/jpeg' });
  if (up2.error) throw up2.error;
  const { data: v } = await supabase.rpc('photo_saved');
  return v as number;
}

export const blurUrl = (id: string, v: number) => (v > 0 ? `${SUPABASE_URL}/storage/v1/object/public/blur/${id}/b.jpg?v=${v}` : '');

const cache = new Map<string, string>();
export async function sharpUrl(id: string, v: number): Promise<string> {
  const k = `${id}:${v}`;
  if (cache.has(k)) return cache.get(k)!;
  const { data } = await supabase.storage.from('photos').createSignedUrl(`${id}/main.jpg`, 3600);
  const u = data?.signedUrl || '';
  if (u) cache.set(k, u);
  return u;
}
