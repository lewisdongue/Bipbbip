import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Menu, MoreHorizontal, MoreVertical, Plus } from 'lucide-react';
import { isFr } from './i18n';
import { closeInstallSheet, escapeInAppBrowser, handleInstallTap, installUrl, trackInstall, useInstallSheet, useInstallState, type InstallEnv } from './install';

/* ==========================================================================
   INSTALL SHEET — the Caakus install wall, for Bipbbip: Apple-style guide
   tailored to the exact phone + browser, with the home-screen preview.
   ========================================================================== */

const L = isFr
  ? {
      openIn: 'Ouvrir dans', toInstall: 'pour installer', tap: 'Touche', reopens: 'Bipbbip s’y rouvre avec les étapes prêtes',
      openSafari: 'Ouvre Bipbbip dans Safari', copyBelow: 'Copie le lien ci-dessous', pasteIn: 'Colle-le dans', there: 'là-bas', getApp: 'Obtenir l’appli',
      addHome: 'Ajoute Bipbbip à ton écran d’accueil', share: 'Partager', inAddress: 'dans la barre d’adresse', choose: 'Choisis', addToHome: 'Sur l’écran d’accueil', add: 'Ajouter',
      openMenu: 'Ouvre le menu', then: 'puis', inBottom: 'dans la barre du bas', atTop: 'en haut', scrollTap: 'Fais défiler et touche', topRight: 'en haut à droite',
      bottomRight: 'en bas à droite', addPageTo: 'Ajouter la page à', homeScreen: 'Écran d’accueil', install: 'Installer', installBip: 'Installer Bipbbip', atBottom: 'en bas',
      installApp: 'Installer l’appli', or: 'ou', addHomeAndroid: 'Ajouter à l’écran d’accueil',
      wallTitle: 'Continue dans l’appli Bipbbip', wallSub: 'Les bips, les matchs et l’alarme continuent dans l’appli gratuite. Ça prend 5 secondes.',
      cantAdd: 'ne peut pas ajouter d’appli à ton écran d’accueil. Un saut et tu y es.', fullScreen: 'Plein écran, s’ouvre en un geste, sans store, sans téléchargement lourd.',
      installNow: 'Installer maintenant', linkCopied: 'Lien copié', copyLink: 'Copier le lien', already: 'Déjà installée ? Ouvre Bipbbip depuis ton écran d’accueil pour continuer.',
      doneTitle: 'Bipbbip est sur ton écran d’accueil', doneSub: 'Ouvre-la depuis ton écran d’accueil : elle démarre en plein écran, comme une vraie appli.', openBip: 'Ouvrir Bipbbip', great: 'Super',
      thisApp: 'cette appli',
    }
  : {
      openIn: 'Open in', toInstall: 'to install', tap: 'Tap', reopens: 'Bipbbip reopens there with the install steps ready',
      openSafari: 'Open Bipbbip in Safari', copyBelow: 'Copy the link below', pasteIn: 'Paste it in', there: 'there', getApp: 'Get the app',
      addHome: 'Add Bipbbip to your Home Screen', share: 'Share', inAddress: 'in the address bar', choose: 'Choose', addToHome: 'Add to Home Screen', add: 'Add',
      openMenu: 'Open the menu', then: 'then', inBottom: 'in the bottom bar', atTop: 'at the top', scrollTap: 'Scroll and tap', topRight: 'at the top right',
      bottomRight: 'at the bottom right', addPageTo: 'Add page to', homeScreen: 'Home screen', install: 'Install', installBip: 'Install Bipbbip', atBottom: 'at the bottom',
      installApp: 'Install app', or: 'or', addHomeAndroid: 'Add to Home screen',
      wallTitle: 'Continue in the Bipbbip app', wallSub: 'Bips, matches and the alarm continue in the free app. It takes 5 seconds.',
      cantAdd: 'can’t add apps to your home screen. One hop and you’re there.', fullScreen: 'Full screen, opens in one tap, no app store, no download size.',
      installNow: 'Install now', linkCopied: 'Link copied', copyLink: 'Copy link', already: 'Already installed? Open Bipbbip from your home screen to continue.',
      doneTitle: 'Bipbbip is on your home screen', doneSub: 'Open it from your home screen: it starts full screen, like any app.', openBip: 'Open Bipbbip', great: 'Great',
      thisApp: 'this app',
    };

