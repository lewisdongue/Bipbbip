import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, PACKS } from './supabase';
import { t, fmt, isFr, setLang } from './i18n';
import InstallSheet from './InstallSheet';
import { sfx, wireTapSounds } from './sfx';
import { Warp } from './Warp';
import Cropper from './Cropper';
import { lazy, Suspense } from 'react';
const loadMap = () => import('./MapView');
const MapView = lazy(loadMap);
import { consumeInstallParam, needsWall, openInstallSheet, openInstallWall, useInstallSheet } from './install';
import { blurUrl, sharpUrl, uploadPhoto } from './photo';
import { askPush, flushPush, pushState, syncPush, type PushState } from './push';

type Near = { id: string; name: string; age: number; color: string; distance_m: number; bipped_by_me: boolean; minutes_ago: number; boosted: boolean; photo_v: number };
type Rev = { id: string; name: string; age: number; color: string; mutual: boolean; photo_v: number };
type Person = { id: string; name: string; age: number; color: string; photo_v: number; at?: string; n?: number; bipped_by_me?: boolean };
type Conv = Person & { last_body: string | null; last_from: string | null; last_at: string | null; last_read: boolean; unread: number; matched_at: string; last_seen: string | null };
type Msg = { id: number; from_id: string; to_id: string; body: string; created_at: string; read_at: string | null; liked?: boolean; pending?: boolean; failed?: boolean; key?: string };
type Status = { unread?: number; credits: number; bipped_me: number; close_admirers: number; has_profile: boolean; boost_until: string | null; free_bip?: boolean; photo_v?: number };
try { const r = new URLSearchParams(location.search).get('ref'); if (r && /^[0-9a-f-]{36}$/.test(r)) localStorage.setItem('bb_ref', r); } catch { /* */ }

type Tab = 'radar' | 'map' | 'bips' | 'recharge' | 'profile';

const Logo = ({ s }: { s?: number }) => <span className="logo" style={s ? { fontSize: s } : undefined}><img src="/logo-128.png" alt="" /><span>Bip<i>bb</i>ip</span></span>;
const ini = (n: string) => (n || '?').trim().slice(0, 2).toUpperCase();
const errMsg = (e: unknown) => { sfx.error(); const m = String((e as { message?: string })?.message || e); if (m.includes('NOT_ENOUGH_CREDITS')) { window.dispatchEvent(new Event('bb:broke')); return t.notEnough; } return t.error; };
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

const I = {
  bolt: (c = '#F6C177', sz = 18) => <svg width={sz} height={sz} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>,
  heartFill: (c = '#FF4D6D', sz = 13) => <svg width={sz} height={sz} viewBox="0 0 24 24" fill={c} aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>,
  heart: (c = '#fff', sz = 22) => <svg width={sz} height={sz} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>,
  chev: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>,
  back: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F3F0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>,
  x: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>,
  radar: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /></svg>,
  map: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" /></svg>,
  user: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></svg>,
};


// The universe plays once per session, at app open, and never twice (even if a screen remounts or the page reloads mid-way).
let warpOn = (() => { try { return !sessionStorage.getItem('bb_warp'); } catch { return false; } })();
if (warpOn) { try { sessionStorage.setItem('bb_warp', '1'); } catch { /* */ } }
const warpPending = () => warpOn;
function WarpOnce() {
  const [on, setOn] = useState(warpOn);
  if (!on) return null;
  return <Warp onDone={() => { warpOn = false; setOn(false); window.dispatchEvent(new Event('bb:warpdone')); }} />;
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const sheet = useInstallSheet();
  useEffect(() => { wireTapSounds(); }, []);
  useEffect(() => {
    const arrived = consumeInstallParam();
    if (needsWall()) openInstallWall();
    else if (arrived) openInstallSheet('guide');
    const onInstalled = () => { if (needsWall()) openInstallSheet('installed'); };
    window.addEventListener('bipbbip:installed', onInstalled);
    return () => window.removeEventListener('bipbbip:installed', onInstalled);
  }, []);
  void sheet;
  return (
    <div className="desk">
      <InstallSheet />
      <Landing />
      <div className="phone">
        {session === undefined ? <div className="center"><div className="spin" /></div> : session ? <Main /> : <Welcome />}
        {session && <WarpOnce />}
      </div>
    </div>
  );
}

function Landing() {
  return (
    <div className="land">
      <Logo s={30} />
      <h1>{t.tagline}</h1>
      <p>{t.pitch}</p>
      <div className="feat">
        <div><b>{t.radar}</b><span>{t.peopleNear(14)}</span></div>
        <div><b>{t.bip}</b><span>{t.match}</span></div>
        <div><b>{t.recharge}</b><span>100 FCFA = 100 {t.credits}</span></div>
      </div>
      <div className="ops"><span style={{ background: '#FFCC00', color: '#1A1206' }}>MTN MoMo</span><span style={{ background: '#FF7900', color: '#1A1206' }}>Orange Money</span></div>
    </div>
  );
}

function MiniRadar({ people, side }: { people: { k: string; l: string; c: string; x: number; y: number; s: number; on?: boolean; img?: string }[]; side?: JSX.Element }) {
  return (
    <div className={'radar' + (side ? ' withside' : '')}>
      {side}
      <div className="c c1" /><div className="c c2" /><div className="c c3" /><div className="c pulse" />
      {people.map((p) => (
        <div key={p.k} className={'dot' + (p.on ? ' on' : '') + (p.l === '?' ? ' q' : '')}
          style={{ left: `calc(50% + ${p.x}px)`, top: `calc(50% + ${p.y}px)`, width: p.s, height: p.s, fontSize: p.s > 40 ? 14 : p.s > 32 ? 13 : 12, background: p.l === '?' ? undefined : p.c }}>{p.img ? <img src={p.img} alt="" /> : p.l}</div>
      ))}
      <div className="me">{t.you}</div>
    </div>
  );
}


const FULL = 50000;
function Bottle({ credits, onClick }: { credits: number; onClick: () => void }) {
  const p = Math.min(1, credits / FULL);
  const shown = credits > 0 ? Math.max(0.035, p) : 0;
  const top = 46, bottom = 150;
  const y = bottom - (bottom - top) * shown;
  const body = 'M22 8h16v14c0 4 12 10 12 24v96c0 6-4 10-10 10H20c-6 0-10-4-10-10V46c0-14 12-20 12-24z';
  return (
    <button className="bottle" onClick={onClick} aria-label={t.recharge}>
      <svg viewBox="0 0 60 160" width="54" height="144">
        <defs>
          <clipPath id="bclip"><path d={body} /></clipPath>
          <linearGradient id="bliq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF7A98" /><stop offset="1" stopColor="#D01E4D" /></linearGradient>
        </defs>
        <path d={body} fill="#26262E" />
        {[0.25, 0.5, 0.75].map((f) => <rect key={f} x="44" y={bottom - (bottom - top) * f} width="5" height="1.6" rx=".8" fill="#4A4A55" />)}
        <g clipPath="url(#bclip)">
          <g style={{ transform: `translateY(${y}px)`, transition: 'transform 1.2s cubic-bezier(.2,.8,.2,1)' }}>
            <path className="wave" d="M-60 0q7.5-5 15 0t15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0V200H-60z" fill="url(#bliq)" />
          </g>
          <circle className="bub b1" cx="24" cy="150" r="2" fill="#fff" opacity=".5" />
          <circle className="bub b2" cx="36" cy="150" r="1.5" fill="#fff" opacity=".5" />
          <rect x="15" y="50" width="5" height="80" rx="2.5" fill="#fff" opacity=".12" />
        </g>
        <rect x="19" y="2" width="22" height="9" rx="3" fill="#FF4D6D" />
      </svg>
      <b>{Math.round(p * 100)} %</b>
      <span>{fmt(credits)} / {fmt(FULL)}</span>
    </button>
  );
}

function HowItWorks() {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('bb_how') !== '0'; } catch { return true; } });
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('bb_how', v ? '1' : '0'); } catch { /* */ } };
  return (
    <div className="how">
      <button className="how-h" onClick={toggle} aria-expanded={open}>
        <span className="how-q">?</span><b>{t.howTitle}</b>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .25s' }}><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && <div className="how-b">{t.how.map((x, i) => <p key={i}><span>{i + 1}</span>{x}</p>)}</div>}
    </div>
  );
}

/** Photo avatar: lightly blurred for everyone; sharp for yourself, your matches and people you revealed. */
function Av({ p, size = 40, sharp = false, font = 14 }: { p: { id: string; name: string; color: string; photo_v: number }; size?: number; sharp?: boolean; font?: number }) {
  const [src, setSrc] = useState(sharp ? '' : blurUrl(p.id, p.photo_v));
  useEffect(() => {
    if (!p.photo_v) { setSrc(''); return; }
    if (!sharp) { setSrc(blurUrl(p.id, p.photo_v)); return; }
    let live = true;
    setSrc(blurUrl(p.id, p.photo_v));
    sharpUrl(p.id, p.photo_v).then((u) => { if (live && u) setSrc(u); });
    return () => { live = false; };
  }, [p.id, p.photo_v, sharp]);
  return (
    <div className="av" style={{ background: p.color, width: size, height: size, fontSize: font }}>
      {src ? <img src={src} alt="" loading="lazy" /> : ini(p.name)}
    </div>
  );
}

