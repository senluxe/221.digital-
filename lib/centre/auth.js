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

/* Limitation propre à 221 Digital : 5 échecs par identifiant+adresse, 20 par adresse. L'attente dure 3 minutes, et le message donne le temps exact qui reste. */
const ATTENTE = 180000, ESSAIS = 5, PAR_IP = 20;
async function guard(scope, identifier, req) {
  const since = new Date(Date.now() - ATTENTE).toISOString(), ip = ipOf(req);
  /* Une connexion réussie remet à zéro le compteur de ce compte sur cette adresse, jamais celui de l'adresse entière */
  const w = `scope=eq.${scope}&ip=eq.${D.e(ip)}&created_at=gte.${since}&select=identifier,created_at&order=created_at.desc`, [rows, bon] = await Promise.all([D.q('cc_logins', w + '&ok=eq.false&limit=60'), D.q('cc_logins', w + `&ok=eq.true&identifier=eq.${D.e(String(identifier).slice(0, 80))}&limit=1`)]);
  const mien = rows.filter((r) => r.identifier === String(identifier).slice(0, 80) && (!bon.length || r.created_at > bon[0].created_at)), fin = (l, n) => l.length >= n ? new Date(l[n - 1].created_at).getTime() + ATTENTE - Date.now() : 0, reste = Math.ceil(Math.max(fin(mien, ESSAIS), fin(rows, PAR_IP)) / 1000);
  if (reste > 0) throw Object.assign(D.fail(429, `${mien.length >= ESSAIS ? ESSAIS + ' codes incorrects de suite' : 'Trop de codes incorrects depuis cette connexion Internet'}. Par sécurité, 221 Digital vous fait attendre : réessayez dans ${duree(reste)}.`, 'locked'), { attendre: reste });
  return ESSAIS - mien.length;
}
const duree = (s) => s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ' ' + String(s % 60).padStart(2, '0') + ' s' : ''}`;
/* Après un code refusé : dire combien d'essais restent, ou commencer l'attente tout de suite */
async function incorrect(scope, identifier, req, texte = 'Code incorrect.') { let n; try { n = await guard(scope, identifier, req); } catch (e) { return e; } return D.fail(401, n <= 2 ? `${texte} Encore ${n} essai${n > 1 ? 's' : ''} avant une attente de 3 minutes.` : texte, 'bad'); }
const log = (scope, req, ok, identifier, project_id, reason) => D.ins('cc_logins', { scope, ok, identifier: String(identifier).slice(0, 80), project_id: project_id || null, reason: reason || '', ip: ipOf(req), ua: uaOf(req) });

const admin = () => D.one('cc_admins', { singleton: true });
/* Le code qui vient d'être vérifié est gardé chiffré dans le coffre, pour la note « Code d'accès du gestionnaire ». Un incident ici n'empêche jamais d'entrer. */
async function garder(a, code) { if (!a || a.code_vault) return; try { const v = await D.rpc('cc_vault_put', { p_old: null, p_name: 'cc:acces', p_value: code }), [x] = await D.upd('cc_admins', `id=eq.${a.id}&code_vault=is.null&code_hash=eq.${D.e(a.code_hash)}`, { code_vault: v }); if (!x) await D.rpc('cc_vault_del', { p_id: v }); } catch (e) { await D.ins('cc_errors', { source: 'note du code', message: 'Copie chiffrée non enregistrée' }).catch(() => {}); } }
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
  if (!ok) { await log('admin', req, false, ME, null, 'code incorrect'); const e = await incorrect('admin', ME, req); throw Object.assign(D.fail(401, e.message, 'bad'), { attendre: e.attendre }); }
  await garder(a, b.code); await openAdmin(req, res, a); await log('admin', req, true, ME, null, 'connexion'); return a;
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

module.exports = { sha, token, hashCode, verifyCode, genCode, genNum, weakNum, weak, weakAdmin, ME, slow, incorrect, garder, ATTENTE, ipOf, uaOf, cookies, setCookie, guard, log, admin, openAdmin, loginAdmin, adminSession, sameOrigin, fresh, C_ADMIN, C_SHOP, DUMMY };