type Pointer = 'bottom-center' | 'bottom-right' | 'top-right' | null;
interface Step { icon: ReactNode; text: ReactNode }

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12" /><path d="m8 7 4-4 4 4" /><path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}
const AddGlyph = () => <span className="is-add"><Plus size={12} strokeWidth={3} /></span>;
const CheckI = () => <Check size={18} strokeWidth={2.6} />;
const b = (s: string) => <strong>{s}</strong>;

function inAppName(env: InstallEnv) {
  const n: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', snapchat: 'Snapchat', linkedin: 'LinkedIn', twitter: 'X', telegram: 'Telegram', whatsapp: 'WhatsApp', line: 'LINE', wechat: 'WeChat', google: 'Google' };
  return env.inApp ? n[env.inApp] ?? L.thisApp : '';
}

function plan(env: InstallEnv, mode: 'guide' | 'inapp'): { title: ReactNode; steps: Step[]; pointer: Pointer; openInBrowser?: boolean } {
  const target = env.os === 'ios' ? 'Safari' : env.browser === 'samsung' ? 'Samsung Internet' : 'Chrome';
  if (mode === 'inapp' || env.inApp) {
    return {
      title: <>{L.openIn} {target} {L.toInstall}</>, pointer: null, openInBrowser: true,
      steps: [{ icon: <ShareGlyph />, text: <>{L.tap} {b(`${L.openIn} ${target}`)}</> }, { icon: <AddGlyph />, text: <>{L.reopens}</> }],
    };
  }
  if (env.os === 'ios') {
    if (env.browser !== 'safari' && (env.iosMajor ?? 99) < 16) {
      return {
        title: L.openSafari, pointer: null, openInBrowser: true,
        steps: [{ icon: <Copy size={17} />, text: <>{L.copyBelow}</> }, { icon: <ShareGlyph />, text: <>{L.pasteIn} {b('Safari')}</> }, { icon: <AddGlyph />, text: <>{L.tap} {b(L.getApp)} {L.there}</> }],
      };
    }
    if (env.browser === 'chrome') {
      return {
        title: L.addHome, pointer: 'top-right',
        steps: [{ icon: <ShareGlyph />, text: <>{L.tap} {b(L.share)} {L.inAddress}</> }, { icon: <AddGlyph />, text: <>{L.choose} {b(L.addToHome)}</> }, { icon: <CheckI />, text: <>{L.tap} {b(L.add)}</> }],
      };
    }
    if (env.browser === 'firefox' || env.browser === 'edge') {
      return {
        title: L.addHome, pointer: 'bottom-right',
        steps: [
          { icon: env.browser === 'firefox' ? <Menu size={18} /> : <MoreHorizontal size={18} />, text: <>{L.openMenu} {b(env.browser === 'firefox' ? '≡' : '•••')}</> },
          { icon: <ShareGlyph />, text: <>{L.tap} {b(L.share)}</> },
          { icon: <AddGlyph />, text: <>{L.choose} {b(L.addToHome)}, {L.then} {b(L.add)}</> },
        ],
      };
    }
    if ((env.iosMajor ?? 0) >= 26 && !env.isIpad) {
      return {
        title: L.addHome, pointer: 'bottom-right',
        steps: [
          { icon: <MoreHorizontal size={18} />, text: <>{L.tap} {b('•••')} {L.inBottom}</> },
          { icon: <ShareGlyph />, text: <>{L.tap} {b(L.share)}</> },
          { icon: <AddGlyph />, text: <>{L.choose} {b(L.addToHome)}, {L.then} {b(L.add)}</> },
        ],
      };
    }
    return {
      title: L.addHome, pointer: env.isIpad ? 'top-right' : 'bottom-center',
      steps: [
        { icon: <ShareGlyph />, text: <>{L.tap} {b(L.share)} {env.isIpad ? L.atTop : L.inBottom}</> },
        { icon: <AddGlyph />, text: <>{L.scrollTap} {b(L.addToHome)}</> },
        { icon: <CheckI />, text: <>{L.tap} {b(L.add)} {L.topRight}</> },
      ],
    };
  }
  if (env.browser === 'samsung') {
    return {
      title: L.addHome, pointer: 'bottom-right',
      steps: [
        { icon: <Menu size={18} />, text: <>{L.tap} {b('≡')} {L.bottomRight}</> },
        { icon: <AddGlyph />, text: <>{L.tap} {b(L.addPageTo)} → {b(L.homeScreen)}</> },
        { icon: <CheckI />, text: <>{L.tap} {b(L.add)}</> },
      ],
    };
  }
  const edge = env.browser === 'edge';
  return {
    title: L.installBip, pointer: edge ? 'bottom-center' : 'top-right',
    steps: [
      { icon: edge ? <MoreHorizontal size={18} /> : <MoreVertical size={18} />, text: <>{L.tap} {b(edge ? '•••' : '⋮')} {edge ? L.atBottom : L.topRight}</> },
      { icon: <AddGlyph />, text: <>{L.tap} {b(L.installApp)} {L.or} {b(L.addHomeAndroid)}</> },
      { icon: <CheckI />, text: <>{L.tap} {b(L.install)}</> },
    ],
  };
}

