'use strict';
/* PASSERELLE — ouvre le vrai gestionnaire d'une boutique avec sa vraie session.
   1. Le code saisi est vérifié par le gestionnaire de la boutique lui-même, jamais par une copie.
   2. La session qu'il délivre est remise au navigateur par un billet à usage unique, sur une adresse réservée à cette boutique.
   3. Les pages et les données viennent en direct de la boutique. 221 Digital ne garde ni le code, ni la session, ni les données.
   Une adresse par boutique : les sessions et le stockage de deux boutiques ne peuvent pas se croiser. */
const crypto = require('crypto'), { Readable, Transform } = require('stream');
const D = require('./db'), A = require('./auth'), H = require('./health'); const { fail } = D;
const BASE = () => D.env('CC_BASE') || 'https://www.221.digital', C = 'p221', DELAI = 15000;
const porte = (p) => { const x = (p && (p.settings || {}).porte) || null; return x && TYPES[x.type] && x.host && p.manager_url ? x : null; };
const adresse = (x) => (/(^|\.)localhost(:\d+)?$/.test(x.host) ? 'http://' : 'https://') + x.host;
const panne = () => fail(503, 'Le gestionnaire de cette boutique est temporairement indisponible. Veuillez réessayer.', 'indisponible');
const faux = () => fail(401, 'Code d’accès incorrect. Veuillez réessayer.', 'bad');
/* Limite de la boutique elle-même : 221 Digital ne la choisit pas et ne la contourne pas */
const bloque = (r) => { const s = Number(r && r.headers.get('retry-after')) || 0; return Object.assign(fail(429, `Le gestionnaire de cette boutique a bloqué les essais après plusieurs codes incorrects.${s ? ` Réessayez dans ${s < 60 ? s + ' s' : Math.ceil(s / 60) + ' min'}.` : ' Réessayez un peu plus tard.'} Cette attente est fixée par la boutique, pas par 221 Digital.`, 'locked'), s ? { attendre: s } : {}); };
async function aller(href, o = {}) {
  let u; try { u = process.env.CC_BASE_ESSAI && /^http:\/\/(\w+\.)?localhost:/.test(href) ? new URL(href) : await H.safeUrl(href); } catch (e) { throw panne(); }
  try { return await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(DELAI), ...o, headers: { 'User-Agent': '221Digital-Passerelle', ...(o.headers || {}) } }); } catch (e) { throw panne(); }
}
const lireJson = async (r) => { try { return JSON.parse((await r.text()).slice(0, 200000)); } catch (e) { return null; } };
const verdict = (r) => { if (r.status === 401) throw faux(); if (r.status === 429) throw bloque(r); if (r.status >= 400) throw panne(); };
/* Témoins de session réellement posés par la boutique */
const temoin = (raw) => { const [kv, ...at] = raw.split(';').map((s) => s.trim()), i = kv.indexOf('='), m = Object.fromEntries(at.map((s) => { const j = s.indexOf('='); return j < 0 ? [s.toLowerCase(), true] : [s.slice(0, j).toLowerCase(), s.slice(j + 1)]; })), age = m['max-age'] !== undefined ? Number(m['max-age']) : m.expires ? Math.round((Date.parse(m.expires) - Date.now()) / 1000) : null; return { n: kv.slice(0, i), v: kv.slice(i + 1), age, fini: !kv.slice(i + 1) || (age !== null && age <= 0), raw: [kv, ...at.filter((s) => !/^(domain=|samesite|secure$|partitioned$)/i.test(s)), 'Secure', 'SameSite=None', 'Partitioned'].join('; ') }; };
const poses = (r) => r.headers.getSetCookie().map(temoin);
const garder = (l) => { const c = l.filter((x) => !x.fini); if (!c.length) throw faux(); const ages = c.map((x) => x.age).filter((x) => x); return { cookies: c.map((x) => x.raw), secondes: ages.length ? Math.min(...ages) : 43200 }; };
const attr = (t, k) => { const m = new RegExp('\\s' + k + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(t); return m ? (m[1] ?? m[2] ?? m[3]).replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null; };
/* Formulaire de code d'une page : champs cachés compris, comme le ferait un navigateur */
function formulaire(html) { for (const m of html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)) { const ent = [...m[0].matchAll(/<input\b[^>]*>/gi)].map((x) => x[0]), pw = ent.filter((x) => /^password$/i.test(attr(x, 'type') || '')); if (pw.length !== 1 || !attr(pw[0], 'name')) continue; const t = /<form\b[^>]*>/i.exec(m[0])[0]; return { post: /^post$/i.test(attr(t, 'method') || '') || /\$ACTION/.test(m[0]), action: attr(t, 'action') || '', multi: /multipart/i.test(attr(t, 'enctype') || '') || /\$ACTION/.test(m[0]), champ: attr(pw[0], 'name'), caches: ent.filter((x) => /^hidden$/i.test(attr(x, 'type') || '') && attr(x, 'name')).map((x) => [attr(x, 'name'), attr(x, 'value') || '']) }; } return null; }
const page = async (p, cookie) => { let u = p.manager_url; const o = new URL(u).origin; for (let i = 0; i < 4; i++) { const r = await aller(u, { headers: { Accept: 'text/html', ...(cookie ? { Cookie: cookie } : {}) } }); const l = r.headers.get('location'); if (r.status >= 300 && r.status < 400 && l) { const n = new URL(l, u); if (n.origin !== o) throw panne(); u = n.href; continue; } if (r.status >= 500 || r.status === 404) throw panne(); return { u, html: (await r.text()).slice(0, 8000000) }; } throw panne(); };
const api = (chemin, entetes, etat) => ({
  async ouvrir(p, code) { const o = new URL(p.manager_url).origin, r = await aller(o + chemin, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o, ...entetes }, body: JSON.stringify({ code }) }); verdict(r); return garder(poses(r)); },
  async verifier(p) { const o = new URL(p.manager_url).origin, r = await aller(o + etat, { headers: { Accept: 'application/json' } }), j = await lireJson(r); await page(p); if (r.status >= 500 || !j) throw panne(); },
});
const TYPES = {
  /* AMAÏ Cosmetics, Glam Inside : page protégée par un formulaire à un seul code */
  formulaire: {
    label: 'Page avec un code',
    async ouvrir(p, code) {
      const a = await page(p), f = formulaire(a.html); if (!f) throw panne(); const o = new URL(a.u).origin, cible = new URL(f.action || a.u, a.u); if (cible.origin !== o) throw panne();
      const l = [...f.caches, [f.champ, code]]; let body; if (f.multi) { body = new FormData(); l.forEach(([k, v]) => body.append(k, v)); } else body = new URLSearchParams(l);
      const r = await aller(cible.href, { method: 'POST', headers: { Origin: o, Referer: a.u, Accept: 'text/html' }, body }); verdict(r); const s = garder(poses(r));
      const c = s.cookies.map((x) => x.split(';')[0]).join('; '); if (formulaire((await page(p, c)).html)) throw faux(); return s;
    },
    async verifier(p) { if (!formulaire((await page(p)).html)) throw fail(400, 'Cette page ne présente pas de formulaire avec un code. Vérifiez l’adresse du gestionnaire.'); },
  },
  diwaan: { label: 'DIWAAN 221', ...api('/api/auth?action=login', { 'X-Diwaan-Admin': '1' }, '/api/auth') },
  luxury: { label: '221 LUXURY', ...api('/api/admin/auth/login', {}, '/api/admin/auth/status') },
  /* TerangaResto : un compte par restaurateur (e-mail et mot de passe), vérifié par sa propre base. La session se range comme le fait son application. */
  compte: {
    label: 'Compte par e-mail (TerangaResto)', comptes: true,
    async ouvrir(p, code, email) {
      if (!p.db_url || !p.db_public_key) throw panne(); const u = p.db_url.replace(/\/$/, ''), r = await aller(u + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: p.db_public_key }, body: JSON.stringify({ email, password: code }) }), j = await lireJson(r);
      if (r.status === 429) throw bloque(r); if (r.status === 400 || r.status === 401 || r.status === 422) { if (j && /confirm/i.test((j.error_code || '') + (j.msg || ''))) throw fail(403, 'Confirmez d’abord votre adresse e-mail avec le lien reçu, puis reconnectez-vous.', 'confirmer'); throw fail(401, 'E-mail ou mot de passe incorrect. Veuillez réessayer.', 'bad'); } if (!r.ok || !j || !j.access_token) throw panne();
      return { cookies: [], web: { local: { ['sb-' + new URL(u).hostname.split('.')[0] + '-auth-token']: JSON.stringify({ ...j, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600) }) } }, secondes: 30 * 86400 };
    },
    async verifier(p) { if (!p.db_url || !p.db_public_key) throw fail(400, 'L’adresse et la clé publique de la base sont nécessaires.'); await page(p); const r = await aller(p.db_url.replace(/\/$/, '') + '/auth/v1/settings', { headers: { apikey: p.db_public_key } }), j = await lireJson(r); if (!r.ok || !j || !j.external || !j.external.email) throw panne(); },
  },
  /* Tout autre gestionnaire : 221 Digital vérifie le code enregistré, puis le saisit une fois dans la vraie page de connexion de la boutique, qui garde le dernier mot */
  universel: {
    label: 'Page de connexion de la boutique', local: true,
    async ouvrir(p, code) { await page(p); return { cookies: [], web: { remplir: code }, secondes: 43200 }; },
    async verifier(p) { await page(p); },
  },
  /* Sen Luxe : le code est vérifié par sa base ; la session se range dans le navigateur, comme le fait son gestionnaire */
  senluxe: {
    label: 'Sen Luxe',
    rpc(p, f, b) { if (!p.db_url || !p.db_public_key) throw panne(); return aller(p.db_url.replace(/\/$/, '') + '/rest/v1/rpc/' + f, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: p.db_public_key, Authorization: 'Bearer ' + p.db_public_key }, body: JSON.stringify(b) }); },
    async ouvrir(p, code) {
      const r = await this.rpc(p, 'senluxe_admin_login', { p_password: code, p_label: '221 Digital' }), j = await lireJson(r); if (r.status === 400 && j && /incorrect/i.test(j.message || '')) throw faux(); if (!r.ok || !j) throw panne(); if (j.locked) throw bloque(); if (!j.token) throw faux();
      if (j.must_change) throw fail(409, 'Le code de cette boutique est provisoire. Ouvrez une fois son gestionnaire directement pour choisir le code définitif.', 'provisoire');
      return { cookies: [], web: { base: 'senluxe-gestionnaire', magasin: 'state', cle: 'admSession', valeur: { token: j.token, expires_at: j.expires_at }, secours: 'slxSession', reprise: { url: p.db_url.replace(/\/$/, ''), cle: p.db_public_key, jeton: j.token } }, secondes: Math.max(600, Math.round((Date.parse(j.expires_at) - Date.now()) / 1000) || 43200) };
    },
    async verifier(p) { const r = await this.rpc(p, 'senluxe_admin_session_info', { p_token: 'verification' }), j = await lireJson(r); if (r.ok || !j || !/session/i.test(j.message || '')) throw panne(); await page(p); },
  },
};
/* Adresse définitive : « exemple.com » qui renvoie vers « www.exemple.com » désigne la même boutique */
async function canonique(href) { let u = href; for (let i = 0; i < 3; i++) { const r = await aller(u, { headers: { Accept: 'text/html' } }), l = r.headers.get('location'); if (r.body) r.body.cancel().catch(() => {}); if (r.status < 300 || r.status >= 400 || !l) break; const a = new URL(u), n = new URL(l, u), h = (x) => x.hostname.replace(/^www\./, ''); if (n.protocol !== 'https:' || n.origin === a.origin || h(n) !== h(a)) break; const v = new URL(a.pathname + a.search, n.origin); u = n.pathname === '/' ? v.href : n.href; } return u; }
/* Reconnaît la connexion d'un gestionnaire d'après sa propre page ; à défaut, sa page de connexion est utilisée telle quelle */
async function detecter(p) {
  const { html } = await page(p), o = new URL(p.manager_url).origin, js = async (c) => { try { return await lireJson(await aller(o + c, { headers: { Accept: 'application/json' } })); } catch (e) { return null; } };
  if (/senluxe_admin_login/.test(html)) { const u = /https:\/\/[a-z0-9]{20}\.supabase\.co/.exec(html), k = /sb_publishable_[\w-]+|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/.exec(html); if (u && k) return { type: 'senluxe', db_url: u[0], db_public_key: k[0] }; }
  { const f = formulaire(html); if (f && f.post) return { type: 'formulaire' }; } if (/x-diwaan-admin/i.test(html)) return { type: 'diwaan' };
  const l = await js('/api/admin/auth/status'); if (l && typeof l === 'object' && ('ok' in l || 'authenticated' in l)) return { type: 'luxury' };
  /* Application avec un compte Supabase par client : l'adresse et la clé publique se lisent dans ses propres fichiers */
  const src = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)/gi)].map((m) => { try { return new URL(m[1], p.manager_url); } catch (e) { return null; } }).filter((u) => u && u.origin === o).slice(0, 10), t = [html, ...await Promise.all(src.map(async (u) => { try { const r = await aller(u.href); return r.ok ? (await r.text()).slice(0, 4000000) : ''; } catch (e) { return ''; } }))].join('\n');
  if (/signInWithPassword/.test(t)) { const u = /https:\/\/[a-z0-9]{20}\.supabase\.co/.exec(t), k = /sb_publishable_[\w-]+|eyJ[\w-]{20,}\.eyJ[\w-]+\.[\w-]+/.exec(t); if (u && k) return { type: 'compte', db_url: u[0], db_public_key: k[0] }; }
  return { type: 'universel' };
}
/* Prochaine adresse d'ouverture libre : jamais celle qu'un autre projet, même supprimé, a déjà portée */
async function attribuer() { const s = await D.one('cc_settings', { key: 'passerelles' }), pris = new Set((await D.q('cc_projects', 'settings->porte=not.is.null&select=settings&limit=5000')).filter((x) => x.settings.porte).map((x) => x.settings.porte.host)); return ((s && s.value.hosts) || []).find((h) => !pris.has(h)) || null; }
async function ouvrir(p, code, email) { const x = porte(p); if (!x) throw panne(); return TYPES[x.type].ouvrir(p, code, email); }
const local = (p) => { const x = porte(p); return !!x && !!TYPES[x.type].local; };
const parCompte = (p) => { const x = porte(p); return !!x && !!TYPES[x.type].comptes; };

