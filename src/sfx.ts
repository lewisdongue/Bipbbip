import { primeWarpAudio } from './Warp';

/* Bipbbip sounds: short, synthesised (no files to download), with a matching vibration.
   Phones only play sound that starts inside a tap, so the first tap anywhere unlocks audio. */

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx || ctx.state === 'closed') ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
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
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* */ } };

export const sfx = {
  /** every button: a soft, round pop */
  tap() { tone(520, 0, 0.07, 0.12, 'sine', 760); buzz(8); },
  /** switching tabs */
  tab() { tone(880, 0, 0.05, 0.09, 'triangle'); buzz(6); },
  /** sending a bip: the signature "bip-bip" */
  bip() { tone(1320, 0, 0.09, 0.22); tone(1760, 0.12, 0.12, 0.22); buzz([25, 60, 25]); },
  /** it's a match: rising arpeggio + sparkle */
  match() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.5, 0.2)); tone(2093, 0.4, 0.6, 0.08, 'triangle'); buzz([60, 40, 60, 40, 160]); },
  /** revealing who bipped: a shimmering whoosh up */
  reveal() { tone(300, 0, 0.45, 0.14, 'sine', 1400); tone(1568, 0.38, 0.5, 0.14); tone(2093, 0.46, 0.5, 0.1); buzz([20, 40, 80]); },
  /** credits in: coins */
  coins() { [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, i * 0.07, 0.25, 0.16, 'triangle')); buzz([20, 30, 20, 30, 60]); },
  /** not enough credits / error: soft low double knock */
  error() { tone(220, 0, 0.12, 0.2, 'square'); tone(180, 0.14, 0.16, 0.16, 'square'); buzz([40, 50, 40]); },
  /** someone bipped you (in the app) */
  incoming() { tone(988, 0, 0.12, 0.2); tone(1318.5, 0.14, 0.18, 0.2); tone(1975.5, 0.32, 0.3, 0.14); buzz([30, 50, 30]); },
  /** the admirer alarm */
  alarm() { [0, 0.22, 0.6, 0.82].forEach((s) => tone(1320, s, 0.16, 0.4)); buzz([200, 100, 200, 400, 200, 100, 200]); },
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
  document.addEventListener('pointerdown', () => { primeWarpAudio(); ac(); }, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement | null)?.closest('button, [role="button"], .pack, .opb');
    if (!el || el.hasAttribute('data-nosfx') || (el as HTMLButtonElement).disabled) return;
    if (el.closest('.nav')) sfx.tab(); else sfx.tap();
  }, { capture: true, passive: true });
}
