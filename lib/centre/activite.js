'use strict';
/* Journal des modifications faites dans les gestionnaires. Une ligne = une action réelle, jamais déduite. */
const D = require('./db');
const KINDS = ['ajout', 'modification', 'suppression', 'autre'];
/* Champs dont l'ancienne et la nouvelle valeur peuvent être gardées. Tout le reste est ignoré, surtout les données des acheteurs. */
const VALEURS = ['nom', 'name', 'title', 'titre', 'prix', 'price', 'stock', 'quantity', 'quantite', 'statut', 'status', 'categorie', 'category', 'promo', 'discount', 'actif', 'active', 'published', 'reference', 'sku'];
const PRIVE = /client|customer|user|utilisateur|commande|order|paiement|payment|message|reservation|facture|livraison/i;
const net = (o) => { if (!o || typeof o !== 'object' || Array.isArray(o)) return null; const r = {}; for (const [k, v] of Object.entries(o).slice(0, 40)) if (VALEURS.includes(k) && ['string', 'number', 'boolean'].includes(typeof v)) r[k] = typeof v === 'string' ? v.slice(0, 160) : v; return Object.keys(r).length ? r : null; };
/* Action transmise par le gestionnaire d'une boutique : nettoyée avant d'être gardée */
function propre(x, detail) { const object = String(x.object || '').toLowerCase().slice(0, 60), prive = PRIVE.test(object); return { kind: KINDS.includes(x.kind) ? x.kind : 'autre', object, item: detail && !prive ? String(x.item || '').slice(0, 200) : '', before: detail && !prive ? net(x.before) : null, after: detail && !prive ? net(x.after) : null, ok: x.ok !== false, code: Number.isInteger(x.code) ? Math.max(0, Math.min(599, x.code)) : null, page: String(x.page || '').split(/[?#]/)[0].slice(0, 200), ...(x.at && Math.abs(Date.now() - new Date(x.at)) < 86400000 ? { created_at: new Date(Math.min(Date.now(), new Date(x.at))).toISOString() } : { created_at: new Date().toISOString() }) }; }
async function noter(base, list) { const rows = (list || []).map((x) => ({ project_id: null, session_id: null, before: null, after: null, ok: true, code: null, page: '', object: '', ...base, ...x, item: String(x.item || '').slice(0, 200) })); if (rows.length) await D.ins('cc_actions', rows); return rows.length; }
module.exports = { noter, propre, KINDS, net };
