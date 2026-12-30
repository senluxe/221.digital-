'use strict';
const crypto = require('crypto');
const D = require('./db');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const PROD_COOKIE = !!process.env.VERCEL;
const C_ADMIN = (PROD_COOKIE ? '__Host-' : '') + 'centre221', C_SHOP = (PROD_COOKIE ? '__Host-' : '') + 'boutique221';

function hashCode(code) { const salt = crypto.randomBytes(16); return 'scrypt$32768$8$1$' + salt.toString('base64') + '$' + crypto.scryptSync(String(code), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 67108864 }).toString('base64'); }
function verifyCode(code, stored) {
  try { const [a, N, r, p, s, h] = String(stored).split('$'); if (a !== 'scrypt') return false; const want = Buffer.from(h, 'base64');
    return crypto.timingSafeEqual(crypto.scryptSync(String(code), Buffer.from(s, 'base64'), want.length, { N: +N, r: +r, p: +p, maxmem: 67108864 }), want); } catch (e) { return false; }
}
const DUMMY = hashCode('x'.repeat(20));   // même durée de calcul quand le compte n'existe pas
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genCode = (groups = 3) => Array.from({ length: groups }, () => Array.from({ length: 4 }, () => ABC[crypto.randomInt(ABC.length)]).join('')).join('-');
function weak(code, min) { const c = String(code || ''); if (c.length < min) return `Le code doit contenir au moins ${min} caractères.`; if (c.length > 200) return 'Code trop long.'; if (new Set(c).size < 5) return 'Code trop simple.'; return ''; }

/* Codes des clients : chiffres seulement. 8 chiffres au hasard ; le nombre d'essais est limité par adresse et par compte. */
const suite = (c) => [1, -1].some((s) => [...c].every((x, i) => !i || (Number(x) - Number(c[i - 1]) + 10) % 10 === (s + 10) % 10));
function weakNum(code) { const c = String(code || ''); if (!/^\d+$/.test(c)) return 'Le code est composé uniquement de chiffres.'; if (c.length < 6) return 'Le code doit contenir au moins 6 chiffres.'; if (c.length > 20) return 'Code trop long : 20 chiffres maximum.'; if (new Set(c).size < 4 || suite(c) || /^(\d{2,5})\1+$/.test(c)) return 'Code trop facile à deviner : évitez les suites et les répétitions.'; return ''; }
function genNum(n = 8) { for (;;) { const c = Array.from({ length: n }, () => crypto.randomInt(10)).join(''); if (!weakNum(c)) return c; } }

/* Code administrateur : l'adresse est publique, le code doit donc résister seul */
function weakAdmin(code) { const c = String(code || ''), w = weak(c, 12); if (w) return w; if (!/\p{L}/u.test(c) || !/\d/.test(c)) return 'Mélangez des lettres et des chiffres.'; if (/221\W*digital|azerty|qwerty|password|motdepasse|12345/i.test(c)) return 'Ce code est trop facile à deviner.'; return ''; }

const ipOf = (req) => String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim().slice(0, 60);
const uaOf = (req) => String(req.headers['user-agent'] || '').slice(0, 200);
function cookies(req) { const o = {}; String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) { try { o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) { /* ignoré */ } } }); return o; }
function setCookie(res, name, value, maxAge, same) { const prev = res.getHeader('Set-Cookie') || []; res.setHeader('Set-Cookie', [].concat(prev, `${name}=${value}; Path=/; HttpOnly; SameSite=${same}; Max-Age=${Math.floor(maxAge)}${PROD_COOKIE ? '; Secure' : ''}`)); }

/* Limitation : 5 échecs par identifiant+adresse, 20 par adresse, en 15 minutes */
async function guard(scope, identifier, req) {
  const since = new Date(Date.now() - 900000).toISOString(), ip = ipOf(req);
  const rows = await D.q('cc_logins', `scope=eq.${scope}&ok=eq.false&ip=eq.${D.e(ip)}&created_at=gte.${since}&select=identifier&limit=30`);
  if (rows.length >= 20 || rows.filter((r) => r.identifier === identifier).length >= 5) throw D.fail(429, 'Trop de tentatives. Réessayez dans 15 minutes.', 'locked');
}
const log = (scope, req, ok, identifier, project_id, reason) => D.ins('cc_logins', { scope, ok, identifier: String(identifier).slice(0, 80), project_id: project_id || null, reason: reason || '', ip: ipOf(req), ua: uaOf(req) });

const admin = () => D.one('cc_admins', { singleton: true });
async function openAdmin(req, res, a) {
  const t = token(), exp = new Date(Date.now() + a.session_hours * 3600000);
  await D.ins('cc_admin_sessions', { admin_id: a.id, token_hash: sha(t), ip: ipOf(req), ua: uaOf(req), expires_at: exp.toISOString() });
  setCookie(res, C_ADMIN, t, a.session_hours * 3600, 'Strict');
}
/* Un seul code. Au-delà de 60 échecs en 15 minutes, toutes adresses confondues, chaque essai est ralenti. */
const ME = 'administrateur';
async function slow() { const rows = await D.q('cc_logins', `scope=eq.admin&ok=eq.false&created_at=gte.${new Date(Date.now() - 900000).toISOString()}&select=id&limit=60`); if (rows.length >= 60) await new Promise((r) => setTimeout(r, 3000)); }
async function loginAdmin(req, res, b) {
  await guard('admin', ME, req); await slow();
  const a = await admin(), ok = verifyCode(b.code || '', a ? a.code_hash : DUMMY) && a;
  if (!ok) { await log('admin', req, false, ME, null, 'code incorrect'); throw D.fail(401, 'Code incorrect.', 'bad'); }
  await openAdmin(req, res, a); await log('admin', req, true, ME, null, 'connexion'); return a;
}
async function adminSession(req) {
  const t = cookies(req)[C_ADMIN]; if (!t || t.length !== 43) return null;
  const s = await D.one('cc_admin_sessions', { token_hash: sha(t) });
  if (!s || s.revoked_at || new Date(s.expires_at) <= new Date()) return null;
  if (Date.now() - new Date(s.last_seen) > 60000) await D.upd('cc_admin_sessions', { id: s.id }, { last_seen: new Date().toISOString() });
  return s;
}
/* Écriture : en-tête propre à l'application + même origine (anti-CSRF) */
function sameOrigin(req) {
  if (req.headers['x-centre'] !== '1') throw D.fail(403, 'Requête refusée.', 'csrf');
  const o = req.headers.origin; if (o) { let h = ''; try { h = new URL(o).host; } catch (e) { /* */ } if (h !== (req.headers['x-forwarded-host'] || req.headers.host)) throw D.fail(403, 'Origine refusée.', 'csrf'); }
}
const fresh = (s) => { if (Date.now() - new Date(s.reauth_at) > 600000) throw D.fail(403, 'Confirmez votre code pour cette action sensible.', 'reauth'); };

module.exports = { sha, token, hashCode, verifyCode, genCode, genNum, weakNum, weak, weakAdmin, ME, slow, ipOf, uaOf, cookies, setCookie, guard, log, admin, openAdmin, loginAdmin, adminSession, sameOrigin, fresh, C_ADMIN, C_SHOP, DUMMY };