/* ---------- billet : la base n'en garde qu'une empreinte et un contenu qu'elle ne peut pas lire ---------- */
const cle = (t) => crypto.createHash('sha256').update('passage:' + t).digest();
const fermer = (t, o) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', cle(t), iv), d = Buffer.concat([c.update(JSON.stringify(o)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); };
const decouvrir = (t, s) => { const b = Buffer.from(s, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', cle(t), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()])); };
async function billet(p, s, session) { const t = A.token(); await D.del2('cc_passages', 'expires_at=lt.' + new Date().toISOString()); await D.ins('cc_passages', { project_id: p.id, session_id: s.id, ticket_hash: A.sha(t), contenu: fermer(t, session) }); return adresse(porte(p)) + '/__221/entrer#' + t; }

/* ---------- adresse réservée à une boutique ---------- */
const memoire = new Map(), projets = new Map(), oublier = () => { memoire.clear(); projets.clear(); };
async function boutique(host) { const m = projets.get(host); if (m && m.t > Date.now()) return m.p; const [p] = await D.q('cc_projects', `settings->porte->>host=eq.${D.e(host)}&deleted_at=is.null&select=id,name,slug,status,access_status,manager_url,site_url,public_key,db_url,settings&limit=1`); projets.set(host, { p: p || null, t: Date.now() + 30000 }); return p || null; }
async function session(tok, p) { if (!tok || tok.length !== 43) return null; const k = A.sha(tok), m = memoire.get(k); if (m && m.t > Date.now()) return m.s; let s = await D.one('cc_client_sessions', { token_hash: k }); if (s && (s.project_id !== p.id || s.revoked_at || s.ended_at || new Date(s.expires_at) <= new Date())) s = null; if (s) { memoire.set(k, { s, t: Date.now() + 20000 }); if (memoire.size > 2000) memoire.delete(memoire.keys().next().value); } return s; }
const NON = /^(host|connection|keep-alive|transfer-encoding|te|upgrade|content-length|cookie|origin|referer|forwarded|via|expect|accept-encoding|x-forwarded-.*|x-real-ip|x-vercel-.*|x-matched-path|x-invocation.*|x-now-.*|proxy-.*|cf-.*)$/i;
const NONR = /^(x-frame-options|content-security-policy|content-encoding|content-length|transfer-encoding|connection|keep-alive|set-cookie|location|cache-control|cdn-cache-control|vercel-cdn-cache-control|strict-transport-security|access-control-.*|x-vercel-.*|server|age|alt-svc|report-to|nel)$/i;
const json = (res, c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
const versPage = (res, u) => { res.statusCode = 303; res.setHeader('Location', u); res.setHeader('Cache-Control', 'no-store'); res.end(); };
const poser = (res, l) => res.setHeader('Set-Cookie', l);
/* Témoins « partitionnés » : ils n'existent que dans 221 Digital. Un autre site qui afficherait cette adresse n'y aurait pas accès. */
const moi = (x, v, s) => `${C}=${v}; Path=/; Max-Age=${s}; HttpOnly; Secure; SameSite=None; Partitioned`;
const CADRE = () => `frame-ancestors 'self' ${BASE()}`;
/* Aide discrète dans la page de la boutique : saisit le code une seule fois, et prévient 221 Digital quand la personne se déconnecte par le bouton du gestionnaire */
const AIDE = (p) => { const t = p.settings.porte.type; let cle = ''; try { cle = 'sb-' + new URL(p.db_url).hostname.split('.')[0] + '-auth-token'; } catch (e) { /* sans base */ }
  /* Déconnexion faite en arrière-plan par le gestionnaire : le serveur la signale, la page de connexion revient aussitôt */
  const base = `(function(){var f=window.fetch;window.fetch=function(){return f.apply(this,arguments).then(function(r){if(r.headers.get('x-221-sortie'))location.replace('/__221/sortir');return r})}})();`;
  if (t === 'compte') return base + `(function(){var k=${JSON.stringify(cle)};if(!localStorage.getItem(k))return;var i=setInterval(function(){if(!localStorage.getItem(k)){clearInterval(i);location.replace('/__221/sortir')}},700)})()`;
  if (t === 'senluxe') return base + `(function(){var vu=false,fin=false;function lire(){var q=indexedDB.open('senluxe-gestionnaire',1);q.onupgradeneeded=function(){q.transaction.abort()};q.onsuccess=function(){var d=q.result,x;try{x=d.transaction('state').objectStore('state').get('admSession')}catch(e){return d.close()}x.onsuccess=function(){d.close();if(x.result&&x.result.token)vu=true;else if(vu&&!fin){fin=true;location.replace('/__221/sortir')}}}}setInterval(function(){if(document.visibilityState==='visible'&&!fin)lire()},1200)})()`;
  if (t === 'universel') return base + `(function(){var K='221:remplir',c=null;try{c=sessionStorage.getItem(K)}catch(e){}if(!c)return;var t0=Date.now(),i=setInterval(function(){if(Date.now()-t0>25000){clearInterval(i);sessionStorage.removeItem(K);return}var l=[].filter.call(document.querySelectorAll('input[type=password]'),function(e){return e.offsetParent!==null&&!e.disabled&&!e.readOnly});if(l.length!==1)return;clearInterval(i);sessionStorage.removeItem(K);var e=l[0];e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,c);c=null;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));setTimeout(function(){var f=e.form,b=(f||e.parentElement.parentElement||document).querySelector('button[type=submit],input[type=submit],button:not([type=button])')||(f||e.parentElement.parentElement||document).querySelector('button');if(f&&[].some.call(f.elements,function(x){return x.required&&!x.value}))return;if(b)b.click();else if(f&&f.requestSubmit)f.requestSubmit()},120)},150)})()`;
  return base; };
/* Ajoute l'aide au début de la page, sans attendre que la page soit entière */
const enTete = (d, x) => { const m = /<head\b[^>]*>/i.exec(d); return m ? d.slice(0, m.index + m[0].length) + x + d.slice(m.index + m[0].length) : null; };
const greffe = (x) => { let l = [], fait = false; return new Transform({ transform(c, e, ok) { if (fait) return ok(null, c); l.push(c); const b = Buffer.concat(l), i = b.toString('latin1'), y = enTete(i, x); if (y !== null || b.length > 65536) { fait = true; l = []; return ok(null, y === null ? b : Buffer.from(y, 'latin1')); } l = [b]; ok(); }, flush(ok) { if (!fait && l.length) this.push(Buffer.concat(l)); ok(); } }); };
const ENTRER = (n, nom) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${nom}</title><style nonce="${n}">body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070B18;color:#DCE6F7;font:400 16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}a{color:#7FC8FF}</style></head><body><p id="m">Ouverture de votre gestionnaire…</p><script nonce="${n}">(async function(){var t=location.hash.slice(1),m=document.getElementById('m');history.replaceState(null,'',location.pathname);function non(x){m.textContent=x+' ';var a=document.createElement('a');a.href=${JSON.stringify(BASE() + '/connexion?r=1')};a.textContent='Se reconnecter';m.append(a)}/* Version la plus récente du serveur : le catalogue publié et le brouillon partagé remplacent une copie plus ancienne de ce navigateur, qui est conservée à part */async function reprendre(x,req){var h={apikey:x.cle,'Content-Type':'application/json'},a=await Promise.all([fetch(x.url+'/rest/v1/senluxe_site_content?id=eq.main&select=payload,updated_at',{headers:h}).then(function(r){return r.ok?r.json():[]}),fetch(x.url+'/rest/v1/rpc/senluxe_get_draft',{method:'POST',headers:h,body:JSON.stringify({p_password:x.jeton})}).then(function(r){return r.ok?r.json():null})]),p=a[0][0],b=a[1]&&a[1].payload?a[1]:null;if(!p||!p.payload||!Array.isArray(p.payload.products))return;var tp=Date.parse(p.updated_at),tb=b?Date.parse(b.updated_at):0,t=Math.max(tp,tb),l=await req('readonly',function(s){return s.get('main')});if(l&&l.savedAt&&Date.parse(l.savedAt)>=t)return;if(l)await req('readwrite',function(s){return s.put(l,'main_avant_221')});await req('readwrite',function(s){return s.put({draft:tb>tp?b.payload:p.payload,published:p.payload,publishedAt:p.updated_at,savedAt:new Date(t).toISOString(),fileStamp:''},'main')})}try{var r=await fetch('/__221/echange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:t})}),j=await r.json();if(!r.ok)return non(j.error);if(j.module)try{localStorage.setItem('221:'+j.module[0],j.module[1])}catch(e){}var w=j.web;if(w&&w.remplir){sessionStorage.setItem('221:remplir',w.remplir)}else if(w&&w.local){for(var c in w.local)localStorage.setItem(c,w.local[c])}else if(w){try{var db=await new Promise(function(ok,ko){var q=indexedDB.open(w.base,1);q.onupgradeneeded=function(){q.result.createObjectStore(w.magasin)};q.onerror=ko;q.onsuccess=function(){ok(q.result)}}),req=function(m,f){return new Promise(function(ok,ko){var x=db.transaction(w.magasin,m),r=f(x.objectStore(w.magasin));x.oncomplete=function(){ok(r.result)};x.onerror=ko})};await req('readwrite',function(s){return s.put(w.valeur,w.cle)});if(w.reprise){m.textContent='Chargement de vos données…';try{await reprendre(w.reprise,req)}catch(e){console.warn('reprise',e)}}db.close()}catch(e){sessionStorage.setItem(w.secours,JSON.stringify(w.valeur))}}var ici=await fetch('/__221/ici');if(!ici.ok)return parent===window?non('Votre navigateur bloque l’ouverture du gestionnaire.'):parent.postMessage({source:'221',type:'bloque'},${JSON.stringify(BASE())});location.replace(j.vers)}catch(e){non('Le gestionnaire de cette boutique est temporairement indisponible. Veuillez réessayer.')}})()</script></body></html>`;
const corps = async (req, max) => { const l = []; let n = 0; for await (const x of req) { n += x.length; if (n > max) throw fail(413, 'Fichier trop volumineux.'); l.push(x); } return Buffer.concat(l); };
const chez = (p) => { const u = new URL(p.manager_url); return u.pathname + u.search + u.hash; };
/* Premier dossier du gestionnaire : certains témoins de session n'existent que là */
const racine = (p) => '/' + (new URL(p.manager_url).pathname.split('/')[1] || 'gestionnaire');
async function terminer(s) { const r = s.parent || s.id; await D.upd('cc_client_sessions', `or=(id.eq.${r},parent.eq.${r})&ended_at=is.null`, { ended_at: new Date().toISOString() }).catch(() => {}); memoire.clear(); }

/* Fin de session : le cadre prévient 221 Digital, qui affiche lui-même la page de connexion. Les brouillons locaux de Sen Luxe sont gardés, seule sa session est retirée. */
function finir(res, type, p) {
  const n = crypto.randomBytes(16).toString('base64'), sen = p.settings.porte.type === 'senluxe'; res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${n}'; ${CADRE()}`);
  res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Session terminée</title><script nonce="${n}">(function(){function fin(){if(parent===window)location.replace(${JSON.stringify(BASE() + '/connexion?r=1')});else parent.postMessage({source:'221',type:'${type}'},${JSON.stringify(BASE())})}try{${sen ? "sessionStorage.removeItem('slxSession');localStorage.removeItem('221:" + p.public_key + "');var q=indexedDB.open('senluxe-gestionnaire',1);q.onupgradeneeded=function(){q.result.createObjectStore('state')};q.onerror=fin;q.onsuccess=function(){var x=q.result.transaction('state','readwrite');x.objectStore('state').put(null,'admSession');x.oncomplete=x.onerror=fin};return" : 'localStorage.clear();sessionStorage.clear()'}}catch(e){}fin()})()</script>`);
}
async function servir(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow'); const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const u = new URL(req.url, 'http://x'); let chemin = u.pathname; if (u.searchParams.has('p221')) { chemin = '/' + u.searchParams.get('p221').replace(/^\/+/, ''); u.search = u.search.slice(1).split('&').filter((x) => !/^p221=/.test(x)).join('&'); }
  const nav = req.method === 'GET' && /text\/html/.test(req.headers.accept || '');
  try {
    if (chemin === '/__221/presence') return json(res, 200, { passerelle: '221' });
    const p = await boutique(host), x = porte(p); if (!x) return json(res, 404, { error: 'Adresse inconnue.' });
    if (chemin === '/__221/aide.js') { res.statusCode = 200; res.setHeader('Content-Type', 'application/javascript; charset=utf-8'); res.setHeader('Cache-Control', 'private, max-age=300'); return res.end(AIDE(p)); }
    const o = req.headers.origin; if (o ? o !== adresse(x) : !['GET', 'HEAD'].includes(req.method)) throw fail(403, 'Origine refusée.', 'csrf');
    if (chemin === '/__221/entrer') { const n = crypto.randomBytes(16).toString('base64'); res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${n}'; style-src 'nonce-${n}'; connect-src 'self'${p.settings.porte.type === 'senluxe' && p.db_url ? ' ' + new URL(p.db_url).origin : ''}; ${CADRE()}; base-uri 'none'`); return res.end(ENTRER(n, p.name.replace(/[<>&"]/g, ''))); }
    if (chemin === '/__221/echange' && req.method === 'POST') {
      let t = ''; try { t = String(JSON.parse(await corps(req, 2000)).t || ''); } catch (e) { if (e.pub) throw e; }
      const [b] = t.length === 43 ? await D.del2('cc_passages', `ticket_hash=eq.${A.sha(t)}&project_id=eq.${p.id}`) : []; if (!b || new Date(b.expires_at) <= new Date()) throw fail(401, 'Ce lien d’ouverture a expiré.', 'auth');
      const r = await D.one('cc_client_sessions', { id: b.session_id }); if (!r || r.revoked_at || r.ended_at || p.status !== 'active' || p.access_status !== 'active') throw fail(401, 'Session expirée.', 'auth');
      const c = decouvrir(t, b.contenu), fin = Math.min(Date.now() + c.secondes * 1000, Date.parse(r.expires_at)), k = A.token(), m = A.token(), l = { project_id: p.id, parent: r.parent || r.id, source: 'gestionnaire', compte: r.compte || '', ip: A.ipOf(req), ua: A.uaOf(req), expires_at: new Date(fin).toISOString() };
      await D.ins('cc_client_sessions', { ...l, token_hash: A.sha(k) }); await D.ins('cc_client_sessions', { ...l, token_hash: A.sha(m) });
      poser(res, [...c.cookies, moi(x, k, Math.max(60, Math.round((fin - Date.now()) / 1000)))]); return json(res, 200, { web: c.web || null, module: [p.public_key, m], vers: chez(p) });
    }
    const s = p.status === 'active' && p.access_status === 'active' ? await session(A.cookies(req)[C], p) : null;
    if (!s && chemin === '/__221/sortir') return finir(res, 'sortie', p);
    if (!s) { if (nav || chemin === '/__221/reprendre') return finir(res, 'reconnexion', p); throw fail(401, 'Session expirée. Reconnectez-vous sur 221 Digital.', 'auth'); }
    if (chemin === '/__221/ici') return json(res, 200, { ok: true });
    if (chemin === '/__221/reprendre') return versPage(res, chez(p));
    if (chemin.endsWith('/__221/sortir')) { await terminer(s); const l = [moi(x, '', 0)], rac = racine(p); for (const n of new Set(String(req.headers.cookie || '').split(';').map((y) => y.trim().split('=')[0]))) if (n && n !== C) l.push(...['/', rac].map((y) => `${n}=; Path=${y}; Max-Age=0; Secure; SameSite=None; Partitioned`)); poser(res, l); return finir(res, 'sortie', p); }
    if (chemin.startsWith('/__221/')) throw fail(404, 'Page inconnue.');
    /* « /_b/ » : page d'accueil de la boutique, demandée par les aperçus du gestionnaire */
    if (chemin.startsWith('/_b/')) chemin = chemin.slice(3);
    const origine = new URL(p.manager_url).origin, cible = new URL(origine); cible.pathname = chemin; cible.search = u.search; if (cible.origin !== origine) throw fail(400, 'Adresse invalide.');
    const h = {}; for (const [k, v] of Object.entries(req.headers)) if (!NON.test(k) && v !== undefined) h[k] = String(v); const ck = String(req.headers.cookie || '').split(';').map((y) => y.trim()).filter((y) => y && !y.startsWith(C + '=')); if (ck.length) h.cookie = ck.join('; ');
    if (o) h.origin = origine; if (req.headers.referer) try { const r = new URL(req.headers.referer); h.referer = origine + r.pathname + r.search; } catch (e) { /* référence illisible */ }
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await corps(req, 6e6);
    let r; try { r = await fetch(cible, { method: req.method, headers: h, body, redirect: 'manual', signal: AbortSignal.timeout(50000) }); } catch (e) { throw panne(); }
    for (const [k, v] of r.headers) if (!NONR.test(k)) res.setHeader(k, v);
    { const y = (r.headers.get('content-security-policy') || '').split(';').map((z) => z.trim()).filter((z) => z && !/^frame-ancestors/i.test(z)); res.setHeader('Content-Security-Policy', [...y, CADRE()].join('; ')); }
    const cc = r.headers.get('cache-control') || '', html = /text\/html/.test(r.headers.get('content-type') || ''); res.setHeader('Cache-Control', !html && r.status === 200 && req.method === 'GET' && /[?&]v=[\w.-]{4,}/.test(u.search) && /\.(js|css|woff2?|png|jpe?g|webp|svg)$/.test(chemin) ? 'private, max-age=31536000, immutable' : html || !/max-age=[1-9]/.test(cc) || /no-store/.test(cc) ? 'private, no-store' : 'private, ' + cc.split(',').map((y) => y.trim()).filter((y) => y && !/^(public|private|s-maxage|stale)/i.test(y)).join(', '));
    const t = poses(r), noms = ck.map((y) => y.split('=')[0]), sorti = t.some((y) => y.fini && noms.includes(y.n)) && !t.some((y) => !y.fini);
    const l = t.map((y) => y.raw); if (sorti) { await terminer(s); l.push(moi(x, '', 0)); if (!nav) res.setHeader('X-221-Sortie', '1'); } if (l.length) poser(res, l);
    const loc = r.headers.get('location'); if (sorti && nav) return finir(res, 'sortie', p);
    if (loc) { let n = loc; try { const y = new URL(loc, cible); n = y.origin === origine ? y.pathname + y.search + y.hash : y.href; } catch (e) { /* laissée telle quelle */ } res.setHeader('Location', n); }
    res.statusCode = r.status; if (!r.body || req.method === 'HEAD' || [204, 304].includes(r.status)) return res.end();
    const aide = html && r.status === 200 && nav ? '<script src="/__221/aide.js"></script>' : '';
    /* Module 221 : messages et présence, ajoutés à la page du gestionnaire seulement */
    if (html && r.status === 200 && !/script-src|default-src/.test(r.headers.get('content-security-policy') || '') && chemin.replace(/\/$/, '') === new URL(p.manager_url).pathname.replace(/\/$/, '')) { const d0 = await r.text(), d = (aide && enTete(d0, aide)) || d0, i = d.lastIndexOf('</body>'), z = `<script src="${BASE()}/centre/221.js" data-boutique="${p.public_key}" data-gestionnaire defer></script>`; return res.end(i < 0 ? d : d.slice(0, i) + (/data-gestionnaire/.test(d) ? '' : z) + d.slice(i)); }
    await new Promise((ok) => { const f = Readable.fromWeb(r.body); f.on('error', () => { res.destroy(); ok(); }); res.on('close', () => { f.destroy(); ok(); }); (aide ? f.pipe(greffe(aide)) : f).pipe(res).on('finish', ok); });
  } catch (e) {
    if (res.headersSent) return res.destroy(); if (!e.pub) { console.error('[passerelle]', e.message); D.ins('cc_errors', { source: 'passerelle', message: String(e.message).slice(0, 300) }).catch(() => {}); e = panne(); }
    if (nav) { res.statusCode = e.status; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); return res.end(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gestionnaire</title><body style="font:16px/1.5 system-ui;display:grid;place-items:center;min-height:90vh;text-align:center"><div><p>${e.message}</p><p><a href="">Réessayer</a> · <a href="${BASE()}/connexion?r=1">Se reconnecter</a></p></div>`); }
    return json(res, e.status, { ok: false, error: e.message, code: e.code || '' });
  }
}
/* L'adresse d'ouverture arrive-t-elle bien ici ? */
async function rattachee(host) { if (process.env.CC_BASE_ESSAI && /\.localhost:/.test(host)) return; let j = null; try { j = await lireJson(await aller(adresse({ host }) + '/__221/presence')); } catch (e) { /* injoignable */ } if (!j || j.passerelle !== '221') throw fail(400, `L’adresse d’ouverture ${host} n’est pas encore rattachée au projet 221 Digital dans Vercel.`); }
module.exports = { parCompte, local, canonique, detecter, attribuer, rattachee, TYPES, porte, adresse, ouvrir, billet, servir, oublier, formulaire, verifier: (p) => TYPES[p.settings.porte.type].verifier(p) };
