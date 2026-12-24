import { useSyncExternalStore } from 'react';

/* ==========================================================================
   INSTALL ENGINE — same engine as Caakus (lib/pwaInstall + installUi + appWall).
   - Chrome / Edge / Samsung (Android): real one-tap install via `beforeinstallprompt`,
     captured by the inline script in index.html before React exists (window.__bbBIP).
   - iPhone / iPad: no install API, a guide pointing at the real Share button.
   - In-app browsers (TikTok, Instagram, Facebook, WhatsApp…): hop to the real
     browser first (intent:// on Android, x-safari-https:// on iOS).
   ========================================================================== */

export interface BeforeInstallPromptEvent extends Event {
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  prompt(): Promise<void>;
}
declare global {
  interface Window { __bbBIP?: BeforeInstallPromptEvent | null }
}

export type OS = 'ios' | 'android' | 'desktop';
export type Browser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'opera' | 'other';
export type InApp = 'tiktok' | 'instagram' | 'facebook' | 'snapchat' | 'linkedin' | 'twitter' | 'telegram' | 'whatsapp' | 'line' | 'wechat' | 'google' | 'other' | null;
export interface InstallEnv { os: OS; browser: Browser; inApp: InApp; iosMajor: number | null; standalone: boolean; isIpad: boolean }

