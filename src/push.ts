import { supabase } from './supabase';
import { isFr } from './i18n';

/* Web Push (VAPID): Chrome / Android / Edge / Samsung in the browser or installed, iPhone once the app is on the home screen (iOS 16.4+). */
export type PushState = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied';

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function pushState(): PushState {
  if (isIos() && !standalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return Notification.permission as PushState;
}

function b64ToBytes(s: string) {
  const p = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
let vapid: string | null = null;

/** Make sure this device has a live push subscription saved on the server (no prompt). */
export async function syncPush(): Promise<boolean> {
  try {
    if (pushState() !== 'granted') return false;
    const reg = await navigator.serviceWorker.ready;
    if (!vapid) { const { data } = await supabase.rpc('vapid_public'); vapid = data as string; }
    if (!vapid) return false;
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      // A subscription made with another key cannot receive our pushes: replace it.
      const k = sub.options?.applicationServerKey;
      if (k && btoa(String.fromCharCode(...new Uint8Array(k as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== vapid) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapid) });
    const j = sub.toJSON();
    await supabase.rpc('save_push', { p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_lang: isFr ? 'fr' : 'en' });
    return true;
  } catch {
    return false;
  }
}

/** Ask (must run inside a tap). Returns the new state. */
export async function askPush(): Promise<PushState> {
  try {
    if (pushState() === 'default') await Notification.requestPermission();
    const s = pushState();
    if (s === 'granted') { await syncPush(); void supabase.functions.invoke('push', { body: { action: 'test' } }); }
    return s;
  } catch {
    return pushState();
  }
}

/** Send what my last action queued (a bip, a match, being near someone). */
export function flushPush() {
  void supabase.functions.invoke('push', { body: {} }).catch(() => {});
}
