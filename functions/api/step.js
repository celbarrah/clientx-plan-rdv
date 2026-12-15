// Cloudflare Pages Function: POST /api/step
// Called by the brief after each of steps 1 to 3 (never blocks the visitor: the page ignores failures).
// 1. creates or updates the CRM contact (matched by e-mail) and writes the answers so far into its custom fields,
// 2. adds it to the "Steps field update - Brief Plan" workflow, which copies the contact fields to the opportunity.
// The last step does NOT call this: the page sends the usual brief_complete webhook.
//
// Secret (Pages variable, or .dev.vars locally): GHL_TOKEN = Private Integration token (contacts only). It never reaches the browser.
const API = 'https://services.leadconnectorhq.com';
const LOCATION = 'sMBdtpAowNv22pz2kxma';
const WORKFLOW = '3b8a0482-94ad-498f-9cf3-d122772d8da1';

// brief field id -> CRM contact custom field key (one id may feed several keys)
const MAP = {
  sector: ['secteur_dactivit'],
  revenue: ['quels_votre_chiffre_daffaire_cible'],
  team: ['taille_de_lquipe'],
  role: ['quelle_est_votre_fonction_'],
  basket: ['votre_panier_moyen_par_client'],
  margin: ['marge_moyenne_par_client'],
  frequency: ['frquence_dachat'],
  competitor1: ['concurrent_1'], competitor2: ['concurrent_2'], competitor3: ['concurrent_3'],
  website: ['lien_de_votre_site_web'],
  social: ['instagram'],
  adbudget: ['quels_est_votre_budget_marketing'],
  channels: ['quel_est_votre_canal_dacquisition_principal_aujourdhui_'],
  leads: ['leads_gnrs_par_mois'],
  rdvs: ['rdv_obtenus_par_mois'],
  showrate: ['taux_de_prsence_aux_rdv'],
  conversion: ['votre_taux_de_transformation_lead__client'],
  speed: ['en_combien_de_temps_rappelezvous_un_nouveau_lead_'],
  tools: ['outils_actuels'],
  cacknown: ['connaissezvous_votre_cac_'],
  cacvalue: ['quel_est_votre_cac_cot_dacquisition_client_'],
  goal: ['objectif_principal', 'quels_sont_vos_objectifs_ou_enjeux_business'],
  revenue2027: ['chiffre_daffaires_cible_2027'],
  blocker: ['quel_est_votre_principal_problme_aujourdhui_'],
  tried: ['quavezvous_dj_essay_pour_gnrer_des_leads_'],
  bestclients: ['qui_sont_vos_meilleurs_clients_'],
  budget2027: ['budget_global_2027'],
  horizon: ['quand_souhaitezvous_investir_'],
};
// dropdowns that accept several values in the CRM: sent as a list
const MULTI = new Set(['quels_votre_chiffre_daffaire_cible', 'quels_est_votre_budget_marketing', 'outils_actuels']);
// which brief fields belong to which step (a step re-sends everything answered so far)
const STEP_FIELDS = {
  1: [],
  2: ['sector', 'revenue', 'team', 'role', 'basket', 'margin', 'frequency', 'competitor1', 'competitor2', 'competitor3', 'website', 'social'],
  3: ['adbudget', 'channels', 'leads', 'rdvs', 'showrate', 'conversion', 'speed', 'tools', 'cacknown', 'cacvalue'],
};

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const txt = (v, max = 500) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

