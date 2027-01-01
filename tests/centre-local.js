'use strict';
/* Serveur local de test : base Postgres locale + PostgREST, mêmes fichiers qu'en ligne. Jamais la production. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const secret = 'x'.repeat(40), b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (role) => { const h = b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ role }); return h + '.' + crypto.createHmac('sha256', secret).update(h).digest('base64url'); };
function start(port = 4400) {
  const files = new Map();
  const supa = http.createServer((q, s) => {
    const chunks = []; q.on('data', (c) => chunks.push(c)).on('end', () => {
      const data = Buffer.concat(chunks);
      if (q.url.startsWith('/storage/v1') && q.url.includes('centre-infra')) { const p = q.url.split('centre-infra')[1]; if (q.method === 'POST') { files.set('infra' + p, data); return s.end('{}'); } if (q.method === 'DELETE') { for (const x of JSON.parse(data).prefixes) files.delete('infra/' + x); return s.end('[]'); } const f = files.get('infra' + p); if (!f) { s.statusCode = 404; return s.end('{}'); } return s.end(f); }
      if (q.url.startsWith('/storage/v1')) { const j = (o) => { s.setHeader('Content-Type', 'application/json'); s.setHeader('Access-Control-Allow-Origin', '*'); s.setHeader('Access-Control-Allow-Headers', '*'); s.setHeader('Access-Control-Allow-Methods', '*'); s.end(JSON.stringify(o)); }; const p = q.url.split('centre-prive/')[1]; if (q.method === 'OPTIONS') return j({}); if (q.url.includes('/upload/sign/') && q.method === 'POST') return j({ url: '/object/upload/sign/centre-prive/' + p + '?token=t' }); if (q.method === 'PUT') { files.set(p.split('?')[0], data); return j({}); } if (q.method === 'DELETE') return j([]); if (q.url.endsWith('/bucket/centre-prive')) return j({ id: 'centre-prive' }); if (q.url.includes('/info/')) { if (!files.has(p)) { s.statusCode = 404; return j({}); } return j({ size: 1 }); } if (q.method === 'POST') return j({ signedURL: '/object/read/centre-prive/' + p + '?token=t' }); s.end(files.get(p.split('?')[0]) || ''); return; }
      const r = http.request({ port: 5545, path: q.url.replace('/rest/v1', ''), method: q.method, headers: { ...q.headers, host: 'x' } }, (x) => { s.writeHead(x.statusCode, x.headers); x.pipe(s); }); r.on('error', () => { s.statusCode = 502; s.end('{}'); }); r.end(data);
    });
  }).listen(port + 1);
  process.env.SUPABASE_URL = `http://localhost:${port + 1}`; process.env.SUPABASE_SECRET_KEY = jwt('service_role'); process.env.CC_BASE = process.env.CC_BASE_LOCALE || `http://localhost:${port}`; process.env.CC_BASE_ESSAI = '1'; process.env.CC_SITE = process.env.CC_SITE || 'non'; process.env.LOCAL_STORE_DIR = process.env.LOCAL_STORE_DIR || '/tmp/ccblob';
  const api = require('../api/centre'), legacy = require('../api/index'), gestion = require('../api/gestion'), passerelle = require('../api/passerelle'); const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const web = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x'); if (/^[a-z0-9-]+\.(localhost|autre\.test)(:|$)/.test(q.headers.host || '')) { if (['/', '/index.html'].includes(u.pathname)) { s.statusCode = 307; s.setHeader('Location', '/_b' + u.pathname + u.search); return s.end(); } q.url = '/api/passerelle?p221=' + encodeURIComponent(u.pathname) + (u.search ? '&' + u.search.slice(1) : ''); return passerelle(q, s); } if (u.pathname.startsWith('/api/centre')) return api(q, s); if (u.pathname === '/api/gestion') return gestion(q, s); if (u.pathname === '/admin') { q.url = '/api/centre?c=page&' + u.search.slice(1); return api(q, s); }
    if (u.pathname.startsWith('/api/')) { return legacy(q, s); } const gm = /^\/gestionnaire(?:\/([^/]*))?$/.exec(u.pathname); if (gm) { q.url = '/api/index?r=g/' + (gm[1] || 'page'); return legacy(q, s); }
    let f = { '/boutique': '/centre/boutique.html', '/connexion': '/centre/boutique.html', [u.pathname.startsWith('/espace/') ? u.pathname : '/_']: '/centre/boutique.html', '/': '/index.html' }[u.pathname] || u.pathname; f = path.join(root, 'public', f);
    if (!f.startsWith(path.join(root, 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end('404'); } s.setHeader('Content-Type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(s);
  }).listen(port);
  return { web, supa, jwt, base: `http://localhost:${port}`, close: () => { web.close(); supa.close(); web.closeAllConnections(); supa.closeAllConnections(); } };
}
module.exports = { start, secret, jwt };
if (require.main === module) { require('./faux-services').start((+process.argv[2] || 4400) + 9); const s = start(+process.argv[2] || 4400); console.log('Prêt', s.base); }
