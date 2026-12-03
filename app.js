/* ClientX · Funnel Plan 2027
   Les identifiants (pixel Meta, GTM, tag Google, webhook CRM, WhatsApp) se règlent dans env.js, pas ici.
   Ici : liens de paiement Payzone et calendrier (déjà renseignés). */
window.CX = (function () {
  const ENV = window.CX_ENV || {};
  const CONFIG = {
    whatsapp: String(ENV.WHATSAPP || '').replace(/\D/g, ''),
    notify: ENV.NOTIFY_URL === undefined ? 'api/notify' : String(ENV.NOTIFY_URL || ''),
    webhook: String(ENV.WEBHOOK_URL || '').trim(),
    metaPixel: ENV.META_PIXEL_ID || '',
    gtm: ENV.GTM_ID || '',
    googleTag: ENV.GOOGLE_TAG_ID || '',
    paymentParams: {         // nom du paramètre lu par le lien de paiement du CRM : { champ du site: paramètre dans l'URL }
      first_name: 'firstName', last_name: 'lastName', email: 'email', phone: 'phone'
    },
    payment: {               // liens de paiement Payzone (CRM ClientX.ma > Paiements > Liens de paiement)
      diag: 'https://link.clientx.ai/payment-link/6b0990b221a48a3872d29ce7', // Diagnostic, 990 DH TTC
      plan: 'https://link.clientx.ai/payment-link/6b098ffb906a8b62055da3aa'  // Diagnostic + Plan 90 jours, 2 490 DH TTC
    },
    booking: 'https://link.clientx.ai/widget/booking/pK7FJ79TukZFw5XHbGYT' // calendrier « Consultation 1 h » (Reda et Younes)
  };

  /* Prix TTC (TVA 20 % comprise). Le HT est calculé : 990 TTC = 825 HT, 2 490 TTC = 2 075 HT. */
  const OFFERS = {
    diag: { id: 'diag', name: 'Diagnostic', price: 990, call: 'Séance de 60 min', delay: 'après quelques jours d’analyse',
      items: ['Analyse de votre tunnel de vente', 'Votre coût par client, canal par canal', 'Vos 3 priorités, chiffrées', 'Séance de 60 min avec un consultant'] },
    plan: { id: 'plan', name: 'Diagnostic + Plan 90 jours', price: 2490, call: 'Séance de 90 min', delay: 'après quelques jours d’analyse',
      items: ['Tout le diagnostic', 'Votre plan d’action sur 90 jours', 'Les agents IA à mettre en place, et dans quel ordre', 'Séance de 90 min avec un consultant'] }
  };
  const TVA = 0.2;
  const ht = ttc => ttc / (1 + TVA);

  const mem = {};
  const store = {
    get(k) { try { const v = localStorage.getItem('cx_' + k); return v ? JSON.parse(v) : (mem[k] ?? null); } catch (e) { return mem[k] ?? null; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem('cx_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* true quand la page tourne dans un cadre (aperçu) : les liens externes s'ouvrent alors dans un nouvel onglet */
  const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

  /* Identifiant du contact passé par le CRM dans le lien du brief : brief.html?cid={{contact.id}}.
     Gardé en mémoire de session : il survit au passage brief → calendrier. */
  const params = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(); } })();
  /* Valeur lisible d'un paramètre d'URL (plusieurs noms possibles). Les champs de fusion non remplacés par le CRM, du type {{contact.email}}, sont ignorés. */
  const qget = (...names) => { for (const k of names) { const v = (params.get(k) || '').trim(); if (v && v.indexOf('{{') < 0 && v.indexOf('%7B') < 0) return v.slice(0, 160); } return ''; };

  /* Coordonnées reçues dans l'URL (lien du CRM) : mémorisées, elles complètent ou remplacent celles saisies sur la page de commande */
  (function captureContact() {
    try {
      const first = qget('first_name', 'firstname', 'prenom', 'fname'), last = qget('last_name', 'lastname', 'nom', 'lname');
      const name = (first + ' ' + last).trim() || qget('name', 'full_name', 'fullname');
      const found = { name, email: qget('email', 'mail', 'e-mail'), whatsapp: qget('phone', 'whatsapp', 'tel', 'mobile'), company: qget('company', 'company_name', 'entreprise') };
      const cur = store.get('contact') || {}, next = Object.assign({}, cur);
      Object.keys(found).forEach(k => { if (found[k]) next[k] = found[k]; });
      if (JSON.stringify(next) !== JSON.stringify(cur)) store.set('contact', next);
      const of = qget('offer', 'formule');
      if (of === 'diag' || of === 'plan') { store.set('offer', of); store.set('offer_url', of); }
    } catch (e) {}
  })();

  /* Lien de paiement de la formule, avec les coordonnées du client déjà remplies */
  function payUrl(offerId, contact) {
    const base = CONFIG.payment[offerId]; if (!base) return '';
    const c = contact || {}, names = String(c.name || '').trim().split(/\s+/).filter(Boolean);
    const values = { first_name: names[0] || '', last_name: names.slice(1).join(' '), email: c.email || '', phone: c.whatsapp || '' };
    const q = new URLSearchParams();
    Object.keys(CONFIG.paymentParams).forEach(k => { if (CONFIG.paymentParams[k] && values[k]) q.set(CONFIG.paymentParams[k], values[k]); });
    const s = q.toString();
    return s ? base + (base.indexOf('?') >= 0 ? '&' : '?') + s : base;
  }

  const ref = () => {
    const fromUrl = qget('cid', 'contact_id', 'contactid', 'ref', 'id');
    try { if (fromUrl) sessionStorage.setItem('cx_cid', fromUrl); return fromUrl || sessionStorage.getItem('cx_cid') || ''; } catch (e) { return fromUrl; }
  };

  /* Identifiant de l'opportunité passé dans le lien du brief : brief.html?cid=...&oid=... (même principe que cid) */
  const oref = () => {
    const fromUrl = qget('oid', 'opportunity_id', 'opportunityid', 'opp');
    try { if (fromUrl) sessionStorage.setItem('cx_oid', fromUrl); return fromUrl || sessionStorage.getItem('cx_oid') || ''; } catch (e) { return fromUrl; }
  };

  /* Origine de la visite : TOUS les paramètres utm_* (utm_source, utm_medium, utm_campaign, utm_content, utm_term,
     utm_id, utm_asset, utm_source_platform, utm_creative_format, …) et les identifiants de clic des régies.
     Mémorisés dès la première page, gardés jusqu'à l'envoi du lead. utm = dernière visite avec paramètres (remplacée en bloc), utm_first = première visite. */
  const CLICK_IDS = ['gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid', 'dclid', 'fbclid', 'msclkid', 'ttclid', 'twclid', 'li_fat_id', 'epik', 'sccid', 'rdt_cid', 'matchtype', 'network', 'campaignid', 'adgroupid', 'creative', 'keyword', 'placement', 'device', 'ref_source', 'src', 'sck'];
  const cookie = n => { try { const m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } };
  function captureAttribution() {
    try {
      const cur = {};
      params.forEach((v, k) => {
        const key = k.toLowerCase();
        if (!/^[a-z0-9_]{1,50}$/.test(key) || !v) return;
        if (key.indexOf('utm_') === 0 || CLICK_IDS.indexOf(key) >= 0) cur[key] = String(v).trim().slice(0, 300);
      });
      if (Object.keys(cur).length) {
        store.set('utm', cur); // une nouvelle visite avec des paramètres remplace l'ensemble : pas de mélange entre deux campagnes
        if (!store.get('utm_first')) store.set('utm_first', Object.assign({ landing_page: location.pathname }, cur));
      }
      if (!store.get('referrer') && document.referrer) { try { if (new URL(document.referrer).host !== location.host) store.set('referrer', document.referrer.slice(0, 300)); } catch (e) {} }
    } catch (e) {}
  }
  captureAttribution();
  /* Tout ce qui décrit l'origine du lead, prêt à être joint au webhook */
  const attribution = () => Object.assign({}, store.get('utm') || {}, { fbp: cookie('_fbp'), fbc: cookie('_fbc') || ((store.get('utm') || {}).fbclid ? 'fb.1.' + Date.now() + '.' + store.get('utm').fbclid : ''), _ga: cookie('_ga') });

  /* ---- Suivi : pixel(s) Meta, Google Tag Manager, tag Google. Chargés après l'affichage de la page, sur toutes les pages.
     Rien n'est chargé tant que l'identifiant correspondant est vide dans env.js. ---- */
  const clean = v => String(v || '').replace(/[^A-Za-z0-9-]/g, '');
  const PIXELS = String(CONFIG.metaPixel).split(',').map(clean).filter(Boolean);
  const GTM = clean(CONFIG.gtm), GTAG = clean(CONFIG.googleTag);
  window.dataLayer = window.dataLayer || [];
  const META_IN_PAGE = typeof window.fbq === 'function'; // pixel already written in the page <head>: use it, never start a second one
  if (PIXELS.length && !META_IN_PAGE) {
    /* le stub met les événements en file d'attente : un Purchase déclenché au chargement n'est jamais perdu */
    const n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    window._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    PIXELS.forEach(id => n('init', id)); n('track', 'PageView');
  }
  if (GTAG) {
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date()); window.gtag('config', GTAG);
  }
  if (GTM) window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  function loadTags() {
    const add = src => { const el = document.createElement('script'); el.async = true; el.src = src; document.head.appendChild(el); };
    if (PIXELS.length && !META_IN_PAGE) add('https://connect.facebook.net/en_US/fbevents.js');
    if (GTM) add('https://www.googletagmanager.com/gtm.js?id=' + GTM);
    if (GTAG) add('https://www.googletagmanager.com/gtag/js?id=' + GTAG);
  }
  if (PIXELS.length || GTM || GTAG) {
    if (document.readyState === 'complete') loadTags();
    else window.addEventListener('load', () => (window.requestIdleCallback ? requestIdleCallback(loadTags, { timeout: 2500 }) : setTimeout(loadTags, 200)));
  }

  /* Événements du parcours (un seul appel : Meta, GTM/dataLayer et tag Google reçoivent chacun le leur) :
       checkout  = clic sur « Payer » (coordonnées saisies) → Meta Lead + InitiateCheckout ; GA4 generate_lead + begin_checkout
       purchase  = retour de paiement                       → Meta Purchase ; GA4 purchase
       booking   = créneau réservé                          → Meta Schedule ; GA4 schedule
     Dans GTM, déclencheurs « Événement personnalisé » portant ces noms ; les valeurs sont dans le dataLayer (value, currency, items…). */
  const META_EVENTS = { checkout: ['Lead', 'InitiateCheckout'], purchase: ['Purchase'], booking: ['Schedule'], brief_complete: ['CompleteRegistration'] };
  const GA_EVENTS = { checkout: ['generate_lead', 'begin_checkout'], purchase: ['purchase'], booking: ['schedule'], brief_complete: ['generate_lead'] };
  function track(event, o) {
    const order = o && typeof o === 'object' ? o : null;
    const value = order ? order.ttc : (typeof o === 'number' ? o : undefined);
    const base = value ? { value, currency: 'MAD' } : {};
    try {
      if (window.fbq) (META_EVENTS[event] || []).forEach(name => {
        const p = Object.assign({}, base, order ? { content_name: order.name, content_ids: [order.offer], content_type: 'product' } : {});
        if (order && order.id) window.fbq('track', name, p, { eventID: order.id + '_' + name }); else window.fbq('track', name, p);
      });
    } catch (e) {}
    (GA_EVENTS[event] || []).forEach(name => {
      const p = Object.assign({}, base);
      if (order) { p.items = [{ item_id: order.offer, item_name: order.name, price: order.ttc, quantity: 1 }]; if (name === 'purchase' && order.id) p.transaction_id = order.id; }
      try { if (window.gtag && GTAG) window.gtag('event', name, p); } catch (e) {}
      try { if (GTM) window.dataLayer.push(Object.assign({ event: name }, p)); } catch (e) {}
    });
  }

  /* Envoie un événement au webhook du CRM et, pour « checkout », une notification à l'équipe (Google Chat, via /api/notify :
     l'URL secrète du Chat reste côté serveur). Résout au plus après 1,8 s : la page peut ensuite changer sans attendre. */
  function send(event, data) {
    track(event, data && data.order ? data.order : undefined);
    const body = JSON.stringify(Object.assign({ event, source: 'clientx-plan-2027', at: new Date().toISOString(), page: location.href, referrer: store.get('referrer') || document.referrer || '', utm: attribution(), utm_first: store.get('utm_first') || {} }, data));
    const post = url => fetch(url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body }).catch(() => ({ failed: true }));
    const jobs = [];
    if (CONFIG.webhook) jobs.push(post(CONFIG.webhook)); else { try { console.warn('[ClientX] webhook vide : "' + event + '" non envoyé au CRM'); } catch (e) {} }
    if (event === 'brief_complete' && CONFIG.notify) jobs.push(post(CONFIG.notify));
    if (!jobs.length) return Promise.resolve({ skipped: true });
    return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(() => r({ timeout: true }), 1800))]);
  }

  const dh = n => Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' DH';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function boot() {
    document.querySelectorAll('[data-wa]').forEach(a => {
      if (!CONFIG.whatsapp) { a.hidden = true; a.style.display = 'none'; return; }
      const text = encodeURIComponent(a.dataset.wa || 'Bonjour ClientX, j’ai une question sur la séance Plan 2027.');
      a.href = 'https://wa.me/' + CONFIG.whatsapp + '?text=' + text;
      a.target = '_blank'; a.rel = 'noopener';
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  return { CONFIG, OFFERS, TVA, ht, store, send, track, dh, esc, framed, ref, oref, payUrl };
})();
