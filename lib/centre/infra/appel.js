'use strict';
/* Appels aux API officielles des fournisseurs. Un jeton n'apparaît jamais dans un message, un journal ou une réponse. */
const D = require('../db');
const API = { supabase: 'https://api.supabase.com', neon: 'https://console.neon.tech/api/v2', vercel: 'https://api.vercel.com', github: 'https://api.github.com', cloudflare: 'https://api.cloudflare.com/client/v4', hostinger: 'https://developers.hostinger.com' };
const base = (p) => D.env('CC_API_' + p.toUpperCase()) || API[p];
const NOMS = { supabase: 'Supabase', neon: 'Neon', vercel: 'Vercel', github: 'GitHub', cloudflare: 'Cloudflare', hostinger: 'Hostinger' };
/* lisible : peut être montré tel quel. definitif : recommencer ne changera rien. */
const err = (m, o = {}) => Object.assign(new Error(m), { lisible: true, ...o });
const net = (s) => String(s || '').replace(/\b(sbp_|gh[a-z]_|github_pat_|vcp_|napi_|eyJ|sb_secret_|re_)[\w.-]{6,}/g, '…').replace(/postgres(ql)?:\/\/\S+/g, '…').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
const dire = (t) => { try { const j = JSON.parse(t); const m = j.message || (j.error && (j.error.message || j.error)) || (Array.isArray(j.errors) && j.errors.map((x) => x.message || x.detail || x).join(' ; ')) || ''; return net(typeof m === 'string' ? m : JSON.stringify(m)); } catch (e) { return net(t).slice(0, 160); } };
async function appel(p, tok, chemin, { method = 'GET', body, brut, headers, delai = 25000, permis = [], flux, url } = {}) {
  let r; const h = { Accept: 'application/json', 'User-Agent': '221-digital-centre', ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(p === 'github' ? { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } : {}), ...headers }, form = typeof FormData !== 'undefined' && body instanceof FormData, bin = Buffer.isBuffer(body) || body instanceof Uint8Array;
  if (body !== undefined && !form && !bin && !h['Content-Type']) h['Content-Type'] = 'application/json';
  try { r = await fetch(url || base(p) + chemin, { method, headers: h, body: body === undefined ? undefined : form || bin ? body : JSON.stringify(body), redirect: 'follow', signal: AbortSignal.timeout(delai) }); }
  catch (e) { throw err(`${NOMS[p] || p} ${e.name === 'TimeoutError' ? 'met trop de temps à répondre' : 'est injoignable'}`, { code: 0, panne: true }); }
  if (!r.ok && !permis.includes(r.status)) {
    const t = await r.text().catch(() => ''), m = dire(t), N = NOMS[p] || p;
    if (r.status === 429 || (r.status === 403 && /rate limit/i.test(m))) throw err(`${N} demande d’attendre avant de continuer`, { code: 429, attendre: Math.min(900, Number(r.headers.get('retry-after')) || 60) });
    if (r.status === 402 || /account (was|has been|is) suspended|team .{0,40}(blocked|paused)|fair use limits|exceed_\w*_quota|restricted due to/i.test(m)) throw err(`${N} a suspendu cet espace : ${m || 'paiement ou limite atteinte'}`, { code: r.status, suspendu: true, definitif: true });
    if (r.status === 401) throw err(`${N} refuse le jeton : il est expiré ou a été retiré`, { code: 401, definitif: true, cle: true });
    if (r.status >= 500) throw err(`${N} ne répond pas correctement (${r.status})`, { code: r.status, panne: true });
    throw err(`${N} refuse${r.status === 403 ? ' : droit manquant' : r.status === 404 ? ' : introuvable ou droit manquant' : ''}${m ? '. Réponse : ' + m : ''}`, { code: r.status, definitif: true });
  }
  if (brut) return r; if (flux) return r; if (r.status === 204) return null; const t = await r.text(); if (!t) return null; try { return JSON.parse(t); } catch (e) { return t; }
}
/* Toutes les pages d'une liste */
async function pages(f, max = 20) { const out = []; let c = null; for (let i = 0; i < max; i++) { const r = await f(c, i); out.push(...r.l); if (!r.suite) return out; c = r.suite; } out.incomplet = true; return out; }
async function parLots(l, n, f) { const out = []; for (let i = 0; i < l.length; i += n) out.push(...await Promise.all(l.slice(i, i + n).map(f))); return out; }
const doux = (p, d) => p.catch((e) => { if (e.cle || e.suspendu || e.panne) throw e; return d; });
module.exports = { appel, pages, parLots, doux, err, net, base, NOMS, e: encodeURIComponent };
