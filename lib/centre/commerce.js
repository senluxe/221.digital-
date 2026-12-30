'use strict';
/* Commandes, ventes, inscriptions et visites d'une boutique, lues dans SA base, en lecture seule. Sans clé ou sans table choisie, rien n'est affiché : jamais un zéro inventé. */
const D = require('./db'), H = require('./health'), R = require('./rythme');
const { fail } = D, JOUR = 86400000, NOM = /^[a-zA-Z_]\w{0,62}$/, MES = ['commandes', 'inscriptions', 'visites'];
const L = { commandes: 'Commandes', inscriptions: 'Inscriptions', visites: 'Visites' };
function nettoyer(b) { const o = {}; for (const k of MES) { const x = (b || {})[k]; if (!x || !x.table) continue; const r = { table: String(x.table), date: String(x.date || 'created_at') }; if (k === 'commandes') { r.montant = String(x.montant || ''); r.statut = String(x.statut || ''); r.exclus = [].concat(x.exclus || []).map((y) => String(y).trim().slice(0, 40)).filter(Boolean).slice(0, 8); } for (const y of ['table', 'date', 'montant', 'statut']) if (r[y] && !NOM.test(r[y])) throw fail(400, `${L[k]} : nom de colonne ou de table invalide.`); if (r.exclus && r.exclus.some((y) => /["\\(),]/.test(y))) throw fail(400, 'États exclus : caractères invalides.'); o[k] = r; } return o; }
/* Périodes : [début, fin[ en heure de Dakar. Pour aujourd'hui, la comparaison s'arrête à la même heure la veille. */
function fenetres(from, to) { const a = Date.parse(from + 'T00:00:00Z'), auj = R.local(Date.now(), 'Africa/Dakar').date, b = to >= auj ? Date.now() : Date.parse(to + 'T00:00:00Z') + JOUR, n = Math.round((Date.parse(to) - Date.parse(from)) / JOUR) + 1; const i = (t) => new Date(t).toISOString(); return { now: [i(a), i(b)], prev: [i(a - n * JOUR), i(b - n * JOUR)] }; }
async function neon(cle, cfg, F) {
  const u = new URL(cle); if (!/\.neon\.tech$/.test(u.hostname) && !D.env('CC_BASE_ESSAI')) throw fail(400, 'Hôte Neon non reconnu.');
  const sql = require('postgres')(cle, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: D.env('CC_BASE_ESSAI') ? false : 'require', prepare: false, onnotice() {} });
  try { return await sql.begin('read only', async (t) => { await t`set local statement_timeout = '7s'`; const out = {}; for (const [k, c] of Object.entries(cfg)) { out[k] = {}; for (const [p, [a, b]] of Object.entries(F)) { const [r] = await t`select count(*)::int n, ${c.montant ? t`coalesce(sum(${t(c.montant)}), 0)::float8` : t`null::float8`} total from ${t(c.table)} where ${t(c.date)} >= ${a} and ${t(c.date)} < ${b} ${c.statut && c.exclus.length ? t`and ${t(c.statut)}::text not in ${t(c.exclus)}` : t``}`; out[k][p] = { n: r.n, ...(c.montant ? { total: r.total } : {}) }; } } return out; }); } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
}
async function supabase(p, cle, cfg, F) {
  const u = await H.safeUrl(p.db_url), out = {}, h = { apikey: cle, Authorization: 'Bearer ' + cle, Prefer: 'count=exact' };
  await Promise.all(Object.entries(cfg).flatMap(([k, c]) => { out[k] = {}; return Object.entries(F).map(async ([w, [a, b]]) => {
    const f = `${D.e(c.date)}=gte.${D.e(a)}&${D.e(c.date)}=lt.${D.e(b)}${c.statut && c.exclus.length ? `&${D.e(c.statut)}=not.in.(${c.exclus.map((y) => D.e('"' + y + '"')).join(',')})` : ''}`; let n = null, total = 0, i = 0;
    do { const r = await fetch(`${u.origin}/rest/v1/${D.e(c.table)}?select=${D.e(c.montant || c.date)}&${f}&order=${D.e(c.date)}&offset=${i}&limit=${c.montant ? 1000 : 1}`, { headers: h, signal: AbortSignal.timeout(7000) }); if (!r.ok) throw Object.assign(new Error('lecture'), { code: r.status }); const l = await r.json(); n = Number(String(r.headers.get('content-range') || '').split('/')[1]); if (!Number.isFinite(n)) n = i + l.length; if (c.montant) total += l.reduce((x, y) => x + Number(y[c.montant] || 0), 0); i += 1000; } while (c.montant && i < n && i < 10000);
    out[k][w] = { n, ...(c.montant ? n > 10000 ? { partiel: true } : { total } : {}) }; }); })); return out;
}
const memo = new Map();
async function lireUn(p, from, to) {
  const cfg = nettoyer((p.settings || {}).commerce), base = { id: p.id, name: p.name }; if (!['neon', 'supabase'].includes(p.db_kind)) return { ...base, etat: 'base' }; if (!(p.secrets || {}).database) return { ...base, etat: 'cle' }; if (!Object.keys(cfg).length) return { ...base, etat: 'tables' };
  const key = [p.id, from, to, p.updated_at].join(), m = memo.get(key); if (m && Date.now() - m.t < 45000) return m.v;
  let v; try { const cle = await D.rpc('cc_secret_get', { p_project: p.id, p_kind: 'database' }), F = fenetres(from, to); v = { ...base, etat: 'ok', le: new Date().toISOString(), ...(p.db_kind === 'neon' ? await neon(cle, cfg, F) : await supabase(p, cle, cfg, F)) }; } catch (e) { v = { ...base, etat: 'erreur', raison: e.pub ? e.message : e.code === '42P01' || e.code === 404 ? 'Table introuvable' : e.code === '42703' || e.code === 400 ? 'Colonne introuvable' : e.code === 401 || e.code === 403 || e.code === '42501' || e.code === '28P01' ? 'Accès refusé par la base' : 'La base ne répond pas' }; }
  memo.set(key, { t: Date.now(), v }); if (memo.size > 200) memo.delete(memo.keys().next().value); return v;
}
/* Tables et colonnes de la base, pour choisir sans rien taper */
async function schema(p) {
  if (!(p.secrets || {}).database) throw fail(400, 'Enregistrez d’abord la clé de la base dans les connexions du projet.'); const cle = await D.rpc('cc_secret_get', { p_project: p.id, p_kind: 'database' }); let T = {};
  try { if (p.db_kind === 'neon') { const sql = require('postgres')(cle, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: D.env('CC_BASE_ESSAI') ? false : 'require', prepare: false, onnotice() {} }); try { for (const r of await sql`select table_name t, column_name c, data_type y from information_schema.columns where table_schema = 'public' order by 1, ordinal_position limit 5000`) (T[r.t] = T[r.t] || []).push([r.c, /timestamp|date/.test(r.y) ? 'date' : /int|numeric|double|real/.test(r.y) ? 'nombre' : 'texte']); } finally { await sql.end({ timeout: 1 }).catch(() => {}); } }
    else { const u = await H.safeUrl(p.db_url), r = await fetch(u.origin + '/rest/v1/', { headers: { apikey: cle, Authorization: 'Bearer ' + cle }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw fail(400, 'La clé enregistrée ne permet pas de lire la liste des tables. Il faut la clé serveur.'); for (const [t, d] of Object.entries((await r.json()).definitions || {})) T[t] = Object.entries(d.properties || {}).map(([c, x]) => [c, /timestamp|date/.test(x.format || '') ? 'date' : ['integer', 'number'].includes(x.type) ? 'nombre' : 'texte']); } } catch (e) { throw e.pub ? e : fail(502, 'La base ne répond pas ou refuse cet accès.'); }
  return Object.entries(T).filter(([t]) => NOM.test(t)).map(([t, c]) => ({ t, c })).slice(0, 300);
}
const id = (v) => { if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(String(v || ''))) throw fail(400, 'Référence invalide.'); return v; }, dat = (v) => { if (!/^\d{4}-\d\d-\d\d$/.test(v || '') || isNaN(Date.parse(v))) throw fail(400, 'Date invalide.'); return v; };
const shop = async (v) => { const s = await D.one('cc_shops', { id: id(v) }); if (!s) throw fail(404, 'Projet introuvable.'); return s; };
const routes = () => ({
  'GET commerce': async (c) => { const from = dat(c.query.get('from')), to = dat(c.query.get('to')); if (from > to || Date.parse(to) - Date.parse(from) > 1100 * JOUR) throw fail(400, 'Période invalide.'); const l = c.query.get('project') ? [await shop(c.query.get('project'))] : await D.q('cc_shops', 'status=in.(active,suspended)&access_mode=neq.interne&select=id,name,db_kind,db_url,secrets,settings,updated_at&order=name&limit=300'); const out = []; for (let i = 0; i < l.length; i += 6) out.push(...await Promise.all(l.slice(i, i + 6).map((p) => lireUn(p, from, to)))); return { boutiques: out, le: new Date().toISOString() }; },
  'GET commerce/tables': async (c) => ({ tables: await schema(await shop(c.query.get('id'))) }),
  'POST commerce/save': async (c) => { const s = await shop(c.body.id), v = nettoyer(c.body.commerce); await D.upd('cc_projects', { id: s.id }, { settings: { ...s.settings, commerce: v }, updated_at: new Date().toISOString() }); await c.audit('boutique.statistiques', s); return { essai: await lireUn({ ...s, settings: { ...s.settings, commerce: v }, updated_at: Date.now() }, R.local(Date.now(), 'Africa/Dakar').date, R.local(Date.now(), 'Africa/Dakar').date) }; }
});
module.exports = { routes, nettoyer, fenetres, lireUn };
