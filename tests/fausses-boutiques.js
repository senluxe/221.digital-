'use strict';
/* Petits gestionnaires d'essai, au même comportement que les vrais : formulaire (cookie Strict), API avec contrôle d'origine, base Supabase. */
const http = require('http'), crypto = require('crypto');
const lire = (q) => new Promise((ok) => { let b = ''; q.on('data', (c) => { b += c; }).on('end', () => ok(b)); });
const ck = (q) => Object.fromEntries(String(q.headers.cookie || '').split(';').map((s) => s.trim().split('=')));
const FORM = '<form method="post" action=""><input type="hidden" name="jeton" value="a&amp;b"><input name="code" type="password"></form>';
const etat = { panne: false, vus: [], limite: false };
function formulaire(port, nom, code) {
  const ses = new Set(); return http.createServer(async (q, s) => {
    const u = new URL(q.url, 'http://x'), b = await lire(q), ok = ses.has(ck(q).sid); etat.vus.push({ nom, m: q.method, u: q.url, h: q.headers, b }); if (etat.panne) { s.statusCode = 500; return s.end('non'); } if (etat.limite && q.method === 'POST') { s.statusCode = 429; return s.end(); }
    if (u.pathname === '/gestionnaire') { s.setHeader('Content-Type', 'text/html; charset=utf-8'); if (q.method === 'POST') { const f = new URLSearchParams(b); if (f.get('jeton') !== 'a&b' || f.get('code') !== code) { s.statusCode = 401; return s.end(FORM); } const id = crypto.randomUUID(); ses.add(id); s.statusCode = 303; s.setHeader('Set-Cookie', `sid=${id}; Domain=localhost; Path=/; Max-Age=3600; HttpOnly; SameSite=Strict`); s.setHeader('Location', '/gestionnaire'); return s.end(); } if (u.searchParams.has('sortie')) { s.statusCode = 303; s.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0'); s.setHeader('Location', '/gestionnaire'); return s.end(); } return s.end(ok ? `<html><body><h1>GESTIONNAIRE ${nom}</h1></body></html>` : FORM); }
    if (u.pathname === '/api/produits') { if (!ok) { s.statusCode = 401; return s.end('{}'); } s.setHeader('Content-Type', 'application/json'); s.setHeader('Cache-Control', 'public, s-maxage=600, max-age=0'); return s.end(JSON.stringify({ nom, recu: b, m: q.method, q: u.search, origine: q.headers.origin || null })); }
    if (u.pathname === '/image.webp') { s.setHeader('Content-Type', 'image/webp'); s.setHeader('Cache-Control', 'public, max-age=3600'); return s.end(Buffer.from([1, 0, 255, 254, 10])); } if (u.pathname === '/index.html') { s.setHeader('Content-Type', 'text/html'); return s.end('ACCUEIL ' + nom); }
    s.statusCode = 404; s.end('404');
  }).listen(port);
}
function supabase(port, code) { let n = 0; return http.createServer(async (q, s) => { const b = JSON.parse(await lire(q) || '{}'); s.setHeader('Content-Type', 'application/json'); if (q.headers.apikey !== 'cle_publique') { s.statusCode = 401; return s.end('{}'); } if (/senluxe_admin_login$/.test(q.url)) { if (n >= 10) return s.end('{"ok":false,"locked":true}'); if (b.p_password !== code) { n++; return s.end('{"ok":false,"error":"incorrect"}'); } return s.end(JSON.stringify({ ok: true, token: 'slt_essai', expires_at: new Date(Date.now() + 43200000).toISOString(), must_change: etat.provisoire === true })); } s.statusCode = 403; s.end('{"message":"Session administrateur invalide ou expirée."}'); }).listen(port); }
module.exports = { formulaire, supabase, etat };
