import { primeWarpAudio } from './Warp';

/* Bipbbip sounds: short, synthesised (no files to download), with a matching vibration.
   Phones only play sound that starts inside a tap, so the first tap anywhere unlocks audio. */

let ctx: AudioContext | null = null;
/* iPhone: make Bipbbip's sounds media sounds, so they play even with the silent switch on
   (Bipbbip never records audio, so "playback" is safe here). */
function mediaSession() {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* older iOS */ }
}
function ac(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    // iOS home-screen apps leave the context "interrupted" after a call, the lock screen or the app switcher: start a fresh one
    if (!ctx || ctx.state === 'closed' || (ctx.state as string) === 'interrupted') { try { void ctx?.close(); } catch { /* */ } ctx = new AC(); }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
/** Inside a tap: unlock audio for this session (iOS needs a real sound started by the gesture). */
function unlock() {
  mediaSession();
  const c = ac(); if (!c) return;
  try {
    const b = c.createBuffer(1, 1, 22050), src = c.createBufferSource();
    src.buffer = b; src.connect(c.destination); src.start(0);
  } catch { /* */ }
  // an HTML audio element in the same tap also moves iOS into media playback (silent switch ignored)
  try {
    if (!silentEl) {
      silentEl = new Audio('data:audio/mp4;base64,AAAAHGZ0eXBNNEEgAAAAAE00QSBpc29tbXA0MgAAAAFtZGF0AAAAAAAAAAA=');
      silentEl.setAttribute('playsinline', ''); silentEl.volume = 0.01;
    }
    void silentEl.play().catch(() => {});
  } catch { /* */ }
}
let silentEl: HTMLAudioElement | null = null;

/* Haptics: Android has navigator.vibrate. iPhone Safari has no vibration API, but tapping a
   hidden iOS 18 "switch" checkbox makes the phone give a real haptic tick, so we use that there. */
let hapticLabel: HTMLLabelElement | null = null;
function iosHaptic() {
  try {
    if (!hapticLabel) {
      hapticLabel = document.createElement('label');
      hapticLabel.setAttribute('aria-hidden', 'true');
      hapticLabel.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const i = document.createElement('input');
      i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
      hapticLabel.appendChild(i);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  } catch { /* */ }
}
const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
let muted = false;
try { muted = localStorage.getItem('bb_mute') === '1'; } catch { /* */ }
export const isMuted = () => muted;
export function setMuted(m: boolean) { muted = m; try { localStorage.setItem('bb_mute', m ? '1' : '0'); } catch { /* */ } }

function tone(f: number, at: number, dur: number, vol = 0.25, type: OscillatorType = 'sine', slideTo?: number) {
  const c = ac(); if (!c || muted) return;
  const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const buzz = (p: number | number[]) => {
  if (canVibrate) { try { navigator.vibrate(p); } catch { /* */ } return; }
  // iPhone: one tick per pulse (pulses are the even entries of the pattern)
  const pulses = Array.isArray(p) ? p.filter((_, i) => i % 2 === 0).length : 1;
  let at = 0;
  const gaps = Array.isArray(p) ? p : [p];
  for (let k = 0; k < Math.min(pulses, 6); k++) {
    window.setTimeout(iosHaptic, at);
    at += (gaps[k * 2] || 0) + (gaps[k * 2 + 1] || 80);
  }
};

/* heartbeat rhythm for vibrations: lub-dub, pause */
export const HEART: number[] = [40, 110, 70, 600];
export const HEART3: number[] = [40, 110, 70, 600, 40, 110, 70, 600, 40, 110, 70];

function thump(at: number, f: number, vol: number) {
  const c = ac(); if (!c || muted) return;
  const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
  o.type = 'sine'; o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
  lp.type = 'lowpass'; lp.frequency.value = 180;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(lp).connect(g).connect(c.destination); o.start(t); o.stop(t + 0.25);
}

export const sfx = {
  /** tup-tup: one heartbeat, sound + vibration in the same rhythm */
  heartbeat(strong = false, vibrate = true) { thump(0, 62, strong ? 0.9 : 0.55); thump(0.17, 52, strong ? 0.7 : 0.4); if (vibrate) buzz([40, 110, 70]); },
  /** every button: a soft, round pop */
  tap() { tone(520, 0, 0.07, 0.12, 'sine', 760); buzz(8); },
  /** switching tabs */
  tab() { tone(880, 0, 0.05, 0.09, 'triangle'); buzz(6); },
  /** sending a bip: the signature "bip-bip" */
  bip() { tone(1320, 0, 0.09, 0.22); tone(1760, 0.12, 0.12, 0.22); buzz([40, 110, 70]); },
  /** it's a match: rising arpeggio + sparkle */
  match() { thump(0, 62, 0.9); thump(0.17, 52, 0.7); thump(0.75, 62, 0.9); thump(0.92, 52, 0.7); [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 1.25 + i * 0.09, 0.6, 0.2)); tone(2093, 1.7, 0.8, 0.09, 'triangle'); buzz([40, 110, 70, 450, 40, 110, 70, 450, 200]); },
  /** revealing who bipped: a shimmering whoosh up */
  reveal() { tone(300, 0, 0.45, 0.14, 'sine', 1400); tone(1568, 0.38, 0.5, 0.14); tone(2093, 0.46, 0.5, 0.1); buzz([40, 110, 70]); },
  /** credits in: coins */
  coins() { [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, i * 0.07, 0.25, 0.16, 'triangle')); buzz([20, 30, 20, 30, 60]); },
  /** not enough credits / error: soft low double knock */
  error() { tone(220, 0, 0.12, 0.2, 'square'); tone(180, 0.14, 0.16, 0.16, 'square'); buzz([40, 50, 40]); },
  /** someone bipped you (in the app) */
  incoming() { thump(0, 62, 0.7); thump(0.17, 52, 0.5); tone(1318.5, 0.45, 0.18, 0.18); tone(1975.5, 0.62, 0.3, 0.12); buzz([40, 110, 70]); },
  /** the admirer alarm */
  alarm() { [0, 0.75, 1.5].forEach((s) => { thump(s, 62, 0.95); thump(s + 0.17, 52, 0.75); }); [0.35, 1.1].forEach((s) => tone(1320, s, 0.14, 0.3)); buzz(HEART3); },
  /** boost: rocket sweep */
  boost() { tone(200, 0, 0.6, 0.16, 'sawtooth', 1600); tone(1760, 0.55, 0.4, 0.12); buzz([30, 30, 30, 30, 120]); },
  /** photo saved, notifications on: a bright confirmation */
  ok() { tone(784, 0, 0.12, 0.18); tone(1175, 0.1, 0.22, 0.18); buzz(20); },
};

/** One listener for the whole app: every tap on a button pops (and unlocks audio on phones). */
let wired = false;
export function wireTapSounds() {
  if (wired) return;
  wired = true;
  const u = () => { primeWarpAudio(); unlock(); };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, u, { capture: true, passive: true }));
  // back from the lock screen / another app: wake the audio again
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ac(); });
  window.addEventListener('pageshow', () => ac());
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement | null)?.closest('button, [role="button"], .pack, .opb');
    if (!el || el.hasAttribute('data-nosfx') || (el as HTMLButtonElement).disabled) return;
    if (el.closest('.nav')) sfx.tab(); else sfx.tap();
  }, { capture: true, passive: true });
}
