'use strict';
/* Envoi par Resend. « Accepté » ne veut pas dire « reçu » : l'état de livraison est relu chez le fournisseur. */
const D = require('./db');
const API = () => D.env('CC_MAIL_API') || 'https://api.resend.com';
const conf = async () => { const m = await D.one('cc_settings', { key: 'mail' }); return (m && m.value) || {}; };
async function key(c) { return c.vault ? D.rpc('cc_vault_get', { p_id: c.vault }) : null; }
const why = (s, j) => s === 401 || s === 403 ? /verify|testing emails|domain/i.test(j.message || '') ? 'Adresse d’envoi non autorisée : vérifiez votre domaine chez le fournisseur' : 'Clé du service d’envoi refusée' : s === 422 ? 'Adresse refusée par le fournisseur' : s === 429 ? 'Limite d’envoi atteinte' : 'Le fournisseur a répondu ' + s;
async function process(limit = 20) {
  const c = await conf(), k = await key(c); if (!k) return { connected: false }; const out = { connected: true, sent: 0, failed: 0, checked: 0 };
  await D.upd('cc_emails', `status=eq.queued&created_at=lt.${new Date(Date.now() - 7 * 86400000).toISOString()}`, { status: 'failed', error: 'Non envoyé : resté plus de sept jours en attente' });   // un vieux rappel n'a plus de sens
  for (const m of await D.rpc('cc_email_claim', { p_limit: limit })) {
    let err = '', id = null, dead = false;
    try { const r = await fetch(API() + '/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json', 'Idempotency-Key': m.id }, body: JSON.stringify({ from: c.from, to: [m.recipient], subject: m.subject, text: m.body }), signal: AbortSignal.timeout(10000) }); const j = await r.json().catch(() => ({})); if (r.ok && j.id) id = j.id; else { err = why(r.status, j); dead = [401, 403, 422].includes(r.status); } } catch (e) { err = 'Service d’envoi injoignable'; }
    if (id) { await D.upd('cc_emails', { id: m.id }, { status: 'sent', provider_id: id, sent_at: new Date().toISOString(), error: '' }); out.sent++; }
    else { await D.upd('cc_emails', { id: m.id }, { status: dead || m.attempts >= 6 ? 'failed' : 'queued', error: err }); out.failed++; }
  }
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const wait = await D.q('cc_emails', `status=eq.sent&provider_id=not.is.null&sent_at=gte.${ago(4320)}&or=(checked_at.is.null,checked_at.lt.${ago(2)})&order=checked_at.asc.nullsfirst&limit=15`);
  for (const m of wait) { if (m.provider_id.startsWith('base:')) continue; try { const r = await fetch(API() + '/emails/' + D.e(m.provider_id), { headers: { Authorization: 'Bearer ' + k }, signal: AbortSignal.timeout(8000) }); const e = r.ok ? (await r.json()).last_event : null, now = new Date().toISOString(); const p = { checked_at: now }; if (['delivered', 'opened', 'clicked'].includes(e)) Object.assign(p, { status: 'delivered', delivered_at: now }); if (['bounced', 'complained', 'suppressed'].includes(e)) Object.assign(p, { status: 'bounced', error: e === 'complained' ? 'Signalé comme indésirable' : 'Refusé par la messagerie du destinataire' }); if (e === 'failed') Object.assign(p, { status: 'failed', error: 'Échec chez le fournisseur' }); await D.upd('cc_emails', { id: m.id }, p); out.checked++; } catch (e) { /* relu au prochain passage */ } }
  return out;
}
module.exports = { process, conf, key };
