'use strict';
/* Réglages d'économie par site. Chaque cran correspond à un vrai changement dans le code du site : aucun n'est un simple affichage.
   Un cran ne touche ni aux prix, ni aux commandes, ni aux paiements, ni aux données. Le cran actuel est toujours lu dans le code. */
const { arret } = require('./recettes');
const CHANGE = 'Le code du site a changé : ce réglage doit être revu avant d’être appliqué.';
const min = (s) => s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
/* Remplace la seule valeur attendue ; s'arrête si le code ne la contient pas exactement une fois */
function changer(t, re, par) { const m = [...t.matchAll(new RegExp(re.source, 'g'))]; if (m.length !== 1) throw arret(CHANGE); return { avant: m[0], texte: t.slice(0, m[0].index) + par(m[0]) + t.slice(m[0].index + m[0][0].length), ancien: m[0][0], nouveau: par(m[0]) }; }
const cran = (v, l) => { const i = l.indexOf(v); return i < 0 ? 0 : i; };
const moins = (a, b) => a > 0 ? Math.round((1 - b / a) * 100) : 0;
const AMAI = [20, 45, 90], DIW = [60, 120, 300], CDN = [5, 30, 60], SEN = [[60, 15], [120, 30], [300, 60]];
const VID = /const loadHeroVideo = \(\) => \{(?:\/\*221-video:(\d)\*\/.*?\/\*fin\*\/)?/, VSI = ['', "window.matchMedia('(max-width: 700px)').matches||(navigator.connection||{}).saveData", 'true'];
const REGLAGES = {
  'luxury-video': {
    depot: 'pape2000/221-LUXURY-', nom: '221 LUXURY', lire: ['accueil.html?'], titre: 'Vidéo d’accueil', mesure: 'transfert', service: 'vercel', base: 'luxury-accueil',
    quoi: 'La vidéo en haut de la page pèse à elle seule la plus grande partie d’une première visite.',
    crans: [{ n: 'Normal', t: 'La vidéo joue pour tout le monde.' }, { n: 'Économe', t: 'Sur téléphone, la photo d’accueil remplace la vidéo. Sur ordinateur, rien ne change.' }, { n: 'Maximum', t: 'La photo d’accueil remplace la vidéo partout.' }],
    faire(src, k) {
      if (!src['accueil.html']) throw arret('Publiez d’abord la correction « page d’accueil allégée » : sans elle, la vidéo est écrite dans la page et ce réglage n’économiserait rien.');
      const t = src['accueil.html'].toString('utf8'), x = changer(t, VID, () => 'const loadHeroVideo = () => {' + (k ? `/*221-video:${k}*/if(${VSI[k]}) return;/*fin*/` : '')), a = Number(x.avant[1] || 0), ici = { visites: ['la vidéo est chargée à chaque première visite', 'la vidéo n’est chargée que sur ordinateur', 'la vidéo n’est jamais chargée'] };
      return { fichiers: new Map([['accueil.html', Buffer.from(x.texte)]]), avant: { niveau: a, texte: ici.visites[a] }, apres: { niveau: k, texte: ici.visites[k], gain: k > a ? 'Jusqu’à 1,9 Mo en moins par première visite' + (k === 1 ? ' sur téléphone' : '') : '', preuve: k ? `/*221-video:${k}*/` : 'const loadHeroVideo = () => {' }, lignes: [[x.ancien, x.nouveau]] };
    }
  },
  'amai-rythme': {
    depot: 'pape2000/AMA-COSMETICS', nom: 'AMAÏ COSMETICS', lire: ['index.html'], titre: 'Vérification du catalogue et du stock', mesure: 'appels', service: 'vercel',
    quoi: 'Chaque page ouverte demande régulièrement au serveur si un prix ou un stock a changé. Chaque demande fait deux appels.',
    crans: AMAI.map((s, i) => ({ n: ['Normal', 'Économe', 'Maximum'][i], t: `Un changement apparaît en ${min(s)} au plus sur une page restée ouverte. Il apparaît aussitôt à l’ouverture ou au retour sur la page.` })),
    faire(src, k) {
      const t = src['index.html'].toString('utf8'), x = changer(t, /setInterval\(check, (\d+)\); addEventListener\('focus', check\)/, () => `setInterval(check, ${AMAI[k] * 1000}); addEventListener('focus', check)`), s = Number(x.avant[1]) / 1000, a = cran(s, AMAI);
      return { fichiers: new Map([['index.html', Buffer.from(x.texte)]]), avant: { niveau: a, texte: `vérification toutes les ${min(s)}` }, apres: { niveau: k, texte: `vérification toutes les ${min(AMAI[k])}`, gain: AMAI[k] > s ? `${moins(AMAI[k], s)} % d’appels automatiques en moins par page ouverte` : '', preuve: x.nouveau }, lignes: [[x.ancien, x.nouveau]] };
    }
  },
  'diwaan-rythme': {
    depot: 'pape2000/DIWANN-221', nom: 'DIWAAN 221', lire: ['templates/site.html', 'api/catalog.js', 'api/site.js'], titre: 'Vérification du catalogue et mémoire de la page', mesure: 'appels', service: 'vercel',
    quoi: 'Chaque page ouverte relit le catalogue à intervalle régulier, et la page n’est gardée en mémoire que quelques secondes.',
    crans: DIW.map((s, i) => ({ n: ['Normal', 'Économe', 'Maximum'][i], t: `Un changement apparaît en ${min(s)} au plus sur une page restée ouverte, et en ${min(CDN[i] + 20)} environ à l’ouverture.` })),
    faire(src, k) {
      const x = changer(src['templates/site.html'].toString('utf8'), /setInterval\(liveSync,(\d+)\);/, () => `setInterval(liveSync,${DIW[k] * 1000});`), re = /max-age=(\d+), stale-while-revalidate=20/, v = () => `max-age=${CDN[k]}, stale-while-revalidate=20`, c = changer(src['api/catalog.js'].toString('utf8'), re, v), p = changer(src['api/site.js'].toString('utf8'), re, v), s = Number(x.avant[1]) / 1000, a = cran(s, DIW);
      return { fichiers: new Map([['templates/site.html', Buffer.from(x.texte)], ['api/catalog.js', Buffer.from(c.texte)], ['api/site.js', Buffer.from(p.texte)]]), avant: { niveau: a, texte: `catalogue relu toutes les ${min(s)}, page gardée ${min(Number(p.avant[1]))}` }, apres: { niveau: k, texte: `catalogue relu toutes les ${min(DIW[k])}, page gardée ${min(CDN[k])}`, gain: DIW[k] > s ? `${moins(DIW[k], s)} % de lectures automatiques en moins par page ouverte` : '', preuve: x.nouveau }, lignes: [[x.ancien, x.nouveau], [p.ancien, p.nouveau]] };
    }
  },
  'senluxe-rythme': {
    depot: 'pape2000/SEN-LUXE', nom: 'SEN LUXE', lire: ['index.html'], titre: 'Vérification de secours du catalogue', mesure: '', service: 'supabase',
    quoi: 'Le site reçoit déjà les changements en direct. Il interroge en plus la base Supabase par sécurité. Ce réglage allège Supabase, pas Vercel.',
    crans: SEN.map(([d, h], i) => ({ n: ['Normal', 'Économe', 'Maximum'][i], t: `Les changements arrivent toujours en direct. Si le direct est coupé, ils arrivent en ${min(h)} au plus.` })),
    faire(src, k) {
      const x = changer(src['index.html'].toString('utf8'), /SLX_SYNC\.state==='live' \? (\d+) : (\d+);/, () => `SLX_SYNC.state==='live' ? ${SEN[k][0] * 1000} : ${SEN[k][1] * 1000};`), s = Number(x.avant[1]) / 1000, a = cran(s, SEN.map((y) => y[0]));
      return { fichiers: new Map([['index.html', Buffer.from(x.texte)]]), avant: { niveau: a, texte: `secours toutes les ${min(s)}` }, apres: { niveau: k, texte: `secours toutes les ${min(SEN[k][0])}`, gain: SEN[k][0] > s ? `${moins(SEN[k][0], s)} % de lectures de secours en moins` : '', preuve: x.nouveau }, lignes: [[x.ancien, x.nouveau]] };
    }
  }
};
for (const r of Object.values(REGLAGES)) { r.risque = 'Aucune commande, aucun prix et aucune donnée ne change. Retour possible d’un clic.'; }
const liste = () => Object.entries(REGLAGES).map(([cle, r]) => ({ cle, site: r.depot, titre: r.titre, quoi: r.quoi, mesure: r.mesure, service: r.service, base: r.base || '', crans: r.crans }));
module.exports = { REGLAGES, liste };
