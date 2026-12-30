'use strict';
/* 221 DIGITAL — gestionnaire intégré à l'administration centrale. Réservé à la session de l'administrateur ; placé près du stockage du site pour répondre vite. */
const A = require('../lib/centre/auth'), D = require('../lib/centre/db'), G = require('../lib/centre/gestion221'), C = require('../lib/content'), Act = require('../lib/centre/activite');
const { fail } = D;
function send(res, status, obj) { if (res.debut) res.setHeader('Server-Timing', 'serveur;dur=' + (Date.now() - res.debut)); res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.end(JSON.stringify(obj)); }
async function brut(req, max) { if (req.body !== undefined) return Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body)); const l = []; let n = 0; for await (const x of req) { n += x.length; if (n > max) throw fail(413, 'Contenu trop volumineux.'); l.push(x); } return Buffer.concat(l); }
module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x'), route = u.searchParams.get('g') || '', k = req.method + ' ' + route;
  res.debut = Date.now();
  try {
    if (req.method !== 'GET') A.sameOrigin(req); else if (req.headers['x-centre'] !== '1') throw fail(403, 'Requête refusée.', 'csrf');
    if (!A.cookies(req)[A.C_ADMIN]) throw fail(401, 'Session expirée : reconnectez-vous.', 'auth');
    const contenu = k === 'GET contenu' || k === 'POST op' ? G.lire() : null; if (contenu) contenu.catch(() => {});   // lu pendant la vérification, jamais envoyé sans elle
    const session = await A.adminSession(req); if (!session) throw fail(401, 'Session expirée : reconnectez-vous.', 'auth');
    const suivre = (changes, type) => Promise.all([Act.noter({ source: 'central', account: A.ME }, changes), D.ins('cc_audit', { actor: A.ME, action: 'gestionnaire221.modifie', detail: { type, nom: changes.slice(0, 3).map((x) => [x.object, x.item].filter(Boolean).join(' : ')).join(', ').slice(0, 300), nombre: changes.length }, ip: A.ipOf(req) })]).catch((e) => console.error('[gestion] suivi', e.message));
    if (k === 'POST media') { const b = await brut(req, 4 * 1024 * 1024), m = await C.saveMedia(b); return send(res, 200, { ok: true, ...m }); }
    if (!Object.hasOwn(G.routes, k)) throw fail(404, 'Route inconnue.');
    let body = {}; if (req.method === 'POST') { try { body = JSON.parse((await brut(req, 3 * 1024 * 1024)).toString() || '{}'); } catch (e) { if (e.pub) throw e; throw fail(400, 'Requête invalide.'); } }
    return send(res, 200, { ok: true, ...(await G.routes[k]({ req, res, body, query: u.searchParams, session, contenu, suivre })) });
  } catch (e) {
    const pub = e.pub || [400, 409, 422].includes(e.status); if (!pub) { console.error('[gestion]', route.slice(0, 40), e.message); D.ins('cc_errors', { source: 'gestionnaire ' + route.slice(0, 60), message: String(e.message).slice(0, 300) }).catch(() => {}); }
    return send(res, pub ? e.status || 400 : 502, { ok: false, error: pub ? e.message : 'Le stockage du site ne répond pas correctement. Rien n’a été modifié.', code: e.code || '' });
  }
};
