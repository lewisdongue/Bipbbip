import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, PACKS } from './supabase';
import { t, fmt } from './i18n';

type Near = { id: string; name: string; age: number; color: string; distance_m: number; bipped_by_me: boolean; minutes_ago: number };
type Rev = { id: string; name: string; age: number; color: string; mutual: boolean };
type Status = { credits: number; bipped_me: number; close_admirers: number; has_profile: boolean };
type Tab = 'radar' | 'bips' | 'recharge' | 'profile';

const Logo = () => <span className="logo">Bip<i>bb</i>ip</span>;
const initial = (n: string) => (n || '?').trim().charAt(0).toUpperCase();
const errMsg = (e: unknown) => {
  const m = String((e as { message?: string })?.message || e);
  if (m.includes('NOT_ENOUGH_CREDITS')) return t.notEnough;
  return t.error;
};

function beep() {
  try {
    const A = (window as unknown as { AudioContext: typeof AudioContext; webkitAudioContext: typeof AudioContext });
    const ctx = new (A.AudioContext || A.webkitAudioContext)();
    [0, 0.22, 0.6, 0.82].forEach((s) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 1320; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + s);
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + s + 0.16);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + s); o.stop(ctx.currentTime + s + 0.18);
    });
  } catch { /* no audio */ }
  navigator.vibrate?.([200, 100, 200, 400, 200, 100, 200]);
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return (
    <div className="desk">
      <Landing />
      <div className="phone">
        {session === undefined ? <div className="scroll"><div className="spin" style={{ marginTop: 200 }} /></div>
          : session ? <Main /> : <Auth />}
      </div>
    </div>
  );
}

function Landing() {
  return (
    <div className="land">
      <Logo />
      <h1>{t.tagline}</h1>
      <p>{t.pitch}</p>
      <div className="feat">
        <div><b>{t.radar}</b><span>{t.peopleNear(12)}</span></div>
        <div><b>{t.bip}</b><span>{t.match}</span></div>
        <div><b>{t.recharge}</b><span>MTN MoMo · Orange Money · 100 FCFA</span></div>
      </div>
    </div>
  );
}

function Auth() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: location.origin } });
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  };
  const verify = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setErr(error.message);
  };
  return (
    <div className="scroll">
      <div className="hero">
        <Logo />
        <h1>{t.tagline}</h1>
        <p>{t.pitch}</p>
        <div className="gift">{t.welcome}</div>
      </div>
      {!sent ? (
        <>
          <div className="field"><label>{t.emailLabel}</label>
            <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nom@gmail.com" /></div>
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy || !/.+@.+\..+/.test(email)} onClick={send}>{t.sendCode}</button>
        </>
      ) : (
        <>
          <p className="note" style={{ marginBottom: 14 }}>{t.codeSent} <b>{email}</b></p>
          <div className="field"><label>{t.codeLabel}</label>
            <input className="input" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="123456" style={{ letterSpacing: 6, textAlign: 'center', fontSize: 22 }} /></div>
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy || code.length < 6} onClick={verify}>{t.verify}</button>
          <button className="link" onClick={() => { setSent(false); setCode(''); }}>{t.changeEmail}</button>
        </>
      )}
      <p className="note">{t.adultsOnly}</p>
    </div>
  );
}

