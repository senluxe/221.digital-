'use strict';
/* Cinq composants, chacun découpé en contrôles réels. Un contrôle impossible est « non vérifié » : il n'est jamais compté comme réussi. */
const tls = require('tls'), dns = require('dns').promises, net = require('net'), crypto = require('crypto');
const D = require('./db'), X = require('./alerts');
const TARGETS = ['github', 'database', 'vercel', 'domain', 'server'];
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
const get = (u, headers, ms = 9000) => fetch(u, { headers: { 'User-Agent': '221-digital-centre', ...headers }, redirect: 'manual', signal: AbortSignal.timeout(ms) });
/* Résultat d'un contrôle : ok | warn (moitié) | bad | none (non vérifié, exclu du calcul) */
const P = (k, l, s, d, sev) => ({ k, l, s, d: d || '', ...(sev ? { sev } : {}) });
const safe = (e) => e.pub ? e.message : e.name === 'TimeoutError' ? 'Délai de réponse dépassé' : 'Connexion impossible';   // jamais le message brut : il peut contenir une clé
async function part(k, l, fn, sev) { const t = Date.now(); let r; try { r = await fn(); } catch (e) { r = P(k, l, 'bad', safe(e)); } if (typeof r === 'string') r = P(k, l, 'ok', r); return { k, l, ms: Date.now() - t, ...(r.s === 'bad' && sev ? { sev } : {}), ...r }; }
const code = (n) => n === 401 || n === 403 ? 'Accès refusé (erreur ' + n + ')' : n === 404 ? 'Introuvable (erreur 404)' : n >= 500 ? 'Erreur du serveur (' + n + ')' : 'Réponse inattendue (' + n + ')';
function sum(parts, data) { const v = parts.filter((p) => p.s !== 'none'); const pct = v.length ? Math.round(100 * v.reduce((a, p) => a + (p.s === 'ok' ? 1 : p.s === 'warn' ? 0.5 : 0), 0) / v.length) : null; const bad = parts.filter((p) => p.s === 'bad'); return { parts, pct: pct === 100 && parts.some((p) => p.s === 'warn' || p.s === 'bad') ? 99 : pct, status: pct === null ? 'unconfigured' : pct === 100 ? 'ok' : pct === 0 ? 'down' : 'partial', detail: pct === null ? (parts[0] || {}).d || 'Non configuré' : bad.length ? bad.map((p) => p.l).join(', ') + ' : en erreur' : parts.some((p) => p.s === 'warn') ? 'À surveiller' : 'Fonctionnement normal', data: data || {} }; }

