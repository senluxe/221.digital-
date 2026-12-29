'use strict';
/* Quatre contrôles réels par boutique : GitHub, base (Supabase/Neon), Vercel, domaine + certificat. */
const tls = require('tls'), dns = require('dns').promises, net = require('net'), crypto = require('crypto');
const D = require('./db');
const TARGETS = ['github', 'database', 'vercel', 'domain'];
const isPrivate = (ip) => net.isIPv6(ip) ? /^(::1?$|f[cd]|fe[89ab]|::ffff:(10|127|0|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip) : /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(ip);
/* Adresse publique en https uniquement : empêche d'interroger un réseau interne */
async function safeUrl(u) {
  let x; try { x = new URL(u); } catch (e) { throw D.fail(400, 'Adresse invalide.'); }
  if (x.protocol !== 'https:' || x.username || x.password || (x.port && x.port !== '443') || net.isIP(x.hostname.replace(/[[\]]/g, ''))) throw D.fail(400, 'Seules les adresses https publiques sont acceptées.');
  const ips = await dns.lookup(x.hostname, { all: true }).catch(() => []);
  if (!ips.length) throw D.fail(400, 'Domaine introuvable (DNS).');
  if (ips.some((i) => isPrivate(i.address))) throw D.fail(400, 'Adresse interne refusée.');
  return x;
}
const get = (u, headers) => fetch(u, { headers: { 'User-Agent': '221-digital-centre', ...headers }, redirect: 'manual', signal: AbortSignal.timeout(9000) });
const R = (status, detail, data) => ({ status, detail, data: data || {} });
async function github(p, secret) {
  if (!p.github_owner || !p.github_repo) return R('unconfigured', 'Dépôt non renseigné');
  const h = { Accept: 'application/vnd.github+json', ...(secret ? { Authorization: 'Bearer ' + secret } : {}) };
  const base = `https://api.github.com/repos/${D.e(p.github_owner)}/${D.e(p.github_repo)}`;
  const r = await get(base, h);
  if (r.status === 404) return R('problem', secret ? 'Dépôt introuvable avec ce jeton' : 'Dépôt introuvable ou privé (ajoutez un jeton)');
  if (r.status === 401) return R('problem', 'Jeton GitHub refusé');
  if (r.status === 403 || r.status === 429) return R('problem', 'Limite GitHub atteinte : ajoutez un jeton');
  if (!r.ok) return R('down', 'GitHub a répondu ' + r.status);
  const d = await r.json(); let c = null;
  try { const k = await get(base + '/commits?per_page=1&sha=' + D.e(d.default_branch), h); if (k.ok) c = (await k.json())[0]; } catch (e) { /* facultatif */ }
  return R('ok', 'Dépôt accessible', { private: d.private, branch: d.default_branch, pushed_at: d.pushed_at, commit: c ? { sha: c.sha.slice(0, 7), message: String(c.commit.message).split('\n')[0].slice(0, 140), at: c.commit.committer.date } : null });
}
async function database(p, secret) {
  if (p.db_kind === 'none') return R('unconfigured', 'Base non renseignée');
  if (p.db_kind === 'neon') {
    if (!secret) return R('unconfigured', 'Chaîne de connexion Neon absente');
    const u = new URL(secret); if (!/\.neon\.tech$/.test(u.hostname)) return R('problem', 'Hôte Neon non reconnu');
    const sql = require('postgres')(secret, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: 'require', prepare: false });
    try { const r = await sql`select current_database() db`; return R('ok', 'Base joignable', { engine: 'Neon', database: r[0].db }); } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
  }
  if (!p.db_url) return R('unconfigured', 'URL Supabase absente');
  const key = secret || p.db_public_key; if (!key) return R('unconfigured', 'Clé Supabase absente');
  const u = await safeUrl(p.db_url); const h = { apikey: key, Authorization: 'Bearer ' + key };
  const a = await get(u.origin + '/auth/v1/health', h);
  if (a.status === 401 || a.status === 403) return R('problem', 'Clé Supabase refusée');
  if (!a.ok) return R('down', 'Supabase a répondu ' + a.status);
  const r = await get(u.origin + '/rest/v1/?limit=1', h);   // PostgREST répond 5xx si la base ne suit pas
  if (r.status >= 500) return R('down', 'La base de données ne répond pas (' + r.status + ')');
  return R('ok', 'Base joignable', { engine: 'Supabase', project: u.hostname.split('.')[0] });
}
async function vercel(p, secret) {
  if (!p.vercel_project) return R('unconfigured', 'Projet Vercel non renseigné');
  if (!secret) return R('unconfigured', 'Jeton Vercel absent');
  const h = { Authorization: 'Bearer ' + secret }, t = p.vercel_team ? 'teamId=' + D.e(p.vercel_team) : '';
  const r = await get('https://api.vercel.com/v9/projects/' + D.e(p.vercel_project) + '?' + t, h);
  if (r.status === 401 || r.status === 403) return R('problem', 'Jeton Vercel refusé pour ce projet');
  if (r.status === 404) return R('problem', 'Projet Vercel introuvable');
  if (!r.ok) return R('down', 'Vercel a répondu ' + r.status);
  const pr = await r.json(); const l = await get('https://api.vercel.com/v6/deployments?limit=1&target=production&projectId=' + D.e(pr.id) + '&' + t, h);
  const d = l.ok ? ((await l.json()).deployments || [])[0] : null; if (!d) return R('problem', 'Aucun déploiement en production', { project: pr.name });
  const data = { project: pr.name, state: d.state || d.readyState, url: d.url, at: new Date(d.created || d.createdAt).toISOString(), commit: ((d.meta || {}).githubCommitMessage || '').split('\n')[0].slice(0, 140) };
  return /ERROR|CANCELED/.test(data.state) ? R('problem', 'Dernier déploiement en échec', data) : R('ok', data.state === 'READY' ? 'Dernier déploiement en ligne' : 'Déploiement en cours', data);
}
const cert = (host) => new Promise((ok, ko) => { const s = tls.connect({ host, port: 443, servername: host, timeout: 8000 }, () => { const c = s.getPeerCertificate(); s.end(); ok({ valid_to: new Date(c.valid_to).toISOString(), issuer: (c.issuer || {}).O || '' }); }); s.on('error', ko); s.on('timeout', () => { s.destroy(); ko(new Error('délai dépassé')); }); });
async function domain(p) {
  if (!p.site_url) return R('unconfigured', 'Adresse du site absente');
  let u = await safeUrl(p.site_url), r, hops = 0;
  for (;;) { r = await get(u.href); const loc = r.headers.get('location'); if (r.status < 300 || r.status >= 400 || !loc || ++hops > 4) break; u = await safeUrl(new URL(loc, u).href); }
  let c; try { c = await cert(u.hostname); } catch (e) { return R('problem', 'Certificat SSL invalide', { http: r.status }); }
  const days = Math.floor((new Date(c.valid_to) - Date.now()) / 86400000), data = { http: r.status, final: u.origin, ssl_days: days, ssl_until: c.valid_to, issuer: c.issuer };
  if (r.status >= 500) return R('down', 'Le site répond ' + r.status, data);
  if (r.status >= 400 && r.status !== 401 && r.status !== 403) return R('problem', 'Le site répond ' + r.status, data);
  return days < 7 ? R('problem', 'Certificat SSL expire dans ' + days + ' j', data) : R('ok', 'Site en ligne, certificat valide', data);
}
const RUN = { github, database, vercel, domain };
const LABEL = { github: 'GitHub', database: 'Base de données', vercel: 'Vercel', domain: 'Domaine' };
async function checkShop(p) {
  const run = crypto.randomUUID();
  const out = await Promise.all(TARGETS.map(async (t) => {
    const t0 = Date.now(); let r;
    try { const kind = t === 'domain' ? null : t; const s = kind && (p.secrets || {})[kind] ? await D.rpc('cc_secret_get', { p_project: p.id, p_kind: kind }) : null; r = await RUN[t](p, s); }
    catch (e) { r = R('down', e.pub ? e.message : e.name === 'TimeoutError' ? 'Délai dépassé' : 'Connexion impossible'); }   // jamais le message brut : il peut contenir un secret
    return { run_id: run, project_id: p.id, target: t, status: r.status, detail: r.detail, data: r.data, latency: Date.now() - t0 };
  }));
  await D.ins('cc_checks', out);
  const open = await D.q('cc_incidents', `project_id=eq.${p.id}&closed_at=is.null`);
  for (const c of out) {
    const bad = c.status === 'problem' || c.status === 'down', cur = open.find((i) => i.target === c.target);
    if (bad && !cur) { const [i] = await D.ins('cc_incidents', { project_id: p.id, target: c.target, detail: c.detail }); await D.ins('cc_notifications', { kind: 'incident', severity: c.status === 'down' ? 'critical' : 'warning', title: `${LABEL[c.target]} : problème sur ${p.name}`, body: c.detail, project_id: p.id, dedupe: 'inc:' + i.id }, 'dedupe'); }
    if (!bad && cur) { await D.upd('cc_incidents', { id: cur.id }, { closed_at: new Date().toISOString() }); if (c.status === 'ok') await D.ins('cc_notifications', { kind: 'incident', severity: 'success', title: `${LABEL[c.target]} : rétabli sur ${p.name}`, project_id: p.id, dedupe: 'fix:' + cur.id }, 'dedupe'); }
  }
  return out;
}
module.exports = { checkShop, safeUrl, isPrivate, TARGETS, RUN };