function Main() {
  const [status, setStatus] = useState<Status | null>(null);
  const [tab, setTab] = useState<Tab>('radar');
  const [near, setNear] = useState<Near[]>([]);
  const [loc, setLoc] = useState<'ask' | 'on' | 'denied'>('ask');
  const [toast, setToast] = useState('');
  const [alarm, setAlarm] = useState(false);
  const alarmShown = useRef(0);
  const lastSent = useRef(0);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2600); };
  const refresh = useCallback(async () => {
    const { data } = await supabase.rpc('my_status');
    if (data) {
      setStatus(data as Status);
      const s = data as Status;
      if (s.close_admirers > 0 && s.close_admirers > alarmShown.current) { alarmShown.current = s.close_admirers; setAlarm(true); beep(); }
      if (s.close_admirers === 0) alarmShown.current = 0;
    }
  }, []);
  const loadNear = useCallback(async () => {
    const { data } = await supabase.rpc('nearby', { p_radius: 300 });
    if (data) setNear(data as Near[]);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const startLoc = useCallback(() => {
    if (!navigator.geolocation) { setLoc('denied'); return; }
    navigator.geolocation.watchPosition(async (p) => {
      setLoc('on');
      if (Date.now() - lastSent.current < 15000) return;
      lastSent.current = Date.now();
      await supabase.rpc('update_location', { p_lat: p.coords.latitude, p_lng: p.coords.longitude });
      loadNear(); refresh();
    }, () => setLoc('denied'), { enableHighAccuracy: true, maximumAge: 10000 });
  }, [loadNear, refresh]);

  useEffect(() => {
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((r) => { if (r.state === 'granted') startLoc(); }).catch(() => {});
  }, [startLoc]);
  useEffect(() => {
    const id = setInterval(() => { refresh(); if (loc === 'on') loadNear(); }, 20000);
    return () => clearInterval(id);
  }, [loc, refresh, loadNear]);

  if (!status) return <div className="scroll"><div className="spin" style={{ marginTop: 200 }} /></div>;
  if (!status.has_profile) return <Onboard done={refresh} />;

  const credits = status.credits;
  const setCredits = (c: number) => setStatus((s) => (s ? { ...s, credits: c } : s));

  return (
    <>
      <div className="scroll">
        <div className="top">
          <Logo />
          <button className="pill" onClick={() => setTab('recharge')}><span className="dot" />{fmt(credits)} {t.credits}</button>
        </div>
        {tab === 'radar' && <Radar near={near} loc={loc} startLoc={startLoc} status={status} setCredits={setCredits} say={say} reload={loadNear} goBips={() => setTab('bips')} />}
        {tab === 'bips' && <Bips status={status} refresh={refresh} say={say} setCredits={setCredits} goRecharge={() => setTab('recharge')} />}
        {tab === 'recharge' && <Recharge credits={credits} refresh={refresh} say={say} />}
        {tab === 'profile' && <Profile />}
      </div>
      <nav className="tabs">
        {(['radar', 'bips', 'recharge', 'profile'] as Tab[]).map((k) => (
          <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
            <Icon k={k} />{t[k]}
            {k === 'bips' && status.bipped_me > 0 && <span className="badge">{status.bipped_me}</span>}
          </button>
        ))}
      </nav>
      {alarm && <Alarm n={status.close_admirers} credits={credits} close={() => setAlarm(false)} after={(c) => { setCredits(c); setAlarm(false); setTab('bips'); refresh(); }} say={say} />}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

function Icon({ k }: { k: Tab }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24' };
  if (k === 'radar') return <svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /></svg>;
  if (k === 'bips') return <svg {...p}><path d="M12 21s-7-4.5-9.3-9A5.2 5.2 0 0 1 12 6.6 5.2 5.2 0 0 1 21.3 12C19 16.5 12 21 12 21z" /></svg>;
  if (k === 'recharge') return <svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
  return <svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
}

function Onboard({ done }: { done: () => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [g, setG] = useState('');
  const [lf, setLf] = useState('all');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const a = Number(age);
  const ok = name.trim().length > 0 && a >= 18 && a <= 99 && g;
  const save = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('save_profile', { p_name: name.trim(), p_age: a, p_gender: g, p_looking: lf });
    setBusy(false);
    if (error) setErr(t.error); else done();
  };
  return (
    <div className="scroll">
      <div className="top"><Logo /></div>
      <h2 style={{ fontSize: 28, margin: '14px 0 22px' }}>{t.profileTitle}</h2>
      <div className="field"><label>{t.name}</label><input className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label>{t.age}</label><input className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 2))} /></div>
      {age.length === 2 && a < 18 && <div className="err">{t.adultsOnly}</div>}
      <div className="field"><label>{t.iam}</label>
        <div className="seg">{([['f', t.woman], ['m', t.man], ['o', t.other]] as const).map(([k, l]) => <button key={k} className={g === k ? 'on' : ''} onClick={() => setG(k)}>{l}</button>)}</div></div>
      <div className="field"><label>{t.lookingFor}</label>
        <div className="seg">{([['f', t.women], ['m', t.men], ['all', t.all]] as const).map(([k, l]) => <button key={k} className={lf === k ? 'on' : ''} onClick={() => setLf(k)}>{l}</button>)}</div></div>
      {err && <div className="err">{err}</div>}
      <div style={{ height: 10 }} />
      <button className="btn" disabled={!ok || busy} onClick={save}>{t.start}</button>
      <p className="note">{t.privacy}</p>
    </div>
  );
}

