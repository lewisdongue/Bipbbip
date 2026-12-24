import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

const TEXT: Record<string, Record<string, { title: string; body: string; url: string }>> = {
  fr: {
    bip: { title: 'Quelqu’un a un crush sur toi 💗', body: 'Une personne près de toi vient de te bipper. Ouvre Bipbbip pour voir qui.', url: '/?tab=bips' },
    match: { title: 'C’est un match ! 💞', body: 'Vous avez un crush l’un sur l’autre. Ouvre Bipbbip pour découvrir qui c’est.', url: '/?tab=bips&match=1' },
    near: { title: 'Bip ! Ton crush est tout près', body: 'À moins de 50 m de toi, maintenant. Révèle qui c’est avant qu’il ou elle s’éloigne.', url: '/?alarm=1' },
    msg: { title: 'Nouveau message', body: 'Tu as un nouveau message sur Bipbbip.', url: '/?tab=bips' },
    test: { title: 'Bipbbip 💗', body: 'Les notifications sont activées. Tu sauras dès que quelqu’un a un crush sur toi.', url: '/' },
  },
  en: {
    bip: { title: 'Someone has a crush on you 💗', body: 'Someone near you just bipped you. Open Bipbbip to see who.', url: '/?tab=bips' },
    match: { title: 'It’s a match! 💞', body: 'You have a crush on each other. Open Bipbbip to find out who.', url: '/?tab=bips&match=1' },
    near: { title: 'Bip! Your crush is right nearby', body: 'Within 50 m of you, right now. Reveal who it is before they walk away.', url: '/?alarm=1' },
    msg: { title: 'New message', body: 'You have a new message on Bipbbip.', url: '/?tab=bips' },
    test: { title: 'Bipbbip 💗', body: 'Notifications are on. You will know as soon as someone has a crush on you.', url: '/' },
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const jwt = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: 'AUTH' }, 401);
    const body = await req.json().catch(() => ({}));

    const { data: cfg } = await admin.from('app_config').select('key,value').in('key', ['vapid_public', 'vapid_private']);
    const get = (k: string) => (cfg || []).find((r: { key: string }) => r.key === k)?.value as string;
    webpush.setVapidDetails('https://www.bipbbip.com', get('vapid_public'), get('vapid_private'));

    let jobs: { id?: number; to_id: string; kind: string; body_fr?: string | null }[] = [];
    if (body.action === 'test') jobs = [{ to_id: user.id, kind: 'test' }];
    else {
      const { data } = await admin.from('push_queue').select('id,to_id,kind,body_fr').eq('actor', user.id).is('sent_at', null).order('id').limit(50);
      jobs = data || [];
      if (jobs.length) await admin.from('push_queue').update({ sent_at: new Date().toISOString() }).in('id', jobs.map((j) => j.id!));
    }
    let myName = '';
    if (jobs.some((j) => j.kind === 'msg')) {
      const { data: p } = await admin.from('profiles').select('name').eq('id', user.id).maybeSingle();
      myName = (p?.name as string) || '';
    }

    let sent = 0;
    for (const j of jobs) {
      const { data: subs } = await admin.from('push_subs').select('endpoint,p256dh,auth,lang').eq('user_id', j.to_id).limit(8);
      for (const s of subs || []) {
        const lang = String(s.lang || 'fr').startsWith('fr') ? 'fr' : 'en';
        let m = TEXT[lang][j.kind] || TEXT[lang].bip;
        let tag = `bip-${j.kind}-${Date.now()}`;
        if (j.kind === 'msg') {
          m = { title: myName ? `${myName} 💬` : m.title, body: j.body_fr || m.body, url: `/?chat=${user.id}` };
          tag = `msg-${user.id}`;
        }
        const payload = JSON.stringify({ ...m, tag, kind: j.kind });
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
          sent++;
          await admin.from('push_subs').update({ last_ok: new Date().toISOString() }).eq('endpoint', s.endpoint);
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
        }
      }
    }
    return json({ ok: true, jobs: jobs.length, sent });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
