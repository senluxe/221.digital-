'use strict';
/* Double authentification TOTP (RFC 6238, SHA-1, 30 s, 6 chiffres). Aucune clé ici : seulement l'alphabet base32. */
const crypto = require('crypto');
const B32 = [...Array(26).keys()].map((i) => String.fromCharCode(65 + i)).join('') + '234567';
const newTotp = () => Array.from(crypto.randomBytes(32), (b) => B32[b & 31]).join('');
function unb32(s) { let bits = 0, v = 0; const out = []; for (const c of s) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; out.push((v >>> bits) & 255); } } return Buffer.from(out); }
function totpAt(key, step) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', unb32(key)).update(b).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0'); }
function totpOk(key, code, now = Date.now()) { const c = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(c)) return false; const s = Math.floor(now / 30000); return [s, s - 1, s + 1].some((x) => crypto.timingSafeEqual(Buffer.from(totpAt(key, x)), Buffer.from(c))); }
const totpUri = (key, name) => `otpauth://totp/${encodeURIComponent('221 Digital:' + name)}?${new URLSearchParams({ secret: key, issuer: '221 Digital' }).toString().replace(/\+/g, '%20')}`;
module.exports = { newTotp, totpAt, totpOk, totpUri };