async function ghl(env, method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: 'Bearer ' + env.GHL_TOKEN, Version: '2021-07-28', 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j = null; try { j = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, body: j };
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin) { try { if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false }, 403); } catch { return json({ ok: false }, 403); } }
  if (!env.GHL_TOKEN) return json({ ok: false, error: 'no_token' }, 503);

  const raw = await request.text();
  if (raw.length > 40000) return json({ ok: false }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  const step = Number(b && b.step);
  if (![1, 2, 3].includes(step)) return json({ ok: false }, 400);
  const d = (b.lead && typeof b.lead === 'object') ? b.lead : {};
  const email = txt(d.email, 120).toLowerCase(), phone = txt(d.phone, 30).replace(/[^\d+]/g, '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'email' }, 400);

  // Custom fields for every step answered so far
  const customFields = [];
  for (let s = 2; s <= step; s++) for (const id of STEP_FIELDS[s]) {
    const v = d[id]; if (v === undefined || v === null || (Array.isArray(v) ? !v.length : v === '')) continue;
    for (const key of MAP[id] || []) customFields.push({ key, field_value: MULTI.has(key) ? (Array.isArray(v) ? v : [txt(v)]) : txt(v, 1000) });
  }
  const u = (b.utm && typeof b.utm === 'object') ? b.utm : {};
  // Attribution travels with EVERY step (a visitor may stop after step 1): utm_* -> the matching contact field, click ids -> fb_gclid
  for (const [k, key] of [['utm_source', 'utm_source'], ['utm_medium', 'contactutm_medium'], ['utm_campaign', 'utm_campaign'], ['utm_content', 'utm_content'], ['utm_term', 'utm_term'], ['utm_id', 'utm_id'], ['utm_adset', 'utm_adset']]) if (u[k]) customFields.push({ key, field_value: txt(u[k], 300) });
  customFields.push({ key: 'step_count', field_value: String(step) }); // CRM field "Step count" (key step_count): steps submitted so far
  const click = u.gclid || u.fbclid || u.ttclid || u.msclkid; if (click) customFields.push({ key: 'fb_gclid', field_value: txt(click, 300) });

  const person = { locationId: LOCATION, email, firstName: txt(d.first_name, 60), lastName: txt(d.last_name, 60), companyName: txt(d.company, 100), source: 'LP Réserver' };
  if (phone) person.phone = phone;
  if (d.city) person.city = txt(d.city, 60);
  if (customFields.length) person.customFields = customFields;

  // Find the contact WITHOUT ever overwriting somebody else's identity:
  //  - same e-mail  -> same person: update everything
  //  - new e-mail but the phone already belongs to a contact -> keep that contact's name / e-mail / phone, only add the answers
  //  - otherwise create it
  const { locationId, customFields: cf, ...identity } = person;
  let id = '', sameEmail = false, created = false;
  const dup = await ghl(env, 'GET', '/contacts/search/duplicate?locationId=' + LOCATION + '&email=' + encodeURIComponent(email));
  if (dup.ok && dup.body && dup.body.contact && dup.body.contact.id) { id = dup.body.contact.id; sameEmail = true; }
  if (!id) {
    const cr = await ghl(env, 'POST', '/contacts/', person);
    if (cr.ok) { id = cr.body && cr.body.contact && cr.body.contact.id; created = true; }
    else id = (cr.body && cr.body.meta && cr.body.meta.contactId) || '';
    if (!id) return json({ ok: false, error: 'create', status: cr.status, detail: cr.body && (cr.body.message || cr.body.error) }, 502);
  }
  if (!created) {
    const patch = sameEmail ? { ...identity } : {}; // phone belongs to another contact: leave its identity alone
    if (cf) patch.customFields = cf;
    const up = await ghl(env, 'PUT', '/contacts/' + id, patch);
    if (!up.ok) return json({ ok: false, error: 'update', status: up.status, detail: up.body && (up.body.message || up.body.error) }, 502);
  }

  // dry run (local tests only): write the contact but do not start the workflow
  const dry = b.dry === true && /^(localhost|127\.0\.0\.1)(:|$)/.test(new URL(request.url).host);
  let wf = { skipped: true };
  if (!dry) { const r = await ghl(env, 'POST', '/contacts/' + id + '/workflow/' + WORKFLOW, {}); wf = { ok: r.ok, status: r.status, detail: r.ok ? undefined : (r.body && r.body.message) }; }

  return json({ ok: true, contact_id: id, step, fields: customFields.length, created, workflow: wf });
}
