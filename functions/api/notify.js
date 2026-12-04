// Cloudflare Pages Function: POST /api/notify
// Server side of the brief event: posts the brief to the team's Google Chat space.
// The CRM gets the same brief directly from the page, through its inbound webhook (WEBHOOK_URL): nothing here talks to the CRM.
//
// GOOGLE_CHAT_WEBHOOK_URL (Pages environment variable) overrides the built-in space below.
const CHAT_URL = 'https://chat.googleapis.com/v1/spaces/AAQADzrSQYM/messages?key=AIzaSyDdI0hCZtE6vySjMm-WEfRq3CPzqKqqsHI&token=d0y5uvmSnX3v58v59mikm4xGvWrdOo00bhmxsO9CsFw';

// Plain text only: no control characters, bounded length, nothing that could open a Chat card.
const t = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[*_~`<>]/g, '').trim().slice(0, max) || '—';
const clean = v => (v === undefined || v === null) ? '' : (Array.isArray(v) ? v.join(', ') : String(v)).replace(/\s+/g, ' ').trim();
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/* ------------------------------ Google Chat messages ------------------------------ */
function briefMessage(b) {
  const l = b.lead || {}, c = l.contact || {}, u = b.utm || {};
  const tags = Array.isArray(l.tags) ? l.tags.map(x => t(x, 30)).join(', ') : '—';
  const lines = [
    '*Brief Plan 2027 rempli (page de réservation) : le client choisit son créneau*', '',
    `*Nom :* ${t(c.name || ((l.first_name || '') + ' ' + (l.last_name || '')))}`,
    `*Entreprise :* ${t(c.company)}`,
    `*Téléphone :* ${t(c.whatsapp || l.phone, 30)}`,
    `*E-mail :* ${t(c.email || l.email, 100)}`,
    `*Source :* ${t(u.utm_source || (u.gclid && 'google-ads') || (u.fbclid && 'meta') || 'direct', 40)} / ${t(u.utm_medium, 30)} · campagne ${t(u.utm_campaign, 60)}`, '',
    `*Score :* ${Number.isFinite(l.leadScore) ? l.leadScore : '—'} / 100 · ${tags}`, '',
    `*Secteur :* ${t(l.sector, 60)}`,
    `*Chiffre d’affaires :* ${t(l.revenue, 40)}`,
    `*Équipe commerciale :* ${t(l.team, 30)}`,
    `*Budget pub mensuel :* ${t(l.adbudget, 40)}`,
    `*Leads par mois :* ${t(l.leads, 30)}`,
    `*Objectif 2027 :* ${t(l.goal, 60)}`,
    `*Quand investir :* ${t(l.horizon, 30)}`,
    `*CAC connu :* ${t(l.cacknown, 20)}${l.cacvalue ? ' · CAC : ' + t(l.cacvalue, 40) : ''}`,
    `*Déjà essayé :* ${t(l.tried, 220)}`,
    `*Meilleurs clients :* ${t(l.bestclients, 220)}`,
    `*Blocage :* ${t(l.blocker, 220)}`, '',
    `*ID contact CRM :* ${(b.contact_id || b.cid) ? t(b.contact_id || b.cid, 60) : 'aucun (client trouvé par e-mail / téléphone)'}`, '',
  ];
  return lines.join('\n');
}

/* ------------------------------ handler ------------------------------ */
export async function onRequestPost({ request, env, waitUntil }) {
  // Only our own pages may call this.
  const origin = request.headers.get('Origin');
  if (origin) { try { if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false }, 403); } catch { return json({ ok: false }, 403); } }

  const raw = await request.text();
  if (raw.length > 40000) return json({ ok: false }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  if (!b || b.event !== 'brief_complete') return json({ ok: false }, 400);

  const chatUrl = (env.GOOGLE_CHAT_WEBHOOK_URL || CHAT_URL).trim();
  const work = fetch(chatUrl, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ text: briefMessage(b) }) })
    .then(r => ({ ok: r.ok, chat: r.ok }), () => ({ ok: false, chat: false }));
  if (typeof waitUntil === 'function') waitUntil(work.catch(() => {})); // finishes even if the visitor has already left the page
  const res = await work;
  return json(res, res.ok ? 200 : 502);
}
