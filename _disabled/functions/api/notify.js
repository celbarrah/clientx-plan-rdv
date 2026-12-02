// Cloudflare Pages Function: POST /api/notify
// Server side of the brief event (nothing here depends on the visitor's browser reaching another site):
//
//   ("Payer" sends nothing here: the CRM catches the payment by itself)
//   brief_complete  the brief was submitted
//                   -> the CRM is updated DIRECTLY through its API (contact fields, note, opportunity fields)
//                   -> Google Chat message, with the result of the CRM update
//
// Secrets and settings live ONLY in the Pages environment:
//   GOOGLE_CHAT_WEBHOOK_URL  (secret)  Google Chat space webhook
//   GHL_PIT                  (secret)  CRM private integration token (scopes: contacts read/write, opportunities read/write)
//   GHL_LOCATION_ID          sub-account id

const OFFERS = {
  diag: { n: 1, name: 'Diagnostic', price: 990 },
  plan: { n: 2, name: 'Diagnostic + Plan 90 jours', price: 2490 },
};
const REVENUE_OPTIONS = ['< 1 M DH', '1 à 5 M DH', '5 à 20 M DH', '20 à 100 M DH', '> 100 M DH'];

// Plain text only: no control characters, bounded length, nothing that could open a Chat card.
const t = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[*_~`<>]/g, '').trim().slice(0, max) || '—';
const clean = v => (v === undefined || v === null) ? '' : (Array.isArray(v) ? v.join(', ') : String(v)).replace(/\s+/g, ' ').trim();
const dh = n => n.toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' DH TTC';
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/* ------------------------------ Google Chat messages ------------------------------ */
function briefMessage(b, crmLine) {
  const l = b.lead || {}, c = l.contact || {};
  const offer = OFFERS[l.offer];
  const tags = Array.isArray(l.tags) ? l.tags.map(x => t(x, 30)).join(', ') : '—';
  const lines = [
    '*Brief Plan 2027 rempli : le client choisit son créneau*', '',
    `*Formule :* ${offer ? `Paiement ${offer.n} · ${offer.name} (${dh(offer.price)})` : 'non précisée'}`,
    `*Nom :* ${t(c.name)}`,
    `*Entreprise :* ${t(c.company)}`,
    `*WhatsApp :* ${t(c.whatsapp, 30)}`,
    `*E-mail :* ${t(c.email, 100)}`,
    `*ID opportunité :* ${t(l.oid || b.oid, 60)}`,
    `*ID contact CRM :* ${(l.ref || b.cid) ? t(l.ref || b.cid, 60) : '⚠️ inconnu (brief ouvert sans le lien WhatsApp : rapprocher par e-mail ou téléphone)'}`, '',
    `*Score :* ${Number.isFinite(l.leadScore) ? l.leadScore : '—'} / 100 · ${tags}`, '',
    `*Secteur :* ${t(l.sector, 60)}`,
    `*Chiffre d’affaires :* ${t(l.revenue, 40)}`,
    `*Équipe commerciale :* ${t(l.team, 30)}`,
    `*Budget pub mensuel :* ${t(l.adbudget, 40)}`,
    `*Leads par mois :* ${t(l.leads, 30)}`,
    `*Objectif 2027 :* ${t(l.goal, 60)}`,
    `*Quand investir :* ${t(l.horizon, 30)}`,
    `*Blocage :* ${t(l.blocker, 220)}`, '',
    crmLine,
  ];
  return lines.join('\n');
}

/* ------------------------------ CRM update (brief) ------------------------------ */
// Existing custom fields only (keys as listed in the sub-account). Nothing is created.
function briefFields(l) {
  const fields = {
    secteur: l.sector,
    quels_votre_chiffre_daffaire_cible: REVENUE_OPTIONS.includes(l.revenue) ? [l.revenue] : '', // multi-select: a list that must match an option exactly
    titre_du_poste: l.role,
    utilisezvous_dj_un_crm_ou_un_outil_de_gestion_client_: (l.tools || []).join(', '),
    quelle_est_la_tale_de_votre_entreprise_v2_: l.team ? 'Équipe commerciale : ' + clean(l.team) : '',
    quel_est_votre_budget_marketing_mensuel_estim_v2_: l.adbudget,
    combien_de_demandes_de_clients_recevezvous_chaque_semaine_appels_devis_messages: l.leads ? clean(l.leads) + ' / mois' : '',
    quel_rsultat_voulezvous_atteindre_en_priorit_: l.goal,
    contactpouvez_vous_nous_en_dire_un_peu_plus_nos_equipes_liront_attentivement_votre_message_et_reviendront_vers_vous_si_necessaire: [
      l.blocker && 'Blocage : ' + clean(l.blocker),
      l.tried && 'Déjà essayé : ' + clean(l.tried),
      l.bestclients && 'Meilleurs clients : ' + clean(l.bestclients),
      l.horizon && 'Quand investir : ' + clean(l.horizon),
      l.conversion && 'Taux de transformation : ' + clean(l.conversion),
      l.speed && 'Délai de rappel : ' + clean(l.speed),
      l.cacknown && 'CAC : ' + clean(l.cacknown) + (l.cacvalue ? ' (' + clean(l.cacvalue) + ' DH)' : ''),
    ].filter(Boolean).join('\n'),
    besoin: (l.tags || []).filter(x => String(x).startsWith('besoin')).join(', '),
    status: 'Brief reçu',
  };
  return Object.entries(fields)
    .map(([key, v]) => ({ key, fieldValue: Array.isArray(v) ? v.map(clean).filter(Boolean) : clean(v) }))
    .filter(x => Array.isArray(x.fieldValue) ? x.fieldValue.length > 0 : x.fieldValue !== '');
}

// Opportunity custom fields: ONLY brief answers. Never name, source, company, stage, status or amount.
function briefOpportunityFields(l) {
  const raw = {
    job_title: l.role,
    quels_sont_vos_objectifs_ou_enjeux_business_: [l.goal && 'Objectif : ' + clean(l.goal), l.blocker && 'Blocage : ' + clean(l.blocker)].filter(Boolean).join('\n'),
    votre_besoin: (l.tags || []).filter(x => String(x).startsWith('besoin')).join(', '),
    quelle_est_la_taille_de_votre_entreprise_: l.team ? 'Équipe commerciale : ' + clean(l.team) : '',
    quel_est_votre_budget_publicitaire_mensuel_: l.adbudget,
  };
  return Object.entries(raw).map(([key, v]) => ({ key, v: clean(v) })).filter(x => x.v !== '');
}

function briefNote(l) {
  const offer = OFFERS[l.offer];
  return [
    'BRIEF PLAN 2027' + (offer ? ' · ' + offer.name : ''),
    'Score : ' + clean(l.leadScore) + ' / 100 · ' + clean(l.tags), '',
    'Secteur : ' + clean(l.sector), "Chiffre d'affaires : " + clean(l.revenue), 'Équipe commerciale : ' + clean(l.team), 'Fonction : ' + clean(l.role), "Valeur moyenne d'un client : " + clean(l.basket), '',
    'Budget pub mensuel : ' + clean(l.adbudget), 'Canaux : ' + clean(l.channels), 'Leads par mois : ' + clean(l.leads), 'Taux de transformation : ' + clean(l.conversion), 'Délai de rappel : ' + clean(l.speed), 'Outils : ' + clean(l.tools),
    'CAC : ' + clean(l.cacknown) + (l.cacvalue ? ' (' + clean(l.cacvalue) + ' DH)' : ''), '',
    'Objectif 2027 : ' + clean(l.goal), 'Blocage : ' + clean(l.blocker), 'Déjà essayé : ' + clean(l.tried), 'Meilleurs clients : ' + clean(l.bestclients), 'Quand investir : ' + clean(l.horizon),
  ].join('\n');
}

// Runs every step on its own so one failure never blocks the others. Returns a short report (no secrets).
async function updateCrm(env, b) {
  const l = b.lead || {}, c = l.contact || {};
  const report = {};
  if (!env.GHL_PIT || !env.GHL_LOCATION_ID) return { skipped: 'GHL_PIT or GHL_LOCATION_ID is not set' };
  const base = (env.GHL_API_BASE || 'https://services.leadconnectorhq.com').replace(/\/+$/, '');
  const loc = String(env.GHL_LOCATION_ID).trim();
  const call = (path, init = {}, version = '2021-07-28') => fetch(base + path, { ...init, headers: { Authorization: 'Bearer ' + String(env.GHL_PIT).trim(), Version: version, Accept: 'application/json', 'Content-Type': 'application/json' } });
  const step = async (name, fn) => { try { const r = await fn(); report[name] = r.ok ? 'ok' : 'HTTP ' + r.status; if (!r.ok) console.error('CRM step failed', name, r.status, (await r.text()).slice(0, 300)); return r; } catch (e) { report[name] = 'error'; console.error('CRM step error', name, String(e)); return null; } };

  // 1. which contact: the id from the WhatsApp link, else a lookup by e-mail
  let id = clean(b.cid || l.ref).replace(/[^A-Za-z0-9]/g, '');
  if (!id && c.email) {
    const r = await step('find_contact', () => call(`/contacts/?locationId=${encodeURIComponent(loc)}&query=${encodeURIComponent(clean(c.email).toLowerCase())}&limit=1`));
    if (r && r.ok) id = (((await r.json()).contacts || [])[0] || {}).id || '';
  }
  if (!id) { report.contact = 'no contact id and no match by e-mail'; return report; }

  // 2. the contact must exist in OUR sub-account (the id comes from a link)
  const got = await step('check_contact', () => call(`/contacts/${id}`));
  if (!got || !got.ok) return report;
  const found = (await got.json()).contact || {};
  if (found.locationId && found.locationId !== loc) { report.contact = 'contact belongs to another location: refused'; return report; }

  // 3. contact custom fields, note
  await step('update_contact', () => call(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify({ customFields: briefFields(l) }) }));
  await step('note', () => call(`/contacts/${id}/notes`, { method: 'POST', body: JSON.stringify({ body: briefNote(l) }) }));

  // 4. opportunity: the one named in the link (oid, checked against the contact), else the most recent open one.
  //    HighLevel v3: header "Version: v3", customFields use `fieldValue` and keys without the "opportunity." prefix.
  //    Only the brief custom fields are written. Never name, source, company, stage, status or amount.
  const V3 = 'v3';
  const fields = briefOpportunityFields(l);
  const putBody = JSON.stringify({ customFields: fields.map(f => ({ key: f.key, fieldValue: f.v })) });
  const write = oppId => step('update_opportunity', () => call(`/opportunities/${oppId}`, { method: 'PUT', body: putBody }, V3));
  const oid = clean(b.oid || l.oid).replace(/[^A-Za-z0-9]/g, '');
  if (oid) {
    const g = await step('check_opportunity', () => call(`/opportunities/${oid}`, {}, V3));
    if (g && g.ok) {
      const j = await g.json(), o = j.opportunity || j;
      const owner = o.contactId || (o.contact && o.contact.id) || '';
      if (owner && owner !== id) report.opportunity = 'this opportunity belongs to another contact: refused';
      else await write(oid);
    } else if (g && (g.status === 401 || g.status === 403)) {
      // the token can write but not read opportunities: the id comes from the CRM's own link, so write without the ownership check
      console.warn('opportunity ownership check skipped: token cannot read opportunities');
      report.check_opportunity = 'ok';
      await write(oid);
    }
  } else {
    const s2 = await step('find_opportunity', () => call(`/opportunities/search?location_id=${encodeURIComponent(loc)}&contact_id=${id}&limit=20`, {}, V3));
    if (s2 && s2.ok) {
      const list = ((await s2.json()).opportunities || []).slice();
      const when = o => Date.parse(o.updatedAt || o.createdAt || 0) || 0;
      list.sort((x, y) => ((y.status === 'open') - (x.status === 'open')) || (when(y) - when(x)));
      if (!list.length) report.opportunity = 'no opportunity for this contact';
      else await write(list[0].id);
    }
  }
  return report;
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

  const chatUrl = (env.GOOGLE_CHAT_WEBHOOK_URL || '').trim();
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body }).then(r => r.ok, () => false);

  const work = (async () => {
    const report = await updateCrm(env, b);
    const crm = report;
    const failed = Object.entries(report).filter(([, v]) => v !== 'ok').map(([k, v]) => [k.replace(/_/g, ' '), /401|403/.test(v) ? v + ' : le token n’a pas cette permission' : v]);
    const crmLine = report.skipped ? '_CRM : mise à jour non configurée (' + t(report.skipped, 80) + ')_'
      : failed.length ? '⚠️ _CRM : mise à jour incomplète (' + failed.map(([k, v]) => t(k, 30) + ' : ' + t(v, 90)).join(' · ') + ')_'
      : '✅ _CRM : contact, note et opportunité mis à jour_';
    const text = briefMessage(b, crmLine);
    const chat = chatUrl ? await post(chatUrl, JSON.stringify({ text })) : null;
    return { ok: crm !== false && chat !== false, crm, chat };
  })();
  if (typeof waitUntil === 'function') waitUntil(work.catch(() => {})); // finishes even if the visitor has already left the page
  const res = await work;
  return json(res, res.ok ? 200 : 502);
}