const LAND = 'M20 18 48 14 62 22 58 34 48 40 44 50 36 46 30 36 22 30ZM66 8 78 6 80 14 70 16ZM50 54 60 56 64 66 58 82 52 90 50 76 46 62ZM92 20 106 16 112 24 104 30 96 32 90 28ZM94 38 112 36 120 46 116 62 108 76 102 72 98 56 90 48ZM110 16 150 12 176 20 170 32 156 40 140 44 128 40 116 30ZM134 44 142 46 140 56 134 52ZM146 46 156 48 152 54ZM156 64 172 62 178 72 166 78 156 74Z';
/** The Caakus mini globe, in Bipbbip pink: the map strip turns inside a lit sphere (pure CSS). */
function Globe() {
  const strip = <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden><path d={LAND} fill="rgb(255 255 255 / 0.38)" /></svg>;
  return <span className="globe" aria-hidden><span className="globe-map">{strip}{strip}</span></span>;
}

const DEMO = [
  { k: 'a', l: 'AM', c: '#7C5CFF', x: -82, y: -78, s: 42 }, { k: 'b', l: 'KE', c: '#12805C', x: 76, y: -52, s: 38 },
  { k: 'c', l: 'SN', c: '#C2541A', x: -107, y: 69, s: 36 }, { k: 'd', l: 'JB', c: '#2F80ED', x: 63, y: 87, s: 44 },
  { k: 'e', l: '?', c: '', x: -2, y: -108, s: 30 },
];

function Welcome() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInAnonymously();
    setBusy(false);
    if (error) setErr(t.error);
  };
  return (
    <div className="screen">
      <div className="full welcome">
        <Logo />
        <div className="art"><MiniRadar people={DEMO} /></div>
        <div>
          <h1>{t.tagline}</h1>
          <p className="lead">{t.pitch}</p>
        </div>
        <span className="gift">{t.welcome}</span>
        <div className="lang-big"><span>Langue · Language</span><LangSwitch /></div>
        {err && <p className="err">{err}</p>}
        <button className="cta" disabled={busy} onClick={go}>{t.go}</button>
        <p className="note">{t.adultsOnly}</p>
      </div>
    </div>
  );
}