function Radar({ near, loc, startLoc, status, setCredits, say, reload, goBips }: {
  near: Near[]; loc: string; startLoc: () => void; status: Status; setCredits: (c: number) => void; say: (m: string) => void; reload: () => void; goBips: () => void;
}) {
  const [busy, setBusy] = useState('');
  const bip = async (p: Near) => {
    setBusy(p.id);
    const { data, error } = await supabase.rpc('send_bip', { p_to: p.id });
    setBusy('');
    if (error) { say(errMsg(error)); return; }
    const r = data as { credits: number; mutual: boolean };
    setCredits(r.credits);
    say(r.mutual ? t.match : `${t.bipped} ✓`);
    if (r.mutual) navigator.vibrate?.([100, 60, 100]);
    reload();
  };
  if (loc !== 'on') return (
    <>
      <div className="radar"><div className="ring r1" /><div className="ring r2" /><div className="ring r3" /><div className="sweep" /><div className="me">{t.you}</div></div>
      <p className="sub">{t.locNeeded}</p>
      <button className="btn" onClick={startLoc}>{t.allowLoc}</button>
    </>
  );
  return (
    <>
      <div className="radar">
        <div className="ring r1" /><div className="ring r2" /><div className="ring r3" /><div className="sweep" />
        {near.slice(0, 12).map((p, i) => {
          const ang = (i * 137.5 * Math.PI) / 180 + (p.id.charCodeAt(0) % 10) / 3;
          const r = 18 + Math.min(1, p.distance_m / 300) * 30;
          return <div key={p.id} className={'blip' + (p.bipped_by_me ? ' b' : '')} style={{ background: p.color, left: `${50 + r * Math.cos(ang)}%`, top: `${50 + r * Math.sin(ang)}%` }}>{initial(p.name)}</div>;
        })}
        <div className="me">{t.you}</div>
      </div>
      <p className="sub">{t.peopleNear(near.length)}</p>
      {status.bipped_me > 0 && (
        <div className="banner"><div className="t">{t.bippedYou(status.bipped_me)}</div><button className="btn" onClick={goBips}>{t.seeWho}</button></div>
      )}
      <div className="sec"><h3>{t.closest}</h3></div>
      {near.length === 0 && <div className="empty">{t.noOne}</div>}
      {near.map((p) => (
        <div className="row" key={p.id}>
          <div className="av" style={{ background: p.color }}>{initial(p.name)}</div>
          <div className="info"><b>{p.name}, {p.age}</b><span>{t.away(p.distance_m)} · {p.minutes_ago < 3 ? t.online : t.minAgo(p.minutes_ago)}</span></div>
          <button className={'bipbtn' + (p.bipped_by_me ? ' done' : '')} disabled={p.bipped_by_me || busy === p.id} onClick={() => bip(p)}>{p.bipped_by_me ? t.bipped : `${t.bip} · 50`}</button>
        </div>
      ))}
    </>
  );
}