const HS_TILES = [
  'linear-gradient(140deg,#5b6b8f,#2f3a55)', 'linear-gradient(140deg,#7a5c8a,#3d2a4f)', 'linear-gradient(140deg,#4f7f86,#24434a)', 'linear-gradient(140deg,#8a6d4f,#4a3826)',
  'linear-gradient(140deg,#4a5a7a,#232c40)', null, 'linear-gradient(140deg,#6d7a5a,#353d2a)', 'linear-gradient(140deg,#7d5966,#3e2832)',
];
function HomeScreenPreview() {
  return (
    <div aria-hidden className="is-hs">
      <div className="is-hs-grid">
        {HS_TILES.map((bg, i) =>
          bg ? (
            <div key={i} className="is-hs-cell"><span className="is-tile" style={{ background: bg }} /><span className="is-lbl" /></div>
          ) : (
            <div key={i} className="is-hs-cell is-hs-app">
              <span className="is-appbox">
                <span className="is-ring" />
                <img src="/icon-192.png" alt="" width={52} height={52} />
                <span className="is-badge">1</span>
              </span>
              <span className="is-name">Bipbbip</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export default function InstallSheet() {
  const { open, mode, env, locked } = useInstallSheet();
  const { canPrompt } = useInstallState();
  const [copied, setCopied] = useState(false);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const t = window.setTimeout(() => primaryRef.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open || !env) return null;
  const dismiss = () => { if (locked && mode !== 'installed') return; closeInstallSheet(); };
  const copy = async () => {
    const url = installUrl();
    try { await navigator.clipboard.writeText(url); } catch {
      const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true);
  };

  if (mode === 'installed') {
    return (
      <div className="is-scrim" onClick={locked ? undefined : dismiss}>
        <div role="dialog" aria-modal="true" className="is-sheet is-center" onClick={(e) => e.stopPropagation()}>
          <div className="is-done"><Check size={32} strokeWidth={2.8} /></div>
          <h2 className="is-h2">{L.doneTitle}</h2>
          <p className="is-p">{L.doneSub}</p>
          {env.os === 'android' && <HomeScreenPreview />}
          {env.os === 'android' ? (
            <button ref={primaryRef} type="button" className="is-primary" onClick={() => {
              trackInstall('installed_open_app', {});
              const host = location.host;
              window.location.href = `intent://${host}/?source=pwa#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(location.origin + '/')};end`;
            }}>{L.openBip}</button>
          ) : (
            <button ref={primaryRef} type="button" className="is-primary" onClick={dismiss}>{L.great}</button>
          )}
          {locked && <p className="is-foot">{L.already}</p>}
        </div>
      </div>
    );
  }

  const p = plan(env, mode === 'inapp' ? 'inapp' : 'guide');
  const showInstallNow = canPrompt && !env.inApp;
  const wallLook = locked && !p.openInBrowser;
  const androidOther = env.os === 'android' && !env.inApp && env.browser !== 'chrome';

  return (
    <div className="is-scrim" onClick={dismiss}>
      {p.pointer && (
        <div aria-hidden className={`is-pointer is-${p.pointer}`} data-dir={p.pointer.startsWith('top') ? 'up' : 'down'}>
          <span>{p.pointer.startsWith('top') ? <ArrowUp size={24} strokeWidth={2.6} /> : <ArrowDown size={24} strokeWidth={2.6} />}</span>
        </div>
      )}
      <div role="dialog" aria-modal="true" className={`is-sheet${p.pointer?.startsWith('bottom') ? ' is-lift' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div aria-hidden className="is-grab" />
        {wallLook && <HomeScreenPreview />}
        <div className="is-head">
          {!wallLook && <span className="is-appicon"><img src="/icon-192.png" alt="" width={60} height={60} /></span>}
          <div style={{ minWidth: 0 }}>
            <h2 className="is-title">{wallLook ? L.wallTitle : p.title}</h2>
            <p className="is-sub">{wallLook ? L.wallSub : p.openInBrowser && env.inApp ? <>{inAppName(env)} {L.cantAdd}</> : L.fullScreen}</p>
          </div>
        </div>

        {showInstallNow && (
          <button ref={primaryRef} type="button" className="is-primary is-big" onClick={() => void handleInstallTap('sheet')}>
            <ArrowDown size={20} strokeWidth={2.6} />{L.installNow}
          </button>
        )}
        {locked && !showInstallNow && !p.openInBrowser && !androidOther && (
          <button type="button" className="is-primary is-big" onClick={() => {
            trackInstall('app_wall_button', { os: env.os });
            if (env.os !== 'ios') void handleInstallTap('wall');
            const steps = Array.from(document.querySelectorAll<HTMLElement>('.is-step'));
            steps[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            steps.forEach((n, i) => { n.classList.remove('is-hint'); void n.offsetWidth; n.style.animationDelay = `${i * 0.35}s`; n.classList.add('is-hint'); });
          }}>
            <ArrowDown size={20} strokeWidth={2.6} />{L.installNow}
          </button>
        )}
        {locked && !showInstallNow && androidOther && (
          <button type="button" className="is-primary is-big" onClick={() => escapeInAppBrowser({ ...env, browser: 'chrome' })}>{L.installNow}</button>
        )}

        {p.steps.length > 0 && !showInstallNow && (
          <ol className="is-steps" style={{ ['--n' as string]: String(p.steps.length) }}>
            {p.steps.map((s, i) => (
              <li key={i} className="is-step" style={{ ['--i' as string]: String(i) }}>
                <span className="is-num">{i + 1}</span>
                <span className="is-ic">{s.icon}</span>
                <span className="is-tx">{s.text}</span>
              </li>
            ))}
          </ol>
        )}

        {p.openInBrowser && (
          <div className="is-col">
            <button ref={showInstallNow ? undefined : primaryRef} type="button" className="is-primary" onClick={() => escapeInAppBrowser(env)}>
              <ExternalLink size={16} /><span>{L.openIn} {env.os === 'ios' ? 'Safari' : env.browser === 'samsung' ? 'Samsung Internet' : 'Chrome'}</span>
            </button>
            <button type="button" className="is-glass" onClick={copy}>{copied ? <Check size={16} strokeWidth={2.8} /> : <Copy size={16} />}{copied ? L.linkCopied : L.copyLink}</button>
          </div>
        )}
        {locked && <p className="is-foot">{L.already}</p>}
      </div>
    </div>
  );
}