function Main() {
  const [status, setStatus] = useState<Status | null>(null);
  const [tab, setTab] = useState<Tab>(() => { const q = new URLSearchParams(location.search).get('tab'); return q === 'bips' || q === 'map' ? q : 'radar'; });
  const [notif, setNotif] = useState<PushState>(() => pushState());
  const [askNotif, setAskNotif] = useState(false);
  const [askPhone, setAskPhone] = useState(false);
  const [warp, setWarp] = useState(warpPending);
  useEffect(() => { const f = () => setWarp(false); window.addEventListener('bb:warpdone', f); return () => window.removeEventListener('bb:warpdone', f); }, []);
  const [magic, setMagic] = useState<Person | null>(null);
  const [me, setMe] = useState<Person | null>(null);
  const [chat, setChat] = useState<Conv | null>(null);
  const chatRef = useRef<string | null>(null); chatRef.current = chat?.id || null;
  const wantChat = useRef(new URLSearchParams(location.search).get('chat'));
  const wantMatch = useRef(new URLSearchParams(location.search).get('match') === '1');
  const checkMatches = useCallback(async (force = false) => {
    const { data } = await supabase.rpc('my_matches');
    const list = (data || []) as Person[];
    let seen: string[] | null = null;
    try { seen = JSON.parse(localStorage.getItem('bb_seen_matches') || 'null'); } catch { /* */ }
    const fresh = list.filter((m) => !(seen || []).includes(m.id));
    try { localStorage.setItem('bb_seen_matches', JSON.stringify(list.map((m) => m.id))); } catch { /* */ }
    if ((seen && fresh.length) || ((force || wantMatch.current) && list.length)) { wantMatch.current = false; setMagic(fresh[0] || list[0]); }
  }, []);
  const [near, setNear] = useState<Near[]>([]);
  const [radius, setRadiusS] = useState<number>(() => { try { return Number(localStorage.getItem('bb_radius')) === 10000 ? 10000 : 50; } catch { return 50; } });
  const radiusRef = useRef(radius); radiusRef.current = radius;
  const [scanning, setScanning] = useState(false);
  const cachedPos = (() => { try { const v = JSON.parse(localStorage.getItem('bb_pos') || 'null'); return localStorage.getItem('bb_loc') === '1' && v ? v as { lat: number; lng: number } : null; } catch { return null; } })();
  const [loc, setLoc] = useState<'ask' | 'on' | 'denied'>(cachedPos ? 'on' : 'ask');
  const [city, setCity] = useState('');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(cachedPos);
  const [toast, setToast] = useState('');
  const [alarm, setAlarm] = useState(false);
  const shown = useRef(0);
  const lastSent = useRef(0);
  const watching = useRef(false);

  const say = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(''), 2800); }, []);
  const openChatId = async (id: string) => {
    const { data } = await supabase.rpc('chat_list');
    const c = ((data || []) as Conv[]).find((x) => x.id === id);
    if (c) { setTab('bips'); setChat(c); }
  };
  const refresh = useCallback(async () => {
    const { data } = await supabase.rpc('my_status');
    if (!data) return;
    const s = data as Status;
    setStatus(s);
    if (s.close_admirers > shown.current) { shown.current = s.close_admirers; setAlarm(true); sfx.alarm(); }
    if (s.close_admirers === 0) shown.current = 0;
  }, []);
  const loadNear = useCallback(async () => {
    const r = radiusRef.current;
    const { data } = await supabase.rpc('nearby', { p_radius: r });
    if (data && r === radiusRef.current) setNear(data as Near[]);
  }, []);
  const setRadius = useCallback(async (r: number) => {
    if (r === radiusRef.current) return;
    try { localStorage.setItem('bb_radius', String(r)); } catch { /* */ }
    radiusRef.current = r; setRadiusS(r); setScanning(true); setNear([]); sfx.tab();
    const t0 = Date.now();
    await loadNear();
    window.setTimeout(() => setScanning(false), Math.max(0, 650 - (Date.now() - t0)));
  }, [loadNear]);

  const startLoc = useCallback(() => {
    if (watching.current) return;
    if (!navigator.geolocation) { setLoc('denied'); return; }
    watching.current = true;
    let named = false;
    navigator.geolocation.watchPosition(async (p) => {
      setLoc('on');
      const { latitude: lat, longitude: lng } = p.coords;
      setPos({ lat, lng });
      try { localStorage.setItem('bb_loc', '1'); localStorage.setItem('bb_pos', JSON.stringify({ lat, lng })); } catch { /* */ }
      if (!named) {
        named = true;
        fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=${isFr ? 'fr' : 'en'}`)
          .then((r) => r.json()).then((j) => setCity([j.locality, j.city].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i).slice(0, 2).join(', '))).catch(() => {});
      }
      if (Date.now() - lastSent.current < 15000) return;
      lastSent.current = Date.now();
      await supabase.rpc('update_location', { p_lat: lat, p_lng: lng });
      flushPush(); loadNear(); refresh();
    }, (err) => {
      watching.current = false;
      // only a real "no" turns the radar off; a slow GPS just retries
      if (err.code === 1) { try { localStorage.removeItem('bb_loc'); } catch { /* */ } setLoc('denied'); }
      else window.setTimeout(() => startLocRef.current(), 5000);
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
  }, [loadNear, refresh]);
  const startLocRef = useRef(startLoc);
  startLocRef.current = startLoc;

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { const f = () => void checkMatches(true); window.addEventListener('bb:match', f); return () => window.removeEventListener('bb:match', f); }, [checkMatches]);
  useEffect(() => {
    if (!status?.has_profile) return;
    const ua = navigator.userAgent;
    const platform = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop';
    const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    void supabase.rpc('touch_profile', { p_lang: (navigator.language || '').slice(0, 10), p_platform: platform, p_installed: !!installed, p_city: city });
  }, [status?.has_profile, city]);
  useEffect(() => { const id = window.setTimeout(() => { void loadMap(); }, 1500); return () => window.clearTimeout(id); }, []);
  useEffect(() => { const f = () => window.setTimeout(() => setTab('recharge'), 900); window.addEventListener('bb:broke', f); return () => window.removeEventListener('bb:broke', f); }, []);
  useEffect(() => {
    void syncPush();
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'bip-push') { if (e.data.kind === 'match') void checkMatches(true); else if (e.data.kind !== 'near' && e.data.kind !== 'msg') sfx.incoming(); refresh(); if (e.data.kind !== 'msg') loadNear(); }
      if (e.data?.type === 'open') {
        // tapped a notification while the app was open: go to the exact screen
        try {
          const q = new URL(e.data.url, location.origin).searchParams;
          const tb = q.get('tab');
          if (tb === 'bips' || tb === 'map' || tb === 'radar') setTab(tb as Tab);
          if (q.get('match') === '1') void checkMatches(true);
          const cid = q.get('chat'); if (cid) void openChatId(cid);
          refresh(); loadNear();
        } catch { /* */ }
      }
      if (e.data?.type === 'resubscribe') void syncPush();
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    const onVis = () => { if (document.visibilityState === 'visible') { setNotif(pushState()); void syncPush(); refresh(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { navigator.serviceWorker?.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onVis); };
  }, [refresh, loadNear, checkMatches]);
  useEffect(() => {
    if (!status?.has_profile || !status.photo_v) return;
    void checkMatches();
    void supabase.auth.getUser().then(async ({ data }) => {
      const { data: pr } = await supabase.from('profiles').select('id,name,age,color,photo_v').eq('id', data.user!.id).single();
      if (pr) setMe(pr as Person);
    });
  }, [status?.has_profile, status?.photo_v, status?.bipped_me, checkMatches]);
  useEffect(() => {
    if (!status?.has_profile || pushState() !== 'default') return;
    let last = 0;
    try { last = Number(localStorage.getItem('bb_notif_asked') || 0); } catch { /* */ }
    if (Date.now() - last > 20 * 3600 * 1000) setAskNotif(true);
  }, [status?.has_profile]);
  useEffect(() => {
    if (!status?.has_profile || !status.photo_v) return;
    try { if (localStorage.getItem('bb_phone_asked')) return; } catch { return; }
    void supabase.rpc('my_phone').then(({ data }) => { if (!data) setAskPhone(true); });
  }, [status?.has_profile, status?.photo_v]);
  useEffect(() => {
    // location stays on: once allowed, the radar starts by itself at every launch (no button to tap again)
    // Never trigger the system prompt by ourselves on launch: start the GPS only when the
    // browser already says "granted". Otherwise the radar shows the last known position
    // (the server keeps it) and one tap refreshes it.
    if (cachedPos) loadNear();
    const check = () => navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((r) => {
      if (r.state === 'granted') startLoc();
      else if (r.state === 'denied') setLoc('denied');
      r.onchange = () => { if (r.state === 'granted') startLoc(); };
    }).catch(() => {});
    void check();
    const onVis = () => { if (document.visibilityState === 'visible' && !watching.current) void check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [startLoc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') { refresh(); if (loc === 'on') loadNear(); } }, 15000);
    return () => clearInterval(id);
  }, [loc, refresh, loadNear]);

  useEffect(() => {
    const f = (e: Event) => { const c = (e as CustomEvent<Conv>).detail; if (c) { setChat(c); sfx.tap(); } };
    window.addEventListener('bb:chat', f); return () => window.removeEventListener('bb:chat', f);
  }, []);
  useEffect(() => {
    if (!me?.id) return;
    const ch = supabase.channel('inbox-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `to_id=eq.${me.id}` }, (pl) => {
        const m = pl.new as Msg;
        window.dispatchEvent(new CustomEvent('bb:msg', { detail: m }));
        if (chatRef.current !== m.from_id) { sfx.incoming(); refresh(); window.dispatchEvent(new Event('bb:convs')); }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `from_id=eq.${me.id}` }, (pl) => {
        window.dispatchEvent(new CustomEvent('bb:msgread', { detail: pl.new as Msg }));
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [me?.id, refresh]);
  useEffect(() => {
    const id = wantChat.current; if (!id || !me?.id) return; wantChat.current = null;
    void openChatId(id);
  }, [me?.id]);
  if (!status) return <div className="center"><div className="spin" /></div>;
  if (!status.has_profile) return <Onboard done={refresh} />;
  if (!status.photo_v) return <PhotoStep done={refresh} />;
  if (askPhone && !askNotif) return <PhoneStep done={(c) => { try { localStorage.setItem('bb_phone_asked', '1'); } catch { /* */ } if (typeof c === 'number') setStatus((x) => (x ? { ...x, credits: c } : x)); setAskPhone(false); }} />;
  if (askNotif) return <NotifStep done={(st) => { try { localStorage.setItem('bb_notif_asked', String(Date.now())); } catch { /* */ } setNotif(st); setAskNotif(false); }} />;

  const setCredits = (c: number) => setStatus((s) => (s ? { ...s, credits: c } : s));
  const top = (
    <div className="topbar">
      <Logo />
      <button className="cred" onClick={() => setTab('recharge')}>{I.bolt()}<b>{fmt(status.credits)}</b><span>{t.credits}</span></button>
    </div>
  );

  return (
    <>
      <div className={'screen' + (tab === 'map' ? ' noscroll' : '')}>
        {tab === 'radar' && <>{top}<Radar live={watching.current} near={near} radius={radius} setRadius={setRadius} scanning={scanning} loc={loc} city={city} startLoc={startLoc} status={status} setCredits={setCredits} say={say} reload={loadNear} goBips={() => setTab('bips')} goRecharge={() => setTab('recharge')} refreshStatus={refresh} /></>}
        {tab === 'map' && <Suspense fallback={<div className="mapwrap" style={{ display: 'grid', placeItems: 'center' }}><div className="spin" /></div>}><MapView me={pos} goRadar={() => setTab('radar')} /></Suspense>}
        {tab === 'bips' && <>{top}<Bips status={status} refresh={refresh} say={say} setCredits={setCredits} goRecharge={() => setTab('recharge')} /></>}
        {tab === 'recharge' && <Recharge credits={status.credits} back={() => setTab('radar')} refresh={refresh} say={say} />}
        {tab === 'profile' && <>{top}<Profile status={status} refresh={refresh} say={say} goRecharge={() => setTab('recharge')} notif={notif} setNotif={setNotif} /></>}
      </div>
      {tab !== 'recharge' && (
        <nav className="nav">
          {([['radar', I.radar], ['map', I.map]] as [Tab, JSX.Element][]).map(([k, ic]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{ic}{t[k]}</button>
          ))}
          <button className="nav-globe" onClick={() => setTab('recharge')} aria-label={t.recharge}>
            <Globe />
            <span>{t.recharge}</span>
          </button>
          {([['bips', I.heart('currentColor', 24)], ['profile', I.user]] as [Tab, JSX.Element][]).map(([k, ic]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {ic}{t[k]}
              {k === 'bips' && status.bipped_me + (status.unread || 0) > 0 && <span className="badge">{status.bipped_me + (status.unread || 0)}</span>}
            </button>
          ))}
        </nav>
      )}
      {alarm && <Alarm n={status.close_admirers} credits={status.credits} close={() => setAlarm(false)}
        done={(c, msg) => { setCredits(c); setAlarm(false); setTab('bips'); refresh(); if (msg) say(msg); }} say={say} />}
      {chat && me && <Chat me={me} them={chat} close={() => { setChat(null); refresh(); window.dispatchEvent(new Event('bb:convs')); }} say={say} />}
      {toast && <div className="toast">{toast}</div>}
      {magic && !warp && <MatchMagic me={me} them={magic} close={() => setMagic(null)} open={() => { const m = magic; setMagic(null); setTab('bips'); if (m) void openChatId(m.id); }} />}
    </>
  );
}

function Onboard({ done }: { done: () => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [g, setG] = useState('');
  const [lf, setLf] = useState('all');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const a = Number(age);
  const ok = name.trim().length > 0 && a >= 18 && a <= 99 && !!g;
  const save = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('save_profile', { p_name: name.trim(), p_age: a, p_gender: g, p_looking: lf });
    try { const r = localStorage.getItem('bb_ref'); if (r && !error) await supabase.rpc('set_referrer', { p_ref: r }); } catch { /* */ }
    setBusy(false);
    if (error) setErr(t.error); else done();
  };
  return (
    <div className="screen">
      <div className="full">
        <Logo />
        <div className="between" style={{ alignItems: 'center' }}><h1 style={{ fontSize: 28, fontWeight: 800, marginTop: 8 }}>{t.profileTitle}</h1><LangSwitch /></div>
        <div><div className="label" style={{ marginBottom: 10 }}>{t.name}</div><input className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><div className="label" style={{ marginBottom: 10 }}>{t.age}</div><input className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 2))} /></div>
        {age.length === 2 && a < 18 && <p className="err">{t.adultsOnly}</p>}
        <div><div className="label">{t.iam}</div>
          <div className="seg">{([['f', t.woman], ['m', t.man], ['o', t.other]] as const).map(([k, l]) => <button key={k} className={g === k ? 'on' : ''} onClick={() => setG(k)}>{l}</button>)}</div></div>
        <div><div className="label">{t.lookingFor}</div>
          <div className="seg">{([['f', t.women], ['m', t.men], ['all', t.all]] as const).map(([k, l]) => <button key={k} className={lf === k ? 'on' : ''} onClick={() => setLf(k)}>{l}</button>)}</div></div>
        {err && <p className="err">{err}</p>}
        <button className="cta" style={{ marginTop: 'auto' }} disabled={!ok || busy} onClick={save}>{t.start}</button>
        <p className="note">{t.privacy}</p>
      </div>
    </div>
  );
}

function Radar({ live, near, radius, setRadius, scanning, loc, city, startLoc, status, setCredits, say, reload, goBips, goRecharge, refreshStatus }: {
  live: boolean; radius: number; setRadius: (r: number) => void; scanning: boolean; refreshStatus: () => void; near: Near[]; loc: string; city: string; startLoc: () => void; status: Status; setCredits: (c: number) => void; say: (m: string) => void; reload: () => void; goBips: () => void; goRecharge: () => void;
}) {
  const [busy, setBusy] = useState('');
  const [rep, setRep] = useState<Near | null>(null);
  // the radar beats like a heart: tup-tup with every pulse, stronger when a crush is close
  useEffect(() => {
    let n = 0;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      const strong = status.close_admirers > 0;
      sfx.heartbeat(strong, n < 3 || strong);
      n++;
    };
    const first = window.setTimeout(beat, 400);
    const id = window.setInterval(beat, 2400);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [status.close_admirers]);
  const bip = async (p: Near) => {
    setBusy(p.id);
    const { data, error } = await supabase.rpc('send_bip', { p_to: p.id });
    setBusy('');
    if (error) { say(errMsg(error)); return; }
    const r = data as { credits: number; mutual: boolean };
    flushPush();
    setCredits(r.credits);
    if (r.mutual) window.dispatchEvent(new Event('bb:match')); else sfx.bip();
    if (!r.mutual) say(t.matchesToast(0));
    if (r.credits < 50) window.setTimeout(() => { say(t.lowCredits); window.dispatchEvent(new Event('bb:broke')); }, 1600);
    reload(); refreshStatus();
  };
  const shown = near.slice(0, 10);
  const off = shown.length ? hash(shown[0].id) % 360 : 0;
  const dots = shown.map((p, i) => {
    const ang = ((off + (i * 360) / Math.max(shown.length, 5) + (hash(p.id) % 18)) * Math.PI) / 180;
    const f = Math.min(1, Math.sqrt(p.distance_m / radius));
    const r = 62 + f * 56 - (i % 2) * 6;
    const s = f < 0.2 ? 44 : f < 0.5 ? 40 : 34;
    return { k: p.id, l: ini(p.name), c: p.color, x: Math.round(r * Math.cos(ang)), y: Math.round(r * Math.sin(ang)), s, on: p.bipped_by_me, img: blurUrl(p.id, p.photo_v) };
  });
  return (
    <>
      <div className="headline">
        <h1>{t.around}</h1>
        <p>{loc === 'on' ? (scanning ? t.scanning(radius) : t.nearLine(city, near.length, radius)) : t.locNeeded}</p>
        {loc === 'on' && !live && <button className="loc-refresh" onClick={startLoc}>{t.locRefresh}</button>}
      </div>
      {loc === 'on' && (
        <div className={'rad-seg' + (radius > 1000 ? ' wide' : '')} role="radiogroup" aria-label={t.radiusLabel}>
          <i className="rad-thumb" aria-hidden="true" />
          <button role="radio" aria-checked={radius <= 1000} className={radius <= 1000 ? 'on' : ''} onClick={() => setRadius(50)}>
            <b>{t.radiusNear}</b><span>50 m</span>
          </button>
          <button role="radio" aria-checked={radius > 1000} className={radius > 1000 ? 'on' : ''} onClick={() => setRadius(10000)}>
            <b>{t.radiusWide}</b><span>10 km</span>
          </button>
        </div>
      )}
      <div className={'rad-wrap' + (scanning ? ' scanning' : '') + (radius > 1000 ? ' wide' : '')}><MiniRadar people={scanning ? [] : dots} side={<Bottle credits={status.credits} onClick={goRecharge} />} /><span className="rad-scale">{radius > 1000 ? '10 km' : '50 m'}</span></div>
      {loc !== 'on' ? (
        <div className="list"><button className="cta" onClick={startLoc}>{t.allowLoc}</button><p className="note">{t.privacy}</p><HowItWorks /></div>
      ) : (
        <>
          {status.bipped_me > 0 && (
            <button className="banner" onClick={goBips}>
              <div className="ic">{I.heart()}</div>
              <div className="tx"><b>{t.bippedYou(status.bipped_me)}</b><span>{t.seeWho}</span></div>
              {I.chev}
            </button>
          )}
          <div className="list">
            <HowItWorks />
            <div className="label">{t.closest}</div>
            {near.length === 0 && !scanning && (
              <div className="empty">{radius > 1000 ? t.noOne : t.noOneNear}
                {radius <= 1000 && <button className="cta" style={{ marginTop: 14 }} onClick={() => setRadius(10000)}>{t.widen}</button>}
              </div>
            )}
            {near.map((p) => (
              <div className="row" key={p.id}>
                <button onClick={() => setRep(p)} aria-label={t.report} data-nosfx><Av p={p} /></button>
                <div className="tx"><b>{p.name}, {p.age}{p.boosted && <span className="tag">TOP</span>}</b><span>{t.away(p.distance_m)} · {p.minutes_ago < 3 ? t.online : t.minAgo(p.minutes_ago)}</span></div>
                <button className={'bip' + (p.bipped_by_me ? ' done' : '')} disabled={p.bipped_by_me || busy === p.id} onClick={() => bip(p)}>{p.bipped_by_me ? t.bipped : t.bip}</button>
              </div>
            ))}
          </div>
        </>
      )}
      {rep && <ReportSheet p={rep} close={() => setRep(null)} done={(m) => { setRep(null); say(m); reload(); }} />}
    </>
  );
}

function Bips({ status, refresh, say, setCredits, goRecharge }: { status: Status; refresh: () => void; say: (m: string) => void; setCredits: (c: number) => void; goRecharge: () => void }) {
  const [list, setList] = useState<Rev[]>([]);
  const [matches, setMatches] = useState<Conv[]>([]);
  const [crossed, setCrossed] = useState<Person[]>([]);
  const [top, setTop] = useState<Person[]>([]);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    const [r, m, c, w] = await Promise.all([supabase.rpc('my_revealed'), supabase.rpc('chat_list'), supabase.rpc('my_crossings', { p_days: 1 }), supabase.rpc('top_week')]);
    if (r.data) setList(r.data as Rev[]);
    if (m.data) setMatches(m.data as Conv[]);
    if (c.data) setCrossed((c.data as Person[]).sort((x, y) => String(y.at).localeCompare(String(x.at))));
    if (w.data) setTop(w.data as Person[]);
  }, []);
  useEffect(() => { load(); }, [load, status.bipped_me, status.unread]);
  useEffect(() => { const f = () => void load(); window.addEventListener('bb:convs', f); return () => window.removeEventListener('bb:convs', f); }, [load]);
  const reveal = async () => {
    if (status.credits < 20) { say(t.notEnough); goRecharge(); return; }
    setBusy('reveal');
    const { error } = await supabase.rpc('reveal_bippers', { p_close_only: false });
    setBusy('');
    if (error) { say(errMsg(error)); return; }
    sfx.reveal(); setCredits(status.credits - 20); load(); refresh();
  };
  const bip = async (p: { id: string }) => {
    setBusy(p.id);
    const { data, error } = await supabase.rpc('send_bip', { p_to: p.id });
    setBusy('');
    if (error) { say(errMsg(error)); return; }
    const r = data as { credits: number; mutual: boolean };
    flushPush(); setCredits(r.credits);
    if (r.mutual) window.dispatchEvent(new Event('bb:match')); else sfx.bip();
    if (!r.mutual) say(t.matchesToast(0));
    if (r.credits < 50) window.setTimeout(() => { say(t.lowCredits); window.dispatchEvent(new Event('bb:broke')); }, 1600);
    load(); refresh();
  };
  const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(isFr ? 'fr-FR' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : '');
  const bipLabel = t.bip;
  const matchIds = new Set(matches.map((m) => m.id));
  const waiting = list.filter((p) => !matchIds.has(p.id));
  return (
    <>
      <div className="headline"><h1>{t.whoBipped}</h1><DemoButton small /></div>
      {status.bipped_me > 0 && (
        <button className="banner" style={{ marginTop: 16 }} disabled={!!busy} onClick={reveal}>
          <div className="ic">{I.heart()}</div>
          <div className="tx"><b>{t.bippedYou(status.bipped_me)}</b><span>{t.seeWho}</span></div>
          {I.chev}
        </button>
      )}
      <div className="list">
        {waiting.map((p) => (
          <div className="row" key={'r' + p.id}>
            <Av p={p} sharp />
            <div className="tx"><b>{p.name}, {p.age}</b><span>{t.bippedYou(1)}</span></div>
            <button className="bip" disabled={busy === p.id} onClick={() => bip(p)}>{t.bipBack}</button>
          </div>
        ))}
        {matches.length > 0 && <div className="label">{t.matchesTitle}</div>}
        {matches.length > 0 && <div className="convs">{matches.map((c) => (
          <button className={'conv' + (c.unread ? ' unread' : '')} aria-label={c.name + (c.unread ? ' · ' + c.unread : '')} key={'m' + c.id} onClick={() => window.dispatchEvent(new CustomEvent('bb:chat', { detail: c }))}>
            <div className="conv-av"><Av p={c} size={54} sharp font={18} />{online(c.last_seen) && <i className="dot" />}</div>
            <div className="conv-tx">
              <div className="conv-top"><b>{c.name}</b><span className="conv-time">{when(c.last_at || c.matched_at)}</span></div>
              <div className="conv-bot">
                <span className={'conv-last' + (c.last_body ? '' : ' new')}>
                  {c.last_body ? <>{c.last_from !== c.id && <Ticks read={c.last_read} />}{c.last_body}</> : t.chatNewMatch}
                </span>
                {c.unread > 0 && <span className="conv-badge">{c.unread}</span>}
              </div>
            </div>
          </button>
        ))}</div>}
        {list.length === 0 && matches.length === 0 && status.bipped_me === 0 && <div className="empty">{t.nobodyYet}</div>}

        <div className="label" style={{ marginTop: 8 }}>{t.crossedTitle}</div>
        {crossed.length === 0 && <div className="empty">{t.crossedEmpty}</div>}
        {crossed.map((p) => (
          <div className="row" key={'c' + p.id}>
            <Av p={p} sharp={matchIds.has(p.id)} />
            <div className="tx"><b>{p.name}, {p.age}</b><span>{t.crossedAt(hhmm(p.at))}</span></div>
            <button className={'bip' + (p.bipped_by_me ? ' done' : '')} disabled={p.bipped_by_me || busy === p.id} onClick={() => bip(p)}>{p.bipped_by_me ? t.bipped : bipLabel}</button>
          </div>
        ))}

        {top.length > 0 && (
          <>
            <div style={{ marginTop: 8 }}><div className="label">{t.topTitle}</div><div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 2 }}>{t.topSub}</div></div>
            <div className="tops">
              {top.map((p, i) => (
                <button key={'t' + p.id} className="topc" disabled={p.bipped_by_me || busy === p.id} onClick={() => bip(p)}>
                  <span className="topr">{i + 1}</span>
                  <Av p={p} size={64} sharp={matchIds.has(p.id)} font={20} />
                  <b>{p.name}</b>
                  <span>{t.topBips(p.n || 0)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function PhotoButtons({ onDone, small }: { onDone: () => void; small?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [crop, setCrop] = useState<File | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true); setErr('');
    try { await uploadPhoto(f); sfx.ok(); onDone(); } catch { sfx.error(); setErr(t.photoErr); }
    setBusy(false);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setCrop(f); }} />
      {crop && <Cropper file={crop} onCancel={() => setCrop(null)} onDone={(f) => { setCrop(null); void pick(f); }} />}
      {small ? (
        <button className="link" style={{ color: 'var(--coral)', fontSize: 14, fontWeight: 600, padding: 4 }} disabled={busy} onClick={() => gal.current?.click()}>{busy ? t.photoUploading : t.photoChange}</button>
      ) : (
        <>
          <button className="cta" disabled={busy} onClick={() => cam.current?.click()}>{busy ? t.photoUploading : t.photoSelfie}</button>
          <button className="cta soft" disabled={busy} onClick={() => gal.current?.click()}>{t.photoGallery}</button>
        </>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function PhotoStep({ done }: { done: () => void }) {
  return (
    <div className="screen">
      <div className="full">
        <Logo />
        <h1 style={{ fontSize: 28, fontWeight: 800, marginTop: 8 }}>{t.photoTitle}</h1>
        <div className="np-bell"><svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#FF4D6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3.5" /></svg></div>
        <p className="ph-note">{t.photoNote}</p>
        <div style={{ marginTop: 'auto' }}><PhotoButtons onDone={done} /></div>
      </div>
    </div>
  );
}

function Recharge({ credits, back, refresh, say }: { credits: number; back: () => void; refresh: () => void; say: (m: string) => void }) {
  const [amt, setAmt] = useState(1000);
  const [op, setOp] = useState<'mtn' | 'orange'>('mtn');
  const [phone, setPhone] = useState('');
  const [wait, setWait] = useState(false);
  const [ussd, setUssd] = useState('');
  const [busy, setBusy] = useState(false);
  const full = Math.max(FULL, credits);
  const pct = Math.round((credits / full) * 100);
  const digits = phone.replace(/\D/g, '');
  const valid = /^(237)?6\d{8}$/.test(digits);
  const onPhone = (v: string) => {
    setPhone(v.slice(0, 16));
    const d = v.replace(/\D/g, '').replace(/^237/, '');
    if (/^6(5[5-9]|9|8[5-9])/.test(d)) setOp('orange'); else if (/^6(7|8[0-4]|5[0-4])/.test(d)) setOp('mtn');
  };
  const pay = async () => {
    if (!valid) { say(t.phone); return; }
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('topup', { body: { action: 'start', amount: amt, phone: digits } });
    setBusy(false);
    if (error || !data?.topup) { say(t.payFailed); return; }
    setUssd(data.ussd || ''); setWait(true);
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const { data: s } = await supabase.functions.invoke('topup', { body: { action: 'status', topup: data.topup } });
      if (s?.status === 'success') { setWait(false); refresh(); say(t.paid(s.credits)); sfx.coins(); return; }
      if (s?.status === 'failed') { setWait(false); say(t.payFailed); return; }
    }
    setWait(false); refresh();
  };
  return (
    <div className="full">
      <div className="hdr"><button className="round" aria-label={t.back} onClick={back}>{I.back}</button><h1>{t.recharge}</h1></div>
      <div className="card">
        <div className="between"><span className="label">{t.energy}</span><span style={{ fontSize: 13, color: 'var(--muted)' }}>{t.approxBips(Math.floor(credits / 50))}</span></div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}><span className="big">{fmt(credits)}</span><span style={{ fontSize: 15, color: 'var(--muted)' }}>{t.credits}</span></div>
        <div className="bar"><div style={{ width: `${Math.max(2, pct)}%` }} /></div>
        <div className="between" style={{ marginTop: 8, fontSize: 12, color: 'var(--dim)' }}><span>0</span><span>{t.rechargedPct(pct)}</span><span>{fmt(full)}</span></div>
      </div>
      <div>
        <div className="label" style={{ marginBottom: 10 }}>{t.chooseAmount}</div>
        <div className="packs">
          {PACKS.map(([a, c]) => (
            <button key={a} className={'pack' + (amt === a ? ' on' : '') + (a >= 10000 ? ' gold' : '') + (a === 20000 ? ' wide' : '')} onClick={() => setAmt(a)}>
              {a === 20000 && <i className="best">{t.bestValue(fmt(c - a))}</i>}
              <b>{fmt(a)} F</b><span>{fmt(c)} {t.credits}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="label" style={{ marginBottom: 10 }}>{t.payWithShort}</div>
        <div className="two">
          <button className={'opb mtn' + (op === 'mtn' ? ' on' : '')} onClick={() => setOp('mtn')}><span className="sq" style={{ background: '#FFCC00' }} />MTN MoMo</button>
          <button className={'opb org' + (op === 'orange' ? ' on' : '')} onClick={() => setOp('orange')}><span className="sq" style={{ background: '#FF7900' }} />Orange Money</button>
        </div>
        <input className="input" style={{ marginTop: 10 }} inputMode="tel" placeholder={`${op === 'mtn' ? 'MTN' : 'Orange'} · ${t.phonePh}`} value={phone} onChange={(e) => onPhone(e.target.value)} />
      </div>
      <div className="prices">
        <div><span>{t.priceBip}</span><b>50 {t.credits}</b></div>
        <div><span>{t.priceSee}</span><b>20 {t.credits}</b></div>
        <div><span>{t.priceBoost}</span><b>200 {t.credits}</b></div>
      </div>
      <button className="cta" style={{ marginTop: 'auto' }} disabled={busy} onClick={pay}>{t.pay(fmt(amt))}</button>
      {wait && (
        <div className="sheet"><div>
          <div className="spin" />
          <h3>{t.waiting}</h3>
          <p>{t.confirmOnPhone}{ussd ? <><br />{t.dialHint(ussd)}</> : null}</p>
        </div></div>
      )}
    </div>
  );
}

function Alarm({ n, credits, close, done, say }: { n: number; credits: number; close: () => void; done: (c: number, msg?: string) => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const reveal = async () => {
    if (credits < 40) { say(t.notEnough); return; }
    setBusy(true);
    const { error } = await supabase.rpc('reveal_bippers', { p_close_only: true });
    setBusy(false);
    if (error) { say(errMsg(error)); return; }
    sfx.reveal(); done(credits - 40);
  };
  const back = async () => {
    if (credits < 50) { say(t.notEnough); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('bip_back_close');
    setBusy(false);
    if (error) { say(errMsg(error)); return; }
    const r = data as { credits: number; matches: number };
    flushPush();
    if (r.matches > 0) window.dispatchEvent(new Event('bb:match')); else sfx.bip();
    done(r.credits, t.matchesToast(r.matches));
  };
  return (
    <div className="alarm">
      <div style={{ alignSelf: 'stretch', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo s={22} />
        <button className="round x" aria-label={t.closeL} onClick={close}>{I.x}</button>
      </div>
      <div className="rings"><div className="ring a" /><div className="ring b" /><div className="core"><b>{n}</b><span>{t.personsLabel(n)}</span></div></div>
      <h1>{t.alarmTitle}</h1>
      <p>{t.alarmText}</p>
      <div className="acts">
        <button className="cta dark" disabled={busy} onClick={reveal}>{t.reveal}</button>
        <button className="white" disabled={busy} onClick={back}>{t.bipBack}</button>
        <div className="left">{t.remaining(credits)}</div>
      </div>
    </div>
  );
}

function Profile({ status, refresh, say, goRecharge, notif, setNotif }: { status: Status; refresh: () => void; say: (m: string) => void; goRecharge: () => void; notif: PushState; setNotif: (s: PushState) => void }) {
  const [p, setP] = useState<{ id: string; name: string; age: number; color: string; visible: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [legal, setLegal] = useState(false);
  const [del, setDel] = useState(false);
  const deleteAccount = async () => {
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id;
    if (id) { await supabase.storage.from('photos').remove([`${id}/main.jpg`]); await supabase.storage.from('blur').remove([`${id}/b.jpg`]); }
    await supabase.rpc('delete_my_account');
    try { localStorage.clear(); } catch { /* */ }
    await supabase.auth.signOut();
    location.reload();
  };
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const { data: pr } = await supabase.from('profiles').select('id,name,age,color,visible').eq('id', data.user!.id).single();
      if (pr) setP(pr);
    });
  }, []);
  const toggle = async () => {
    if (!p) return;
    const { error } = await supabase.from('profiles').update({ visible: !p.visible }).eq('id', p.id);
    if (!error) setP({ ...p, visible: !p.visible });
  };
  const boost = async () => {
    if (status.credits < 200) { say(t.notEnough); goRecharge(); return; }
    setBusy(true);
    const { error } = await supabase.rpc('boost');
    setBusy(false);
    if (error) { say(errMsg(error)); return; }
    sfx.boost(); say(t.boostedToast); refresh();
  };
  const ios = /iphone|ipad/i.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone;
  if (!p) return <div className="center" style={{ paddingTop: 80 }}><div className="spin" /></div>;
  const until = status.boost_until ? new Date(status.boost_until).toLocaleTimeString(isFr ? 'fr-FR' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <div className="list prof" style={{ paddingTop: 8 }}>
      <div style={{ textAlign: 'center', margin: '6px 0 14px' }}>
        <div style={{ width: 96, margin: '0 auto 12px' }}><Av p={{ ...p, photo_v: status.photo_v || 0 }} size={96} sharp font={30} /></div>
        <PhotoButtons small onDone={refresh} />
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>{p.name}, {p.age}</h1>
      </div>
      <button className="banner" style={{ margin: 0, width: '100%' }} disabled={busy || !!until} onClick={boost}>
        <div className="ic">{I.bolt('#fff', 22)}</div>
        <div className="tx"><b>{until ? t.boostedUntil(until) : t.priceBoost}</b><span>{until ? t.boostedToast : `200 ${t.credits}`}</span></div>
        {!until && I.chev}
      </button>
      <div className="row" style={{ padding: '14px 12px 14px 16px' }}>
        <div className="tx"><b>{t.visible}</b></div>
        <Switch on={p.visible} onClick={toggle} label={t.visible} />
      </div>
      {notif !== 'unsupported' && notif !== 'needs-install' && (
        <div className="row" style={{ padding: '14px 12px 14px 16px' }}>
          <div className="tx"><b>{t.notifRow}</b>{notif === 'denied' && <span style={{ whiteSpace: 'normal' }}>{t.notifDenied}</span>}</div>
          {notif === 'granted' ? <Switch on onClick={() => { sfx.ok(); void supabase.functions.invoke('push', { body: { action: 'test' } }); }} label={t.notifRow} />
            : notif === 'default' ? <button className="bip coral" onClick={async () => setNotif(await askPush())}>{t.notifOn.split(' ')[0]}</button>
            : <Switch on={false} disabled label={t.notifRow} />}
        </div>
      )}
      <PhoneCard onCredits={() => refresh()} />
      <InviteCard />
      <div className="row" style={{ padding: '14px 12px 14px 16px' }}>
        <div className="tx"><b>{t.langRow}</b></div>
        <LangSwitch />
      </div>
      <DemoButton />
      {ios && <div className="empty">{t.installIos}</div>}
      <p className="note" style={{ margin: '6px 0 10px' }}>{t.privacy}</p>
      <button className="link" style={{ color: 'var(--muted)', fontSize: 13 }} onClick={() => setLegal(true)}>{t.legal}</button>
      <button className="link" style={{ color: '#FF8FA3', fontSize: 13 }} onClick={() => setDel(true)}>{t.deleteAcc}</button>
      {legal && <Legal close={() => setLegal(false)} />}
      {del && (
        <div className="sheet" onClick={() => setDel(false)}><div onClick={(e) => e.stopPropagation()}>
          <h3>{t.deleteAcc}</h3><p>{t.deleteConfirm}</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="cta" style={{ background: '#C21E40' }} onClick={deleteAccount}>{t.deleteYes}</button>
            <button className="cta soft" onClick={() => setDel(false)}>{t.cancel}</button>
          </div>
        </div></div>
      )}
    </div>
  );
}

function NotifStep({ done }: { done: (s: PushState) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="screen">
      <div className="full">
        <Logo />
        <div className="np-bell">{I.heart('#FF4D6D', 54)}</div>
        <h1 style={{ fontSize: 30, fontWeight: 800, textAlign: 'center', lineHeight: 1.15 }}>{t.notifTitle}</h1>
        <p style={{ color: 'var(--muted)', textAlign: 'center', lineHeight: 1.5 }}>{t.notifText}</p>
        <div className="np-card"><img src="/icon-192.png" alt="" /><div><b>{t.notifSample}</b><span>{t.notifSampleSub}</span></div></div>
        <button className="cta" style={{ marginTop: 'auto' }} disabled={busy} onClick={async () => { setBusy(true); const st = await askPush(); setBusy(false); done(st); }}>{t.notifOn}</button>
        <button className="link" style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }} onClick={() => done(pushState())}>{t.notifLater}</button>
      </div>
    </div>
  );
}

function PhoneField({ onSaved, cta }: { onSaved: (credits?: number, bonus?: number) => void; cta: string }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ok = v.replace(/\D/g, '').length >= 8;
  const save = async () => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('save_phone', { p_phone: v });
    setBusy(false);
    if (error) { sfx.error(); setErr(t.phoneBad); return; }
    const r = data as { bonus: number; credits: number };
    if (r.bonus) sfx.coins(); else sfx.ok();
    onSaved(r.credits, r.bonus);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input className="input" inputMode="tel" autoComplete="tel" placeholder="+237 6XX XX XX XX" value={v} onChange={(e) => setV(e.target.value.slice(0, 20))} />
      {err && <p className="err">{err}</p>}
      <button className="cta" disabled={!ok || busy} onClick={save}>{cta}</button>
    </div>
  );
}

function PhoneStep({ done }: { done: (credits?: number) => void }) {
  return (
    <div className="screen">
      <div className="full">
        <Logo />
        <div className="np-bell"><svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#FF4D6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></svg></div>
        <h1 style={{ fontSize: 28, fontWeight: 800, textAlign: 'center', lineHeight: 1.15 }}>{t.phoneTitle}</h1>
        <p style={{ color: 'var(--muted)', textAlign: 'center', lineHeight: 1.5 }}>{t.phoneText}</p>
        <span className="gift" style={{ alignSelf: 'center' }}>{t.phoneBonus}</span>
        <div style={{ marginTop: 'auto' }}><PhoneField cta={t.phoneSave} onSaved={(c) => done(c)} /></div>
        <button className="link" style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }} onClick={() => done()}>{t.notifLater}</button>
      </div>
    </div>
  );
}

function PhoneCard({ onCredits }: { onCredits: () => void }) {
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  useEffect(() => { void supabase.rpc('my_phone').then(({ data }) => setPhone((data as string) || null)); }, []);
  if (phone === undefined) return null;
  return (
    <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', padding: 16, gap: 10 }}>
      <div className="tx"><b>{t.phoneRow}</b><span style={{ whiteSpace: 'normal' }}>{phone ? phone : t.phoneBonus}</span></div>
      {!phone && <PhoneField cta={t.phoneSave} onSaved={(_c, b) => { onCredits(); setPhone('…'); void supabase.rpc('my_phone').then(({ data }) => setPhone((data as string) || '…')); void b; }} />}
    </div>
  );
}

function LangSwitch() {
  return (
    <div className="lang">
      <button className={isFr ? 'on' : ''} onClick={() => !isFr && setLang('fr')}>Français</button>
      <button className={!isFr ? 'on' : ''} onClick={() => isFr && setLang('en')}>English</button>
    </div>
  );
}

function InviteCard() {
  const [st, setSt] = useState<{ count: number; month_xaf: number; total_xaf: number; paid_xaf: number } | null>(null);
  const [uid, setUid] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUid(data.user?.id || ''));
    void supabase.rpc('my_referrals').then(({ data }) => setSt(data as typeof st));
  }, []);
  const link = `https://www.bipbbip.com/?ref=${uid}`;
  const share = async () => {
    const text = `${t.inviteMsg} ${link}`;
    try { if (navigator.share) { await navigator.share({ text, url: link }); return; } } catch { return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* */ } };
  return (
    <div className="ref">
      <b className="ref-t">{t.refTitle}</b>
      <p className="ref-p">{t.refText}</p>
      <div className="ref-stats">
        <div><b>{fmt(st?.count || 0)}</b><span>{t.refPeople}</span></div>
        <div><b>{fmt(st?.month_xaf || 0)} F</b><span>{t.refMonth}</span></div>
        <div><b>{fmt(st?.total_xaf || 0)} F</b><span>{t.refTotal}</span></div>
      </div>
      <button className="cta" style={{ background: '#25D366', color: '#0B2E17' }} disabled={!uid} onClick={share}>{t.inviteBtn}</button>
      <button className="cta soft" style={{ fontSize: 14, minHeight: 46 }} disabled={!uid} onClick={copy}>{copied ? t.linkCopied : t.copyMyLink}</button>
    </div>
  );
}

function ReportSheet({ p, close, done }: { p: { id: string; name: string }; close: () => void; done: (m: string) => void }) {
  const send = async (reason: string | null) => {
    await supabase.rpc('block_user', { p_id: p.id, p_report: reason });
    done(reason ? t.reportDone : t.blocked);
  };
  return (
    <div className="sheet" onClick={close}><div onClick={(e) => e.stopPropagation()}>
      <h3>{p.name}</h3>
      <p>{t.reportWhy}</p>
      <div style={{ display: 'grid', gap: 8 }}>
        {t.reportReasons.map((r) => <button key={r} className="cta soft" onClick={() => send(r)}>{t.report} · {r}</button>)}
        <button className="cta" style={{ background: '#C21E40' }} onClick={() => send(null)}>{t.block}</button>
        <button className="link" style={{ color: 'var(--muted)', padding: 10 }} onClick={close}>{t.cancel}</button>
      </div>
    </div></div>
  );
}

function Legal({ close }: { close: () => void }) {
  const fr = [
    ['Qui sommes-nous', 'Bipbbip (bipbbip.com) est une application de rencontre de proximité. Contact : via le support WhatsApp indiqué dans l’appli.'],
    ['Âge', 'Bipbbip est réservé aux personnes de 18 ans et plus. Tout compte d’un mineur est supprimé.'],
    ['Respect', 'Interdits : faux profils, photos choquantes ou d’autres personnes, harcèlement, arnaques. Les comptes signalés peuvent être bloqués sans préavis.'],
    ['Crédits', 'Les crédits servent uniquement dans Bipbbip, ne sont pas remboursables et ne sont pas échangeables contre de l’argent. Les 80 crédits offerts le sont une seule fois.'],
    ['Position', 'Ta position sert à te montrer les personnes proches. Les autres ne voient jamais ta position exacte, seulement une distance arrondie. La carte montre des groupes d’au moins 2 personnes, jamais une personne seule.'],
    ['Données', 'Nous gardons ton prénom, ton âge, ta photo, ta position récente, ton activité, ton numéro si tu le donnes et tes paiements, pour faire marcher le service et le sécuriser. Nous ne vendons pas tes données. Tu peux supprimer ton compte à tout moment dans le Profil.'],
    ['Photos', 'Ta photo nette n’est visible que par toi, tes matchs et les personnes qui paient pour te révéler. Les autres voient une version floutée.'],
  ];
  const en = [
    ['Who we are', 'Bipbbip (bipbbip.com) is a proximity dating app. Contact: through the WhatsApp support shown in the app.'],
    ['Age', 'Bipbbip is for people aged 18 and over. Any account of a minor is deleted.'],
    ['Respect', 'Not allowed: fake profiles, shocking photos or photos of other people, harassment, scams. Reported accounts may be blocked without notice.'],
    ['Credits', 'Credits can only be used in Bipbbip, are not refundable and cannot be exchanged for money. The 80 free credits are given once.'],
    ['Location', 'Your location is used to show you people nearby. Others never see your exact location, only a rounded distance. The map shows groups of at least 2 people, never one person alone.'],
    ['Data', 'We keep your first name, age, photo, recent location, activity, your number if you give it and your payments, to run and secure the service. We do not sell your data. You can delete your account at any time in your Profile.'],
    ['Photos', 'Your sharp photo is only visible to you, your matches and people who pay to reveal you. Everyone else sees a blurred version.'],
  ];
  return (
    <div className="crop" style={{ alignItems: 'stretch', overflowY: 'auto' }}>
      <div className="hdr"><button className="round" aria-label={t.back} onClick={close}>{I.back}</button><h1 style={{ fontSize: 20 }}>{t.legal}</h1></div>
      {(isFr ? fr : en).map(([h, b]) => <div key={h}><b style={{ display: 'block', marginBottom: 4 }}>{h}</b><p style={{ textAlign: 'left', lineHeight: 1.55 }}>{b}</p></div>)}
    </div>
  );
}

function MatchMagic({ me, them, close, open }: { me: Person | null; them: Person; close: () => void; open: () => void }) {
  useEffect(() => { sfx.match(); }, []);
  const hearts = Array.from({ length: 26 }, (_, i) => i);
  return (
    <div className="magic" onClick={close}>
      <div className="magic-burst" />
      {hearts.map((i) => (
        <span key={i} className="magic-h" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.18}s`, fontSize: 14 + ((i * 7) % 22) }}>♥</span>
      ))}
      <div className="magic-pair" onClick={(e) => e.stopPropagation()}>
        <div className="magic-a l">{me ? <Av p={me} size={118} sharp font={34} /> : null}</div>
        <div className="magic-heart">{I.heart('#fff', 40)}</div>
        <div className="magic-a r"><Av p={them} size={118} sharp font={34} /></div>
      </div>
      <h1 className="magic-t">{t.matchTitle}</h1>
      <p className="magic-p">{t.matchText(them.name)}</p>
      <div className="magic-acts" onClick={(e) => e.stopPropagation()}>
        <button className="white" onClick={open}>{t.matchSee}</button>
        <button className="link" style={{ color: '#FFE3E8' }} onClick={close}>{t.matchLater}</button>
      </div>
    </div>
  );
}

function DemoButton({ small }: { small?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {small
        ? <button className="demo-pill" onClick={() => setOpen(true)}><span className="demo-play" />{t.demoShort}</button>
        : <button className="row demo-row" onClick={() => setOpen(true)}>
            <div className="demo-thumb"><img src="/demo-poster.jpg" alt="" /><span className="demo-play" /></div>
            <div className="tx"><b>{t.demoTitle}</b><span>{t.demoSub}</span></div>
          </button>}
      {open && (
        <div className="demo-sheet" onClick={() => setOpen(false)}>
          <video src={isFr ? '/demo-fr.mp4' : '/demo-en.mp4'} poster="/demo-poster.jpg" autoPlay playsInline controls
            onClick={(e) => e.stopPropagation()} onEnded={() => setTimeout(() => setOpen(false), 600)} />
          <button className="demo-x" aria-label={t.closeL} onClick={() => setOpen(false)}>×</button>
        </div>
      )}
    </>
  );
}

/* ---------------- Messages (Telegram-style) ---------------- */
const online = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 3 * 60 * 1000;
const loc_ = isFr ? 'fr-FR' : 'en-US';
function when(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return d.toLocaleTimeString(loc_, { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return t.chatYesterday;
  if (days < 7) return d.toLocaleDateString(loc_, { weekday: 'short' });
  return d.toLocaleDateString(loc_, { day: '2-digit', month: '2-digit' });
}
function dayLabel(iso: string) {
  const d = new Date(iso); const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return t.chatToday; if (days === 1) return t.chatYesterday;
  return d.toLocaleDateString(loc_, { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
function seenLabel(iso?: string | null) {
  if (!iso) return t.chatSeenLong;
  if (online(iso)) return t.chatOnline;
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return t.chatSeenMin(m);
  const d = new Date(iso); const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  const hm = d.toLocaleTimeString(loc_, { hour: '2-digit', minute: '2-digit' });
  if (days === 0) return t.chatSeenAt(hm); if (days === 1) return t.chatSeenYest(hm);
  return t.chatSeenLong;
}
function Ticks({ read, pending }: { read: boolean; pending?: boolean }) {
  if (pending) return <svg className="tick pend" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
  return (
    <svg className={'tick' + (read ? ' read' : '')} width="18" height="12" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 8.5 6 13 15 3" />{read && <path d="M10.5 12.2 11.5 13 20.5 3" />}
    </svg>
  );
}

function Chat({ me, them, close, say }: { me: Person; them: Conv; close: () => void; say: (m: string) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [more, setMore] = useState(true);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const [seen, setSeen] = useState(them.last_seen);
  const [fresh, setFresh] = useState(0);
  const [showDown, setShowDown] = useState(false);
  const [profile, setProfile] = useState(false);
  const [pop, setPop] = useState<number | null>(null);
  const taps = useRef<Record<string, number>>({});
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const chan = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef(0);
  const atBottom = useRef(true);
  const pair = [me.id, them.id].sort().join('_');

  const toBottom = (smooth = false) => requestAnimationFrame(() => { const el = list.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); });
  const markRead = useCallback(() => { void supabase.rpc('mark_read', { p_from: them.id }); }, [them.id]);

  useEffect(() => {
    let live = true;
    void supabase.rpc('chat_messages', { p_with: them.id }).then(({ data }) => {
      if (!live) return; const m = (data || []) as Msg[]; setMsgs(m); setMore(m.length >= 60); setLoaded(true); toBottom();
    });
    markRead();
    const onMsg = (e: Event) => {
      const m = (e as CustomEvent<Msg>).detail; if (m.from_id !== them.id) return;
      setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x, m])); setTyping(false); sfx.tab(); markRead(); setSeen(new Date().toISOString());
      if (atBottom.current) toBottom(true); else setFresh((n) => n + 1);
    };
    const onRead = (e: Event) => { const m = (e as CustomEvent<Msg>).detail; if (m.to_id !== them.id) return; setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, read_at: m.read_at, liked: m.liked } : y))); };
    window.addEventListener('bb:msg', onMsg); window.addEventListener('bb:msgread', onRead);
    const ch = supabase.channel('chat-' + pair, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, (pl) => {
        if (pl.payload?.from !== them.id) return;
        setTyping(true); setSeen(new Date().toISOString()); window.clearTimeout(typingTimer.current); typingTimer.current = window.setTimeout(() => setTyping(false), 3500);
      })
      .subscribe();
    chan.current = ch;
    const onVis = () => { if (document.visibilityState === 'visible') markRead(); };
    document.addEventListener('visibilitychange', onVis);
    history.pushState({ bbChat: 1 }, '');
    const onPop = () => close();
    window.addEventListener('popstate', onPop);
    return () => {
      live = false; window.removeEventListener('bb:msg', onMsg); window.removeEventListener('bb:msgread', onRead);
      document.removeEventListener('visibilitychange', onVis); window.removeEventListener('popstate', onPop); void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [them.id]);

  const older = async () => {
    if (!more || !msgs.length) return;
    const el = list.current; const h = el?.scrollHeight || 0;
    const { data } = await supabase.rpc('chat_messages', { p_with: them.id, p_before: msgs[0].id });
    const m = (data || []) as Msg[]; setMore(m.length >= 60);
    if (m.length) { setMsgs((x) => [...m, ...x]); requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - h; }); }
  };
  const onScroll = () => {
    const el = list.current; if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setShowDown(el.scrollHeight - el.scrollTop - el.clientHeight > 320); if (atBottom.current) setFresh(0);
    if (el.scrollTop < 60) void older();
  };
  const onType = (v: string) => {
    setText(v);
    const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 132) + 'px'; }
    if (v && Date.now() - lastTyping.current > 2200) { lastTyping.current = Date.now(); void chan.current?.send({ type: 'broadcast', event: 'typing', payload: { from: me.id } }); }
  };
  const send = async (body?: string) => {
    const b = (body ?? text).trim(); if (!b) return;
    const key = 'k' + Date.now() + Math.random();
    const tmp: Msg = { id: Number.MAX_SAFE_INTEGER - Date.now(), key, from_id: me.id, to_id: them.id, body: b, created_at: new Date().toISOString(), read_at: null, pending: true };
    setMsgs((x) => [...x, tmp]); if (body === undefined) onType(''); sfx.tap(); toBottom(true);
    input.current?.focus();
    const { data, error } = await supabase.rpc('send_message', { p_to: them.id, p_body: b });
    if (error) { setMsgs((x) => x.map((y) => (y.key === key ? { ...y, pending: false, failed: true } : y))); sfx.error(); return; }
    const m = data as Msg;
    setMsgs((x) => x.map((y) => (y.key === key ? m : y)).filter((y, i, a) => a.findIndex((z) => z.id === y.id) === i));
    flushPush();
  };
  const retry = (m: Msg) => { setMsgs((x) => x.filter((y) => y.key !== m.key)); void send(m.body); };
  const like = (m: Msg) => {
    if (m.from_id === me.id || m.pending) return;
    const on = !m.liked; setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, liked: on } : y)));
    if (on) { sfx.tab(); setPop(m.id); window.setTimeout(() => setPop(null), 700); }
    void supabase.rpc('like_message', { p_id: m.id, p_on: on });
  };
  const tapBubble = (m: Msg) => {
    const k = String(m.key || m.id); const now = Date.now();
    if (now - (taps.current[k] || 0) < 320) { taps.current[k] = 0; like(m); } else taps.current[k] = now;
  };
  const block = async () => { setMenu(false); await supabase.rpc('block_user', { p_id: them.id }); say(t.blocked); close(); };

  // group: date separators + tails on the last bubble of a run
  const rows: JSX.Element[] = [];
  let lastDay = '';
  msgs.forEach((m, i) => {
    const day = new Date(m.created_at).toDateString();
    if (day !== lastDay) { lastDay = day; rows.push(<div className="ch-day" key={'d' + day}><span>{dayLabel(m.created_at)}</span></div>); }
    const mine = m.from_id === me.id; const nx = msgs[i + 1];
    const tail = !nx || nx.from_id !== m.from_id || new Date(nx.created_at).toDateString() !== day || new Date(nx.created_at).getTime() - new Date(m.created_at).getTime() > 5 * 60000;
    const pv = msgs[i - 1]; const first = !pv || pv.from_id !== m.from_id || new Date(pv.created_at).toDateString() !== day;
    const emoji = /^(\p{Extended_Pictographic}|\u200d|\ufe0f|\s){1,8}$/u.test(m.body) && [...m.body].length <= 6;
    rows.push(
      <div className={'ch-row' + (mine ? ' me' : '') + (first ? ' first' : '') + (m.liked ? ' liked' : '')} key={m.key || m.id}>
        {m.failed && <button className="ch-fail" onClick={() => retry(m)} aria-label={t.chatRetry}>!</button>}
        <div className={'ch-b' + (tail ? ' tail' : '') + (emoji ? ' emoji' : '') + (m.pending ? ' pend' : '')} onClick={() => tapBubble(m)}>
          <span className="ch-t">{m.body}</span>
          <span className="ch-meta">{m.failed ? <span className="ch-failtx">{t.chatFailed}</span> : new Date(m.created_at).toLocaleTimeString(loc_, { hour: '2-digit', minute: '2-digit' })}{mine && !m.failed && <Ticks read={!!m.read_at} pending={m.pending} />}</span>
          {m.liked && <span className={'ch-like' + (pop === m.id ? ' pop' : '')} aria-label={t.chatLiked}>{I.heartFill()}</span>}
        </div>
      </div>,
    );
  });
  const status = typing ? t.chatTyping : seenLabel(seen);

  return (
    <div className="chat">
      <header className="ch-head">
        <button className="ch-back" onClick={() => history.back()} aria-label={t.closeL}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <button className="ch-who" onClick={() => setProfile(true)} aria-label={them.name}>
          <div className="conv-av"><Av p={them} size={40} sharp font={15} />{(typing || online(seen)) && <i className="dot" />}</div>
          <div className="ch-name"><b>{them.name}</b><span className={typing || online(seen) ? 'on' : ''} aria-live="polite">{status}{typing && <i className="ch-dots" aria-hidden="true"><i /><i /><i /></i>}</span></div>
        </button>
        <button className="ch-more" onClick={() => setMenu((v) => !v)} aria-label={t.chatOptions} aria-expanded={menu}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
        </button>
        {menu && (
          <div className="ch-menu" onClick={() => setMenu(false)}>
            <div className="ch-pop" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => { setMenu(false); setReport(true); }}>{t.report}</button>
              <button className="danger" onClick={block}>{t.block}</button>
            </div>
          </div>
        )}
      </header>
      <div className="ch-list" ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-label={t.matchesTitle}>
        <div className="ch-pad" />
        {loaded && msgs.length === 0 && (
          <div className="ch-empty">
            <div className="ch-empty-av"><Av p={me} size={74} sharp font={24} /><span className="ch-empty-h">{I.heart('#fff', 22)}</span><Av p={them} size={74} sharp font={24} /></div>
            <b>{t.chatEmptyTitle(them.name)}</b>
            <span>{t.chatEmptyText}</span>
            <span className="ch-hint">{t.chatLikeHint}</span>
            <div className="ch-ice">{t.chatIce.map((q: string) => <button key={q} onClick={() => void send(q)}>{q}</button>)}</div>
          </div>
        )}
        {rows}
      </div>
      {showDown && (
        <button className="ch-down" onClick={() => { toBottom(true); setFresh(0); }} aria-label={t.chatDown}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          {fresh > 0 && <span>{fresh}</span>}
        </button>
      )}
      <div className="ch-bar">
        <textarea ref={input} rows={1} value={text} placeholder={t.chatPlaceholder} aria-label={t.chatPlaceholder} maxLength={2000} enterKeyHint="send"
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => { if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229 || ('ontouchstart' in window)) return; e.preventDefault(); void send(); }} />
        <button className={'ch-send' + (text.trim() ? ' on' : '')} disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={() => void send()} aria-label={t.chatSend}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21.8 12 3.4 3.6l-.1 6.5L16 12 3.3 13.9z" /></svg>
        </button>
      </div>
      {profile && (
        <div className="ch-prof" onClick={() => setProfile(false)} role="dialog" aria-label={them.name}>
          <div className="ch-prof-card" onClick={(e) => e.stopPropagation()}>
            <div className="ch-prof-ph"><Av p={them} size={260} sharp font={64} /></div>
            <b>{them.name}, {them.age}</b>
            <span className={online(seen) ? 'on' : ''}>{seenLabel(seen)}</span>
            <span className="ch-prof-m">{I.heart('#FF4D6D', 16)} {t.chatMatchedOn(dayLabel(them.matched_at))}</span>
            <button className="ch-prof-btn" onClick={() => { setProfile(false); input.current?.focus(); }}>{t.chatWrite}</button>
          </div>
        </div>
      )}
      {report && <ReportSheet p={them} close={() => setReport(false)} done={(m) => { setReport(false); say(m); close(); }} />}
    </div>
  );
}

function Switch({ on, onClick, disabled, label }: { on: boolean; onClick?: () => void; disabled?: boolean; label: string }) {
  return <button className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}><i /></button>;
}
