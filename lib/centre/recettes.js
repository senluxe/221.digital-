'use strict';
/* Recettes d'optimisation : des transformations de fichiers, calculées à partir du code réel du site. Aucune ne change un texte, un prix, une commande ou une base.
   Chaque recette vérifie que le code est bien celui qu'elle connaît ; sinon elle s'arrête et le dit. */
const crypto = require('crypto');
const arret = (m) => Object.assign(new Error(m), { lisible: true, definitif: true });
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'font/woff2': 'woff2' };
/* Médias écrits dans la page (base64) → vrais fichiers. Le nom est l'empreinte du contenu : il peut rester en cache pour toujours. Les petits médias restent dans la page. */
function sortir(texte, dossier, min = 4096) {
  const f = new Map(); const t = texte.replace(/data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})/g, (m, type, b) => { const e = EXT[type]; if (!e || b.length < min || type === 'image/svg+xml') return m; const buf = Buffer.from(b, 'base64'), n = `${dossier}/${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20)}.${e}`; f.set(n, buf); return '/' + n; });
  return { texte: t, medias: f };
}
const CACHE = { source: '/medias/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }, { key: 'X-Content-Type-Options', value: 'nosniff' }] };
const json = (o) => JSON.stringify(o, null, 2) + '\n';
/* Texte d'un gabarit JavaScript sans variable : seules les échappées simples sont admises */
function gabarit(src, nom) { const m = new RegExp('const ' + nom + ' = `([^`]*)`;').exec(src); if (!m || /\$\{/.test(m[1])) throw arret('Le code de la page d’accueil a changé : la correction doit être revue avant d’être appliquée.'); return m[1].replace(/\\(.)/gs, (x, c) => { if (!'\\/`$\'"'.includes(c)) throw arret('Le code de la page d’accueil contient une écriture inattendue.'); return c; }); }
const RECETTES = {
  'luxury-accueil': {
    depot: 'pape2000/221-LUXURY-', lire: ['static-index.html', 'api/public.js', 'vercel.json'],
    titre: '221 LUXURY : page d’accueil allégée et servie sans fonction',
    constat: 'La page d’accueil contient toutes ses photos et vidéos dans son code. Elle passe par une fonction à chaque visite et n’est jamais gardée en cache.',
    effet: 'Les photos et vidéos deviennent des fichiers gardés en cache. La page ne consomme plus de transfert d’origine.',
    risque: 'Faible : mêmes textes, mêmes photos, mêmes commandes. L’ancienne version reste dans l’historique et peut être remise.',
    faire(src) {
      const pub = src['api/public.js'].toString('utf8'), html = src['static-index.html'].toString('utf8'), v = JSON.parse(src['vercel.json'].toString('utf8')), pre = gabarit(pub, 'prelude'), inj = gabarit(pub, 'injection');
      const r = (v.rewrites || []).find((x) => x.source === '/' && x.destination === '/api/public'), tout = (v.headers || []).find((x) => x.source === '/(.*)'); if (!r || !tout) throw arret('La configuration du site a changé : la correction doit être revue avant d’être appliquée.');
      const a = html.indexOf('</head>'), h = html.indexOf('<head>'); if (h < 0 || a < h) throw arret('La page d’accueil a une forme inattendue.');
      const s = sortir(html.slice(0, h + 6) + pre + html.slice(h + 6, a) + inj + html.slice(a), 'medias'); if (!s.medias.size) throw arret('Cette page ne contient plus de média intégré.');
      r.destination = '/accueil.html';
      /* La page et les scripts sont revérifiés à chaque visite (donc toujours à jour), mais ne sont renvoyés que s'ils ont changé. Le gestionnaire garde « no-store », les API leurs propres règles, et aucune adresse n'est visée par deux règles de cache. */
      const g = { source: '/((?:admin/|gestionnaire).*)', headers: tout.headers }; tout.source = '/((?!medias/|admin/|gestionnaire|api/).*)';
      tout.headers = tout.headers.map((x) => x.key === 'Cache-Control' ? { ...x, value: 'public, max-age=0, must-revalidate' } : x); v.headers.push(g, CACHE);
      return { fichiers: new Map([...s.medias, ['accueil.html', Buffer.from(s.texte)], ['vercel.json', Buffer.from(json(v))]]), avant: { page: Buffer.byteLength(html), fonction: true }, apres: { page: Buffer.byteLength(s.texte), fonction: false, medias: s.medias.size, poids_medias: [...s.medias.values()].reduce((x, b) => x + b.length, 0) } };
    }
  },
  'senluxe-accueil': {
    depot: 'pape2000/SEN-LUXE', lire: ['index.html', 'vercel.json'],
    titre: 'SEN LUXE : photos sorties du code de la page',
    constat: 'La page d’accueil contient ses photos dans son code : chaque visiteur télécharge tout, même les photos qu’il ne voit pas.',
    effet: 'La page devient légère, les photos sont gardées en cache sur l’appareil du visiteur.',
    risque: 'Faible : mêmes photos, mêmes textes. Le gestionnaire et la base ne sont pas touchés.',
    faire(src) {
      let html = src['index.html'].toString('utf8'); const v = JSON.parse(src['vercel.json'].toString('utf8')), filtre = '/^https?:\\/\\//i.test(String(url)) ? url : IMG_FALLBACK';
      /* La page n'accepte que des adresses complètes : elle doit aussi accepter le dossier des photos, et lui seul */
      if (html.split(filtre).length !== 2) throw arret('Le code de la page a changé : la correction doit être revue avant d’être appliquée.'); const poids = Buffer.byteLength(html); html = html.replace(filtre, () => '/^(https?:\\/\\/|\\/medias\\/[0-9a-f]+\\.)/i.test(String(url)) ? url : IMG_FALLBACK'); const s = sortir(html, 'medias'); if (!s.medias.size) throw arret('Cette page ne contient plus de média intégré.'); if ((v.headers || []).some((x) => x.source === '/(.*)')) throw arret('La configuration du site a changé : la correction doit être revue avant d’être appliquée.'); (v.headers = v.headers || []).push(CACHE);
      return { fichiers: new Map([...s.medias, ['index.html', Buffer.from(s.texte)], ['vercel.json', Buffer.from(json(v))]]), avant: { page: poids }, apres: { page: Buffer.byteLength(s.texte), medias: s.medias.size, poids_medias: [...s.medias.values()].reduce((x, b) => x + b.length, 0) } };
    }
  }
};
module.exports = { RECETTES, sortir, gabarit, arret };
