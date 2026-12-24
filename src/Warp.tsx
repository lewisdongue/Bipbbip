import { useEffect, useRef } from "react";

/* ==========================================================================
   WARP — the Caakus Spotted crossing of the universe, for Bipbbip.
   Black screen, stars stretch into light streaks, a soft whoosh rises, the
   phone vibrates like a heartbeat, then a bright pink bloom opens Bipbbip.
   Sound is synthesised (Web Audio, no file). Reduced motion: short fade.
   ========================================================================== */

export const WARP_MS = 1500;
const K = WARP_MS / 3000;

/* Phones only allow sound that starts inside the tap itself. primeWarpAudio()
   runs synchronously in the button's click: it creates/resumes the audio
   context, plays one silent sample (iOS unlock) and asks iOS to treat it as
   media playback (so it is heard even with the ringer switch on silent). */
let sharedCtx: AudioContext | null = null;
export function primeWarpAudio() {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    // Bipbbip never uses the microphone: "playback" lets sounds play even with the silent switch on.
    if (nav.audioSession && nav.audioSession.type !== "playback") nav.audioSession.type = "playback";
  } catch {
    /* older browsers */
  }
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!sharedCtx || sharedCtx.state === "closed" || (sharedCtx.state as string) === "interrupted") sharedCtx = new AC();
    void sharedCtx.resume().catch(() => {});
    const b = sharedCtx.createBuffer(1, 1, 22050);
    const src = sharedCtx.createBufferSource();
    src.buffer = b;
    src.connect(sharedCtx.destination);
    src.start(0);
  } catch {
    /* no sound is fine */
  }
}

function playWarpSound() {
  try {
    if (!sharedCtx) primeWarpAudio();
    const ctx = sharedCtx;
    if (!ctx) return;
    void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);

    // Whoosh: filtered noise sweeping up while the stars accelerate.
    const len = Math.floor(ctx.sampleRate * 2.9 * K);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(180, now);
    bp.frequency.exponentialRampToValueAtTime(2600, now + 2.6 * K);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.exponentialRampToValueAtTime(0.35, now + 2.2 * K);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 2.85 * K);
    noise.connect(bp).connect(ng).connect(master);
    noise.start(now);
    noise.stop(now + 2.9 * K);

    // Deep pulse under it.
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(52, now);
    sub.frequency.exponentialRampToValueAtTime(110, now + 2.6 * K);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.exponentialRampToValueAtTime(0.3, now + 1.6 * K);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 2.8 * K);
    sub.connect(sg).connect(master);
    sub.start(now);
    sub.stop(now + 2.9 * K);

    // Arrival: a clear two-note chime.
    [659.25, 987.77].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = ctx.createGain();
      const t = now + (2.72 + i * 0.09) * K;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 1.5);
    });
  } catch {
    /* no sound is fine */
  }
}

export function Warp({ onDone }: { onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    try {
      navigator.vibrate?.(reduce ? 40 : [16, 130, 16, 100, 20, 75, 24, 55, 28, 40, 32, 30, 120]);
    } catch {
      /* ignore */
    }
    if (!reduce) playWarpSound();
    const total = reduce ? 600 : WARP_MS;
    const end = window.setTimeout(() => doneRef.current(), total);
    if (reduce) return () => window.clearTimeout(end);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return () => window.clearTimeout(end);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    const N = 520;
    const stars = Array.from({ length: N }, () => ({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random() }));
    let start = -1;
    let raf = 0;
    let lastZ = new Float32Array(N).map((_, i) => stars[i].z);

    const frame = (t: number) => {
      if (start < 0) start = t;
      const p = Math.min(1, (t - start) / WARP_MS);
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const scale = Math.max(w, h) * 0.55;
      // Speed eases in hard: calm drift → hyperspace.
      const speed = 0.002 + Math.pow(p, 2.6) * 0.075;
      ctx.fillStyle = `rgba(0,0,0,${p < 0.8 ? 0.42 : 0.6})`;
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = "round";
      for (let i = 0; i < N; i++) {
        const s = stars[i];
        const pz = lastZ[i];
        s.z -= speed;
        if (s.z <= 0.02) {
          s.x = (Math.random() - 0.5) * 2;
          s.y = (Math.random() - 0.5) * 2;
          s.z = 1;
          lastZ[i] = 1;
          continue;
        }
        const x1 = cx + (s.x / pz) * scale * 0.18;
        const y1 = cy + (s.y / pz) * scale * 0.18;
        const x2 = cx + (s.x / s.z) * scale * 0.18;
        const y2 = cy + (s.y / s.z) * scale * 0.18;
        const a = Math.min(1, (1 - s.z) * 1.3);
        const tint = i % 5 === 0 ? "255,170,190" : i % 7 === 0 ? "255,120,150" : "255,255,255";
        ctx.strokeStyle = `rgba(${tint},${a})`;
        ctx.lineWidth = Math.max(0.6, (1 - s.z) * 2.4) * dpr;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        lastZ[i] = s.z;
      }
      // Arrival bloom: Bipbbip pink opening from the centre.
      if (p > 0.82) {
        const b = (p - 0.82) / 0.18;
        const r = Math.max(w, h) * (0.05 + b * 1.1);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(255,255,255,${0.9 * b})`);
        g.addColorStop(0.35, `rgba(255,77,109,${0.75 * b})`);
        g.addColorStop(1, "rgba(224,51,90,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(end);
      window.removeEventListener("resize", resize);
      lastZ = new Float32Array(0);
    };
  }, []);

  return (
    <div className="warp" aria-hidden>
      <canvas ref={canvasRef} className="warp-canvas" />
    </div>
  );
}