function Bips({ status, refresh, say, setCredits, goRecharge }: { status: Status; refresh: () => void; say: (m: string) => void; setCredits: (c: number) => void; goRecharge: () => void }) {
  const [list, setList] = useState<Rev[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const { data } = await supabase.rpc('my_revealed'); if (data) setList(data as Rev[]); }, []);
  useEffect(() => { load(); }, [load]);
  const reveal = async () => {
    if (status.credits < 20) { say(t.notEnough); goRecharge(); return; }
    setBusy(true);
    const { error } = await supabase.rpc('reveal_bippers', { p_close_only: false });
    setBusy(false);
    if (error) { say(errMsg(error)); return; }
    setCredits(status.credits - 20); load(); refresh();
  };
  const bipBack = async (p: Rev) => {
    const { data, error } = await supabase.rpc('send_bip', { p_to: p.id });
    if (error) { say(errMsg(error)); return; }
    setCredits((data as { credits: number }).credits); say(t.match); navigator.vibrate?.([100, 60, 100]); load();
  };
  const block = async (p: Rev) => { await supabase.rpc('block_user', { p_id: p.id }); say(t.blocked); load(); };
  return (
    <>
      <h2 style={{ fontSize: 26, margin: '6px 0 16px' }}>{t.whoBipped}</h2>
      {status.bipped_me > 0 && (
        <div className="banner"><div className="t">{t.bippedYou(status.bipped_me)}</div><button className="btn" disabled={busy} onClick={reveal}>{t.seeWho}</button></div>
      )}
      {list.length === 0 && status.bipped_me === 0 && <div className="empty">{t.nobodyYet}</div>}
      {list.map((p) => (
        <div className="row" key={p.id}>
          <div className="av" style={{ background: p.color }}>{initial(p.name)}</div>
          <div className="info"><b>{p.name}, {p.age}</b><span>{p.mutual ? t.mutual : ''}</span></div>
          {p.mutual ? <button className="bipbtn done" onClick={() => block(p)}>{t.block}</button>
            : <button className="bipbtn" onClick={() => bipBack(p)}>{t.bipBack}</button>}
        </div>
      ))}
    </>
  );
}

function Recharge({ credits, refresh, say }: { credits: number; refresh: () => void; say: (m: string) => void }) {
  const [amt, setAmt] = useState(1000);
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'pick' | 'wait'>('pick');
  const [ussd, setUssd] = useState('');
  const [busy, setBusy] = useState(false);
  const max = 2000;
  const pct = Math.min(1, credits / max);
  const R = 92, C = 2 * Math.PI * R;
  const digits = phone.replace(/\D/g, '');
  const op = /^(237)?6(5[5-9]|9|8[5-9])/.test(digits) ? 'orange' : /^(237)?6(7|8[0-4]|5[0-4])/.test(digits) ? 'mtn' : '';

  const pay = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('topup', { body: { action: 'start', amount: amt, phone: digits } });
    setBusy(false);
    if (error || !data?.topup) { say(t.payFailed); return; }
    setUssd(data.ussd || ''); setStep('wait');
    const id = data.topup as string;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const { data: s } = await supabase.functions.invoke('topup', { body: { action: 'status', topup: id } });
      if (s?.status === 'success') { setStep('pick'); refresh(); say(t.paid(s.credits)); navigator.vibrate?.(120); return; }
      if (s?.status === 'failed') { setStep('pick'); say(t.payFailed); return; }
    }
    setStep('pick'); refresh();
  };

  return (
    <>
      <div className="gauge">
        <svg viewBox="0 0 220 220">
          <circle cx="110" cy="110" r={R} stroke="#24242C" strokeWidth="18" fill="none" />
          <circle cx="110" cy="110" r={R} stroke="url(#gg)" strokeWidth="18" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s' }} />
          <defs><linearGradient id="gg"><stop offset="0" stopColor="#FFC53D" /><stop offset="1" stopColor="#FF4D6D" /></linearGradient></defs>
        </svg>
        <div className="c"><span>{t.energy}</span><b>{fmt(credits)}</b><span>{t.approxBips(Math.floor(credits / 50))}</span></div>
      </div>
      <div className="sec" style={{ marginTop: 14 }}><h3>{t.chooseAmount}</h3></div>
      <div className="packs">
        {PACKS.map(([a, c]) => (
          <button key={a} className={'pack' + (amt === a ? ' on' : '')} onClick={() => setAmt(a)}>
            {c > a && <span className="bonus">+{Math.round((c / a - 1) * 100)}%</span>}
            <b>{fmt(a)} F</b><span>{fmt(c)} {t.credits}</span>
          </button>
        ))}
      </div>
      <div className="sec"><h3>{t.payWith}</h3></div>
      <div className="ops">
        <div className="op" style={{ background: op === 'mtn' ? '#FFCC00' : '#2A2716', color: op === 'mtn' ? '#111' : '#FFCC00' }}>MTN MoMo</div>
        <div className="op" style={{ background: op === 'orange' ? '#FF7900' : '#2B1D12', color: op === 'orange' ? '#111' : '#FF7900' }}>Orange Money</div>
      </div>
      <div className="field"><label>{t.phone}</label>
        <input className="input" inputMode="tel" placeholder="6XX XX XX XX" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 16))} /></div>
      <button className="btn" disabled={busy || !op} onClick={pay}>{t.pay(fmt(amt))}</button>
      <div className="prices">
        <div><span>{t.priceBip}</span><b>50</b></div>
        <div><span>{t.priceSee}</span><b>20</b></div>
        <div><span>{t.priceReveal}</span><b>40</b></div>
      </div>
      {step === 'wait' && (
        <div className="sheet"><div>
          <div className="spin" />
          <h3 style={{ textAlign: 'center' }}>{t.waiting}</h3>
          <p style={{ textAlign: 'center' }}>{t.confirmOnPhone}{ussd ? <><br />{t.dialHint(ussd)}</> : null}</p>
        </div></div>
      )}
    </>
  );
}

