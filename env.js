/* ClientX · Plan 2027 : fichier d'environnement.
   C'est le SEUL fichier à modifier après la mise en ligne : collez les identifiants entre les guillemets, enregistrez, c'est tout.
   Un champ vide = la fonction correspondante est désactivée. Aucun de ces identifiants n'est secret (ils sont visibles dans toute page web). */
window.CX_ENV = {
  META_PIXEL_ID: '',      // Pixel Meta : '1234567890'. Plusieurs pixels : '1234567890,0987654321'
  GTM_ID: '',             // Google Tag Manager : 'GTM-XXXXXXX'
  GOOGLE_TAG_ID: '',      // Tag Google direct : 'G-XXXXXXXXXX' ou 'AW-XXXXXXXXX' (inutile si Google passe déjà par GTM)
  WEBHOOK_URL: 'https://services.leadconnectorhq.com/hooks/sMBdtpAowNv22pz2kxma/webhook-trigger/21c06e74-bc23-42a3-b857-1e48d8ecd9ea',      // URL du webhook entrant du CRM (reçoit le lead au clic sur « Payer »)
  WHATSAPP: '',           // Numéro WhatsApp Business, sans « + » : '2126XXXXXXXX'
  NOTIFY_URL: 'api/notify'   // fonction serveur /api/notify : Google Chat + mise à jour du CRM (secrets dans les variables Cloudflare)
};