async function github(p, secret) {
  if (!p.github_owner || !p.github_repo) return sum([P('acces', 'Accès au dépôt', 'none', 'Dépôt non renseigné')]);
  const h = { Accept: 'application/vnd.github+json', ...(secret ? { Authorization: 'Bearer ' + secret } : {}) }, base = `https://api.github.com/repos/${D.e(p.github_owner)}/${D.e(p.github_repo)}`, data = {}; let d = null;
  const limited = (r) => r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0');
  const a = await part('acces', 'Accès au dépôt', async () => { const r = await get(base, h); if (limited(r)) return P('acces', 'Accès au dépôt', 'none', 'Limite GitHub atteinte : ajoutez un jeton'); if (r.status === 401) return P('acces', 'Accès au dépôt', 'bad', 'Jeton GitHub refusé'); if (r.status === 404) return P('acces', 'Accès au dépôt', 'bad', secret ? 'Dépôt introuvable avec ce jeton' : 'Dépôt introuvable ou privé'); if (!r.ok) return P('acces', 'Accès au dépôt', 'bad', code(r.status)); d = await r.json(); return d.archived ? P('acces', 'Accès au dépôt', 'warn', 'Dépôt archivé') : 'Accessible'; }, 'critical');
  if (!d) return sum([a, P('code', 'Lecture du code', 'none', 'Dépend de l’accès au dépôt')]);
  const [c, w] = await Promise.all([part('code', 'Lecture du code', async () => { const r = await get(base + '/commits?per_page=1&sha=' + D.e(d.default_branch), h); if (limited(r)) return P('code', 'Lecture du code', 'none', 'Limite GitHub atteinte'); if (!r.ok) return P('code', 'Lecture du code', 'bad', code(r.status)); const x = (await r.json())[0]; data.commit = { sha: x.sha.slice(0, 7), message: String(x.commit.message).split('\n')[0].slice(0, 140), at: x.commit.committer.date }; return 'Branche ' + d.default_branch; }),
    part('actions', 'Automatisations GitHub', async () => { const n = (s, t) => P('actions', 'Automatisations GitHub', s, t); const r = await get(base + '/actions/runs?per_page=1&status=completed&branch=' + D.e(d.default_branch), h); if (!r.ok) return n('none', 'Non accessible'); const x = ((await r.json()).workflow_runs || [])[0]; if (!x) return n('none', 'Aucune automatisation'); return ['failure', 'timed_out', 'startup_failure'].includes(x.conclusion) ? n('bad', 'Dernière exécution en échec : ' + String(x.name).slice(0, 80)) : 'Dernière exécution réussie'; })]);
  return sum([a, c, w], data);
}
async function database(p, secret) {
  if (!['supabase', 'neon'].includes(p.db_kind)) return sum([P('connexion', 'Connexion', 'none', { none: 'Aucune base déclarée', blob: 'Données gardées dans Vercel Blob : non contrôlable sans accès au projet', shopify: 'Base gérée par Shopify : non contrôlable', autre: 'Base non prise en charge par les contrôles' }[p.db_kind] || 'Base à renseigner')]);
  const tables = ((p.settings || {}).tables || []).slice(0, 8);
  if (p.db_kind === 'neon') {
    if (!secret) return sum([P('connexion', 'Connexion', 'none', 'Chaîne de connexion absente')]);
    const u = new URL(secret); if (!/\.neon\.tech$/.test(u.hostname)) return sum([P('connexion', 'Connexion', 'bad', 'Hôte Neon non reconnu')]);
    const sql = require('postgres')(secret, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: 'require', prepare: false, onnotice() {} }), out = [];
    try { const c = await part('connexion', 'Connexion', async () => { await sql`select 1`; return 'Base joignable'; }, 'critical'); out.push(c); if (c.s === 'ok') for (const t of tables) out.push(await part('lecture:' + t.table, 'Lecture : ' + t.label, async () => { try { await sql`select 1 from ${sql(t.table)} limit 1`; return 'Lecture réussie'; } catch (e) { return P('lecture:' + t.table, 'Lecture : ' + t.label, 'bad', e.code === '42P01' ? 'Table introuvable' : e.code === '42501' ? 'Lecture non autorisée' : 'Lecture impossible'); } })); } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
    return sum(out, { engine: 'Neon' });
  }
  const key = secret || p.db_public_key; if (!p.db_url) return sum([P('connexion', 'Connexion', 'none', 'URL de la base absente')]);
  let u; try { u = await safeUrl(p.db_url); } catch (e) { return sum([P('connexion', 'Connexion', 'bad', safe(e), 'critical')]); }
  if (!key) return sum([await part('api', 'Adresse de la base', async () => { const r = await get(u.origin + '/auth/v1/health', {}); return r.status < 500 ? 'L’adresse répond' : P('api', 'Adresse de la base', 'bad', code(r.status)); }, 'critical'), P('lecture', 'Lecture des données', 'none', 'Clé absente : contenu non vérifié')], { engine: 'Supabase', sans_cle: true });
  const h = { apikey: key, Authorization: 'Bearer ' + key };
  const list = [part('api', 'Connexion à la base', async () => { const r = await get(u.origin + '/rest/v1/' + (tables[0] ? D.e(tables[0].table) : '') + '?limit=1&select=*', h); if (r.status >= 500) return P('api', 'Connexion à la base', 'bad', code(r.status)); if (r.status === 401 && !secret) { const j = await r.json().catch(() => ({})); if (/Invalid API key/i.test(j.message || '')) return P('api', 'Connexion à la base', 'bad', 'Clé refusée'); } return 'La base répond'; }, 'critical'),
    part('comptes', 'Connexion des utilisateurs', async () => { const r = await get(u.origin + '/auth/v1/health', h); return r.ok ? 'Service disponible' : P('comptes', 'Connexion des utilisateurs', 'bad', code(r.status)); }, 'critical'),
    part('images', 'Service des images', async () => { const r = await get(u.origin + '/storage/v1/status', h); return r.status < 500 ? 'Service disponible' : P('images', 'Service des images', 'bad', code(r.status)); }),
    ...tables.map((t) => part('lecture:' + t.table, 'Lecture : ' + t.label, async () => { const r = await get(u.origin + '/rest/v1/' + D.e(t.table) + '?select=*&limit=1', h); return r.ok ? 'Lecture réussie' : P('lecture:' + t.table, 'Lecture : ' + t.label, 'bad', code(r.status)); }))];
  return sum(await Promise.all(list), { engine: 'Supabase' });
}
async function vercel(p, secret) {
  if (!p.vercel_project || !secret) return sum([P('projet', 'Accès au projet', 'none', p.vercel_project ? 'Jeton absent' : 'Projet non renseigné')]);
  const h = { Authorization: 'Bearer ' + secret }, t = p.vercel_team ? 'teamId=' + D.e(p.vercel_team) : '', data = {}; let pr = null;
  const a = await part('projet', 'Accès au projet', async () => { const r = await get('https://api.vercel.com/v9/projects/' + D.e(p.vercel_project) + '?' + t, h); if (!r.ok) return P('projet', 'Accès au projet', 'bad', r.status === 401 || r.status === 403 ? 'Jeton refusé pour ce projet' : code(r.status)); pr = await r.json(); return pr.paused ? P('projet', 'Accès au projet', 'bad', 'Projet mis en pause') : 'Accessible'; }, 'critical');
  if (!pr) return sum([a, P('deploiement', 'Dernier déploiement', 'none', 'Dépend de l’accès au projet')]);
  const l = await part('deploiement', 'Dernier déploiement', async () => { const n = (s, x, v) => P('deploiement', 'Dernier déploiement', s, x, v); const r = await get('https://api.vercel.com/v6/deployments?limit=1&target=production&projectId=' + D.e(pr.id) + '&' + t, h); if (!r.ok) return n('bad', code(r.status)); const d = ((await r.json()).deployments || [])[0]; if (!d) return n('bad', 'Aucun déploiement en production'); const st = d.state || d.readyState; Object.assign(data, { state: st, at: new Date(d.created || d.createdAt).toISOString(), commit: ((d.meta || {}).githubCommitMessage || '').split('\n')[0].slice(0, 140) }); return st === 'ERROR' ? n('bad', 'Le dernier déploiement a échoué', 'critical') : st === 'CANCELED' ? n('warn', 'Le dernier déploiement a été annulé') : st === 'READY' ? 'En ligne' : 'En cours'; });
  return sum([a, l], data);
}
const cert = (host) => new Promise((ok, ko) => { const s = tls.connect({ host, port: 443, servername: host, timeout: 8000 }, () => { const c = s.getPeerCertificate(); s.end(); if (!c || !c.valid_to) return ko(Object.assign(new Error('illisible'), { illisible: true })); ok({ valid_to: new Date(c.valid_to).toISOString(), issuer: (c.issuer || {}).O || '' }); }); s.on('error', ko); s.on('timeout', () => { s.destroy(); ko(new Error('délai dépassé')); }); });
async function page(u0, ms) { let u = await safeUrl(u0), r, hops = 0; const t = Date.now(); for (;;) { r = await get(u.href, {}, ms); const loc = r.headers.get('location'); if (r.status < 300 || r.status >= 400 || !loc || ++hops > 5) break; u = await safeUrl(new URL(loc, u).href); } return { r, u, ms: Date.now() - t }; }
/* Le gestionnaire accepte-t-il d'être affiché à l'intérieur de 221 Digital ? */
const HOME = 'https://www.221.digital';
function embeddable(h, href) {
  const same = new URL(href).origin === HOME, csp = /frame-ancestors([^;]*)/i.exec(h.get('content-security-policy') || '');
  if (csp) return csp[1].trim().split(/\s+/).some((x) => x === '*' || x === 'https:' || x === HOME || x === 'www.221.digital' || x === 'https://*.221.digital' || (x === "'self'" && same));
  const x = (h.get('x-frame-options') || '').toUpperCase(); return !x || (x.includes('SAMEORIGIN') && same);
}
async function canEmbed(href) { try { const x = await page(href, 5000); if (x.r.body && x.r.body.cancel) x.r.body.cancel().catch(() => {}); return embeddable(x.r.headers, x.u.href); } catch (e) { return null; } }
const ogImage = (t, u) => { const m = /<meta[^>]+(?:property|name)=["'](?:og|twitter):image["'][^>]*>/i.exec(t || ''), c = m && /content=["']([^"']+)/i.exec(m[0]); if (!c) return ''; try { const x = new URL(c[1].replace(/&amp;/g, '&'), u); return x.protocol === 'https:' ? x.href.slice(0, 600) : ''; } catch (e) { return ''; } };
async function domain(p) {
  if (!p.site_url) return sum([P('site', 'Site accessible', 'none', 'Adresse du site absente')]);
  const data = {}; let host = new URL(p.site_url).hostname;
  const a = await part('site', 'Site accessible', async () => { const x = await page(p.site_url); host = x.u.hostname; data.http = x.r.status; data.ms = x.ms; if (x.r.ok && /html/.test(x.r.headers.get('content-type') || '')) data.image = ogImage((await x.r.text().catch(() => '')).slice(0, 200000), x.u); return x.r.status < 400 || x.r.status === 401 ? 'Le site répond' : P('site', 'Site accessible', 'bad', code(x.r.status)); }, 'critical');
  const [c, g] = await Promise.all([part('ssl', 'Certificat de sécurité', async () => { let c; try { c = await cert(host); } catch (e) { if (e.illisible) return P('ssl', 'Certificat de sécurité', 'none', 'Date d’expiration illisible depuis ce serveur'); return P('ssl', 'Certificat de sécurité', 'bad', 'Certificat invalide ou absent', 'critical'); } const days = Math.floor((new Date(c.valid_to) - Date.now()) / 86400000); Object.assign(data, { ssl_days: days, ssl_until: c.valid_to, issuer: c.issuer }); return days < 3 ? P('ssl', 'Certificat de sécurité', 'bad', `Expire dans ${days} jour(s)`) : days < 10 ? P('ssl', 'Certificat de sécurité', 'warn', `Expire dans ${days} jours`) : `Valide encore ${days} jours`; }),
    p.manager_url ? part('gestionnaire', 'Gestionnaire accessible', async () => { const x = await page(p.manager_url); data.embed = embeddable(x.r.headers, x.u.href); return x.r.status < 400 || x.r.status === 401 ? 'Le gestionnaire répond' : P('gestionnaire', 'Gestionnaire accessible', 'bad', code(x.r.status)); }, 'critical') : null]);
  const v = data.ms == null ? P('vitesse', 'Vitesse de réponse', 'none', 'Le site ne répond pas') : data.ms > 6000 ? P('vitesse', 'Vitesse de réponse', 'warn', `${(data.ms / 1000).toFixed(1).replace('.', ',')} s : lent`) : P('vitesse', 'Vitesse de réponse', 'ok', data.ms + ' ms');
  const i = p.manager_url && data.embed !== undefined ? P('integration', 'Ouverture dans 221 Digital', ((p.settings || {}).porte || {}).panne ? 'warn' : 'ok', ((p.settings || {}).porte || {}).panne || (((p.settings || {}).porte || {}).type ? 'Gestionnaire relié' : 'Se reliera à la prochaine connexion')) : null;
  return sum([a, c, v, g, i].filter(Boolean), data);
}
/* Fonctions du gestionnaire : résultats réels remontés par le module 221, plus les pages de contrôle choisies */
async function appParts(p) {
  const sig = await D.q('cc_signals', `project_id=eq.${p.id}&order=label&limit=30`), probes = ((p.settings || {}).probes || []).slice(0, 8);
  const a = sig.map((s) => P('f:' + s.key, s.label, s.ok ? 'ok' : 'bad', s.ok ? 'Dernière utilisation réussie' : s.detail, s.ok ? null : 'critical'));
  const b = await Promise.all(probes.map((x) => part('page:' + x.id, x.label, async () => { const y = await page(x.url, 12000); if (y.r.status >= 400) return P('page:' + x.id, x.label, 'bad', code(y.r.status), 'critical'); if (x.expect) { const t = (await y.r.text()).slice(0, 2000000); if (!t.includes(x.expect)) return P('page:' + x.id, x.label, 'bad', 'La réponse attendue est absente'); } return 'Contrôle réussi'; })));
  return a.concat(b);
}
/* Plateforme 221 Digital elle-même */
let cache = null;
async function platform(force) {
  if (!force && cache && Date.now() - cache.t < 60000) return cache.v;
  const site = D.env('CC_SITE') || 'https://www.221.digital', prod = process.env.VERCEL_ENV === 'production', now = new Date().toISOString(), none = (k, l, d) => P(k, l, 'none', d);
  const web = (k, l, path, ok) => part(k, l, async () => { if (D.env('CC_SITE') === 'non') return none(k, l, 'Non vérifié hors ligne'); const x = await page(site + path); if (x.r.status !== 200) return P(k, l, 'bad', code(x.r.status)); if (ok && !ok(await x.r.text())) return P(k, l, 'bad', 'Réponse inattendue'); return 'Répond en ' + x.ms + ' ms'; }, 'critical');
  const parts = await Promise.all([
    P('serveur', 'Serveur central', 'ok', 'Répond'),
    part('lecture', 'Lecture des données', async () => { await D.q('cc_settings', 'select=key&limit=1'); return 'Lecture réussie'; }, 'critical'),
    part('ecriture', 'Enregistrement des données', async () => { await D.up('cc_settings', { key: 'sonde', value: { at: now }, updated_at: now }, 'key'); const r = await D.one('cc_settings', { key: 'sonde' }); return r && r.value.at ? 'Enregistrement réussi' : P('ecriture', 'Enregistrement des données', 'bad', 'La valeur enregistrée n’a pas été relue'); }, 'critical'),
    part('coffre', 'Coffre des clés', async () => { const v = await D.rpc('cc_vault_put', { p_old: null, p_name: 'cc:sonde', p_value: 'essai' }); const r = await D.rpc('cc_vault_get', { p_id: v }); await D.rpc('cc_vault_del', { p_id: v }); return r === 'essai' ? 'Chiffrement vérifié' : P('coffre', 'Coffre des clés', 'bad', 'Lecture chiffrée impossible'); }, 'critical'),
    part('documents', 'Stockage des documents', async () => { await D.bucket(); return 'Disponible'; }),
    web('site', 'Site 221 Digital', '/'), web('contenu', 'Contenus du site', '/api/content', (t) => /"ok":true/.test(t)), web('gestionnaire', 'Gestionnaire 221 Digital', '/api/auth/me', (t) => /"configured":true/.test(t)),
    part('taches', 'Tâches automatiques', async () => { if (!prod) return none('taches', 'Tâches automatiques', 'Actives en production seulement'); const [r] = await D.q('cc_runs', 'ok=is.true&order=ended_at.desc&limit=1&select=ended_at'); if (!r) return none('taches', 'Tâches automatiques', 'Première exécution attendue'); const m = Math.round((Date.now() - new Date(r.ended_at)) / 60000); return m > 16 ? P('taches', 'Tâches automatiques', 'bad', `Dernière exécution il y a ${m} min`, 'critical') : 'Dernière exécution il y a ' + m + ' min'; }),
    part('emails', 'Envoi des e-mails', async () => { const m = await D.one('cc_settings', { key: 'mail' }); if (!m || !m.value.vault) return none('emails', 'Envoi des e-mails', 'Service d’envoi à connecter'); const r = await D.q('cc_emails', `created_at=gte.${new Date(Date.now() - 86400000).toISOString()}&status=in.(failed,bounced)&select=id&limit=20`); return r.length ? P('emails', 'Envoi des e-mails', 'warn', r.length + ' échec(s) sur 24 h') : 'Service connecté'; })]);
  const v = sum(parts); cache = { t: Date.now(), v }; return v;
}
const RUN = { github, database, vercel, domain };
async function save(project, results) {
  const run = crypto.randomUUID(), rows = results.map(([t, r, ms]) => ({ run_id: run, project_id: project ? project.id : null, target: t, status: r.status, pct: r.pct, detail: r.detail, parts: r.parts, data: r.data, latency: ms }));
  await D.ins('cc_checks', rows); await X.evaluate(project, rows); return rows;
}
const failing = (r) => r.parts.filter((x) => x.s === 'bad');
async function checkShop(p) {
  const go = async (t) => { const t0 = Date.now(); let r; try { const s = (p.secrets || {})[t] ? await D.rpc('cc_secret_get', { p_project: p.id, p_kind: t }) : null; r = await RUN[t](p, s); } catch (e) { r = sum([P('controle', 'Contrôle', 'bad', safe(e))]); } return [t, r, Date.now() - t0]; };
  const out = await Promise.all(Object.keys(RUN).map(async (t) => { let x = await go(t); if (failing(x[1]).length) { await new Promise((r) => setTimeout(r, D.env('CC_SITE') === 'non' ? 5 : 2500)); x = await go(t); } return x; }));   // un échec est confirmé une seconde fois avant l'alerte
  const t0 = Date.now(), [pl, ap] = await Promise.all([platform(), appParts(p).catch((e) => [P('application', 'Fonctions du gestionnaire', 'bad', safe(e))])]);
  const own = pl.parts.filter((x) => ['serveur', 'lecture', 'ecriture'].includes(x.k)).map((x) => ({ ...x, k: 'p:' + x.k, l: '221 Digital : ' + x.l.toLowerCase(), plat: true }));
  out.push(['server', sum([...ap, ...own], { fonctions: ap.length }), Date.now() - t0]); return save(p, out);
}
async function checkPlatform() { const t0 = Date.now(); let r = await platform(true); if (failing(r).length && D.env('CC_SITE') !== 'non') { await new Promise((x) => setTimeout(x, 2500)); r = await platform(true); } return save(null, [['server', r, Date.now() - t0]]); }
module.exports = { checkShop, checkPlatform, platform, canEmbed, embeddable, ogImage, safeUrl, isPrivate, TARGETS, RUN, sum, P };