function Alarm({ n, credits, close, after, say }: { n: number; credits: number; close: () => void; after: (c: number) => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const reveal = async () => {
    if (credits < 40) { say(t.notEnough); return; }
    setBusy(true);
    const { error } = await supabase.rpc('reveal_bippers', { p_close_only: true });
    setBusy(false);
    if (error) { say(errMsg(error)); return; }
    after(credits - 40);
  };
  return (
    <div className="overlay alarm">
      <Logo />
      <div className="bell"><div>{n}</div></div>
      <h2>{t.alarmTitle}</h2>
      <p>{t.alarmText}</p>
      <div className="act">
        <span className="cr">{t.remaining(credits)}</span>
        <button className="btn white" disabled={busy} onClick={reveal}>{t.reveal}</button>
        <button className="link" style={{ color: '#FFE3E8' }} onClick={close}>{t.later}</button>
      </div>
    </div>
  );
}

function Profile() {
  const [p, setP] = useState<{ name: string; age: number; color: string; visible: boolean } | null>(null);
  const [email, setEmail] = useState('');
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      setEmail(data.user?.email || '');
      const { data: pr } = await supabase.from('profiles').select('name,age,color,visible').eq('id', data.user!.id).single();
      if (pr) setP(pr);
    });
  }, []);
  const toggle = async () => {
    if (!p) return;
    const { data } = await supabase.auth.getUser();
    await supabase.from('profiles').update({ visible: !p.visible }).eq('id', data.user!.id);
    setP({ ...p, visible: !p.visible });
  };
  const ios = /iphone|ipad/i.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone;
  if (!p) return <div className="spin" />;
  return (
    <>
      <div style={{ textAlign: 'center', margin: '10px 0 24px' }}>
        <div className="av" style={{ background: p.color, width: 88, height: 88, fontSize: 34, margin: '0 auto 12px' }}>{initial(p.name)}</div>
        <h2 style={{ fontSize: 24 }}>{p.name}, {p.age}</h2>
        <div style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>{email}</div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b style={{ fontSize: 15 }}>{t.visible}</b>
        <button className={'bipbtn' + (p.visible ? '' : ' done')} onClick={toggle}>{p.visible ? 'ON' : 'OFF'}</button>
      </div>
      {ios && <div className="empty" style={{ marginBottom: 10 }}>{t.installIos}</div>}
      <p className="note" style={{ marginBottom: 20 }}>{t.privacy}</p>
      <button className="btn ghost" onClick={() => supabase.auth.signOut()}>{t.logout}</button>
    </>
  );
}