export function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function detectEnv(ua = navigator.userAgent): InstallEnv {
  const isIpad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const ios = /iPhone|iPod/.test(ua) || isIpad;
  const android = /Android/i.test(ua);
  const os: OS = ios ? 'ios' : android ? 'android' : 'desktop';
  let inApp: InApp = null;
  if (/musical_ly|Bytedance|TikTok|trill_/i.test(ua)) inApp = 'tiktok';
  else if (/Instagram/i.test(ua)) inApp = 'instagram';
  else if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) inApp = 'facebook';
  else if (/Snapchat/i.test(ua)) inApp = 'snapchat';
  else if (/LinkedInApp/i.test(ua)) inApp = 'linkedin';
  else if (/Twitter|TwitterAndroid/i.test(ua)) inApp = 'twitter';
  else if (/Telegram/i.test(ua)) inApp = 'telegram';
  else if (/WhatsApp/i.test(ua)) inApp = 'whatsapp';
  else if (/\bLine\//i.test(ua)) inApp = 'line';
  else if (/MicroMessenger/i.test(ua)) inApp = 'wechat';
  else if (ios && /GSA\//.test(ua)) inApp = 'google';
  else if (android && /; wv\)/.test(ua)) inApp = 'other';
  let browser: Browser = 'other';
  if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/EdgiOS|EdgA|Edg\//i.test(ua)) browser = 'edge';
  else if (/OPR\/|OPiOS|OPT\//i.test(ua)) browser = 'opera';
  else if (/FxiOS|Firefox\//i.test(ua)) browser = 'firefox';
  else if (/CriOS|Chrome\//i.test(ua)) browser = 'chrome';
  else if (/Safari\//i.test(ua)) browser = 'safari';
  let iosMajor: number | null = null;
  if (ios) { const v = /Version\/(\d+)/.exec(ua) || /OS (\d+)_/.exec(ua); iosMajor = v ? Number(v[1]) : null; }
  return { os, browser, inApp, iosMajor, standalone: isStandalone(), isIpad };
}

/* ── live state ── */
export interface InstallState { ready: boolean; canPrompt: boolean; installed: boolean; standalone: boolean }
let state: InstallState = { ready: false, canPrompt: false, installed: false, standalone: false };
const listeners = new Set<() => void>();
let wired = false;
function read(): InstallState {
  const standalone = isStandalone();
  let flag = false;
  try { flag = !!localStorage.getItem('bipbbip_installed'); } catch { /* */ }
  return { ready: true, canPrompt: !!window.__bbBIP, installed: standalone || flag, standalone };
}
function emit() { state = read(); listeners.forEach((l) => l()); }
function subscribe(l: () => void) {
  listeners.add(l);
  if (!wired) {
    wired = true;
    window.addEventListener('bipbbip:installable', emit);
    window.addEventListener('bipbbip:installed', emit);
    window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', emit);
    queueMicrotask(emit);
  }
  return () => { listeners.delete(l); };
}
export function useInstallState(): InstallState { return useSyncExternalStore(subscribe, () => state, () => state); }

export function trackInstall(event: string, params: Record<string, unknown> = {}) {
  try { (window as Window & { va?: (...a: unknown[]) => void }).va?.('event', { name: event, data: params }); } catch { /* */ }
}

/* ── actions ── */
export function installUrl(): string {
  const u = new URL(window.location.href);
  u.searchParams.set('install', '1');
  u.hash = '';
  return u.toString();
}
export function escapeInAppBrowser(env: InstallEnv): boolean {
  const target = installUrl();
  if (env.os === 'android') {
    const u = new URL(target);
    const pkg = env.browser === 'samsung' ? 'com.sec.android.app.sbrowser' : 'com.android.chrome';
    window.location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(target)};end`;
    return true;
  }
  if (env.os === 'ios') { window.location.href = target.replace(/^https:\/\//, 'x-safari-https://'); return true; }
  return false;
}
export function consumeInstallParam(): boolean {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get('install') !== '1') return false;
    u.searchParams.delete('install');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    return true;
  } catch { return false; }
}

export type InstallOutcome = { kind: 'accepted' } | { kind: 'dismissed' } | { kind: 'guide'; env: InstallEnv } | { kind: 'escaping'; env: InstallEnv };
export async function startInstall(source: string): Promise<InstallOutcome> {
  const env = detectEnv();
  trackInstall('install_click', { source, os: env.os, browser: env.browser });
  const bip = window.__bbBIP;
  if (bip) {
    window.__bbBIP = null;
    try {
      await bip.prompt();
      const c = await bip.userChoice;
      emit();
      return { kind: c.outcome === 'accepted' ? 'accepted' : 'dismissed' };
    } catch { emit(); return { kind: 'guide', env }; }
  }
  if (env.inApp) { escapeInAppBrowser(env); return { kind: 'escaping', env }; }
  return { kind: 'guide', env };
}

/* ── sheet state ── */
export type SheetMode = 'guide' | 'inapp' | 'installed';
export interface SheetState { open: boolean; mode: SheetMode; env: InstallEnv | null; locked?: boolean }
let sheet: SheetState = { open: false, mode: 'guide', env: null };
const subs = new Set<() => void>();
const set = (s: SheetState) => { sheet = s; subs.forEach((l) => l()); };
export function useInstallSheet(): SheetState {
  return useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => sheet, () => sheet);
}
export function openInstallSheet(mode: SheetMode, env: InstallEnv = detectEnv()) { set({ open: true, mode, env, locked: sheet.locked }); }
export function openInstallWall(env: InstallEnv = detectEnv()) { set({ open: true, mode: env.inApp ? 'inapp' : 'guide', env, locked: true }); trackInstall('app_wall_shown', { os: env.os }); }
export function closeInstallSheet() { set({ ...sheet, open: false }); }

export async function handleInstallTap(source: string) {
  const r = await startInstall(source);
  if (r.kind === 'accepted') { set({ open: true, mode: 'installed', env: detectEnv(), locked: sheet.locked }); return; }
  if (r.kind === 'dismissed' || r.kind === 'guide') { set({ open: true, mode: 'guide', env: detectEnv(), locked: sheet.locked }); return; }
  if (r.kind === 'escaping') {
    window.setTimeout(() => { if (document.visibilityState === 'visible') set({ open: true, mode: 'inapp', env: r.env, locked: sheet.locked }); }, 1300);
  }
}

/* ── the app wall: on a phone, Bipbbip only runs as the installed app ── */
export function canInstallHere(env: InstallEnv = detectEnv()): boolean {
  return env.os === 'ios' || env.os === 'android';
}
/** Wall before the account: on iPhone the home-screen app has its own storage, so the account is made inside the app. */
export function needsWall(): boolean {
  try {
    if (isStandalone()) return false;
    if (new URLSearchParams(location.search).get('web') === '1') return false;
    return canInstallHere();
  } catch { return false; }
}
