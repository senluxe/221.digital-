'use strict';
/* Accès à la base depuis le serveur uniquement (clé secrète jamais envoyée au navigateur ni journalisée). */
const env = (k) => (process.env[k] || '').trim();
const fail = (status, message, code) => Object.assign(new Error(message), { status, code: code || '', pub: true });
function cfg() {
  const url = env('SUPABASE_URL').replace(/\/$/, ''), key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw fail(503, 'La connexion serveur à la base n’est pas configurée dans cet environnement.', 'config');
  return { url, key };
}
async function call(path, { method = 'GET', body, headers } = {}) {
  const c = cfg();
  const r = await fetch(c.url + path, { method, headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json', Accept: 'application/json', ...(headers || {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
  if (!r.ok) {
    if (d && d.code === '23505') throw fail(409, 'Cette valeur est déjà utilisée par une autre fiche.', 'duplicate');
    if (d && d.code === '23514') throw fail(400, 'Une valeur saisie n’est pas acceptée.', 'check');
    if (d && d.code === 'P0001') throw fail(400, d.message);
    const e = new Error('Base : ' + r.status + ' ' + ((d && (d.code + ' ' + d.message)) || '')); e.status = 502; throw e;
  }
  return d;
}
const e = encodeURIComponent;
const eq = (o) => Object.entries(o).map(([k, v]) => k + '=' + (v === null ? 'is.null' : 'eq.' + e(v))).join('&');
const q = (table, query = '') => call('/rest/v1/' + table + '?' + query);
const one = async (table, where, extra = '') => (await q(table, eq(where) + '&limit=1' + (extra ? '&' + extra : '')))[0] || null;
const ins = async (table, row, conflict) => call('/rest/v1/' + table + (conflict ? '?on_conflict=' + conflict : ''), { method: 'POST', body: row, headers: { Prefer: 'return=representation' + (conflict ? ',resolution=ignore-duplicates' : '') } });
const up = async (table, row, conflict) => call('/rest/v1/' + table + '?on_conflict=' + conflict, { method: 'POST', body: row, headers: { Prefer: 'return=representation,resolution=merge-duplicates' } });
const upd = (table, where, patch) => call('/rest/v1/' + table + '?' + (typeof where === 'string' ? where : eq(where)), { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } });
const del = (table, where) => call('/rest/v1/' + table + '?' + eq(where), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
const del2 = (table, where) => call('/rest/v1/' + table + '?' + where, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
const rpc = (fn, args) => call('/rest/v1/rpc/' + fn, { method: 'POST', body: args || {} });
/* Stockage privé : liens signés de courte durée */
async function signUpload(path) { const d = await call('/storage/v1/object/upload/sign/centre-prive/' + path, { method: 'POST', body: {} }); return cfg().url + '/storage/v1' + d.url; }
async function signRead(path, name) { const d = await call('/storage/v1/object/sign/centre-prive/' + path, { method: 'POST', body: { expiresIn: 300 } }); return cfg().url + '/storage/v1' + d.signedURL + (name ? '&download=' + e(name) : ''); }
const objectInfo = (path) => call('/storage/v1/object/info/centre-prive/' + path);
const bucket = () => call('/storage/v1/bucket/centre-prive');
const removeFile = (path) => call('/storage/v1/object/centre-prive', { method: 'DELETE', body: { prefixes: [path] } });
module.exports = { env, fail, cfg, call, q, one, ins, up, upd, del, del2, rpc, e, signUpload, signRead, objectInfo, removeFile, bucket };
