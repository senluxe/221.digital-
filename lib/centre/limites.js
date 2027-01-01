'use strict';
/* Limites publiées par chaque fournisseur (documentations officielles relevées en décembre 2026) et calculs communs au serveur et à l'interface. Une limite donnée par l'API, ou saisie dans le compte, passe toujours avant ce tableau. */
const Mo = 1e6, Go = 1e9, Gi = 1024 ** 3;
const FOURNISSEURS = {
  supabase: { nom: 'Supabase', plans: { free: 'Free', pro: 'Pro', team: 'Team', enterprise: 'Enterprise' }, suivant: { free: 'Pro' }, minutes: 15, cle: 'Jeton d’accès personnel', forme: 'sbp_…', creer: 'https://supabase.com/dashboard/account/tokens', usage: 'https://supabase.com/dashboard/org/_/usage', aide: 'Un seul jeton couvre toutes vos organisations et tous leurs projets.' },
  neon: { nom: 'Neon', plans: { free: 'Free', launch: 'Launch', scale: 'Scale' }, suivant: { free: 'Launch', launch: 'Scale' }, minutes: 15, cle: 'Clé d’API', forme: 'napi_…', creer: 'https://console.neon.tech/app/settings/api-keys', usage: 'https://console.neon.tech/app/billing', aide: 'Une clé personnelle couvre toutes vos organisations. Une clé d’organisation n’en couvre qu’une.' },
  vercel: { nom: 'Vercel', plans: { hobby: 'Hobby', pro: 'Pro', enterprise: 'Enterprise' }, suivant: { hobby: 'Pro' }, minutes: 15, cle: 'Jeton d’accès', forme: 'vcp_…', creer: 'https://vercel.com/account/settings/tokens', usage: 'https://vercel.com/dashboard/usage', aide: 'Choisissez l’équipe concernée et une durée longue au moment de créer le jeton.' },
  github: { nom: 'GitHub', plans: { free: 'Free', pro: 'Pro', team: 'Team', enterprise: 'Enterprise' }, suivant: { free: 'Pro' }, minutes: 30, cle: 'Jeton d’accès', forme: 'ghp_… ou github_pat_…', creer: 'https://github.com/settings/tokens/new?scopes=repo,workflow,admin:org,admin:repo_hook,read:user&description=221%20Digital', usage: 'https://github.com/settings/billing/usage', aide: 'Le lien ouvre la page avec les bonnes cases cochées : dépôts, automatisations et organisations. Un jeton en lecture seule suffit pour surveiller, pas pour transférer.' },
  resend: { nom: 'Resend', plans: { free: 'Free', pro: 'Pro', scale: 'Scale' }, suivant: { free: 'Pro', pro: 'Scale' }, minutes: 15, cle: 'Clé d’API', forme: 're_…', creer: 'https://resend.com/api-keys', usage: 'https://resend.com/settings/usage', aide: 'La clé déjà donnée pour les alertes e-mail est reprise automatiquement.' },
  cloudflare: { nom: 'Cloudflare', plans: {}, suivant: {}, minutes: 360, cle: 'Jeton d’API', forme: 'Jeton de 40 caractères', creer: 'https://dash.cloudflare.com/profile/api-tokens', usage: 'https://dash.cloudflare.com', aide: 'Domaines et DNS. Le jeton doit pouvoir lire les comptes et modifier les zones et leurs DNS.' },
  hostinger: { nom: 'Hostinger', plans: {}, suivant: {}, minutes: 360, cle: 'Jeton d’API', forme: 'Jeton créé dans hPanel', creer: 'https://hpanel.hostinger.com/profile/api', usage: 'https://hpanel.hostinger.com', aide: 'Domaines et DNS de votre compte Hostinger.' },
  blob: { nom: 'Vercel Blob', plans: { hobby: 'Hobby', pro: 'Pro' }, suivant: { hobby: 'Pro' }, minutes: 720, cle: 'Jeton du stockage', forme: 'vercel_blob_rw_…', creer: 'https://vercel.com/dashboard/stores', usage: 'https://vercel.com/dashboard/stores', aide: 'Mesuré deux fois par jour : chaque lecture de la liste compte dans vos opérations.' },
  autre: { nom: 'Autre service', plans: {}, suivant: {}, minutes: 0, cle: '', forme: '', creer: '', usage: '', aide: 'Pour un abonnement sans API : vous saisissez la limite et la consommation, avec leur date.' }
};
/* k : [nom, unité, limites par formule]. Une formule absente veut dire « pas de plafond connu ». */
const MESURES = {
  supabase: { base: ['Base de données', 'o', { free: 500 * Mo, pro: 8 * Go, team: 8 * Go }], fichiers: ['Fichiers', 'o', { free: Go, pro: 100 * Go, team: 100 * Go }], sortie: ['Trafic sortant', 'o', { free: 5 * Go, pro: 250 * Go, team: 250 * Go }], cache: ['Trafic sortant en cache', 'o', { free: 5 * Go, pro: 250 * Go, team: 250 * Go }], comptes: ['Utilisateurs actifs du mois', 'n', { free: 50000, pro: 100000, team: 100000 }], fonctions: ['Appels de fonctions', 'n', { free: 500000, pro: 2e6, team: 2e6 }], projets: ['Projets actifs', 'n', { free: 2 }] },
  neon: { calcul: ['Heures de calcul', 'h', { free: 100 }], stockage: ['Stockage', 'o', { free: Gi }], sortie: ['Trafic sortant', 'o', { free: 5 * Go, launch: 500 * Go, scale: 500 * Go }], branches: ['Branches', 'n', { free: 10, launch: 10, scale: 25 }], total: ['Stockage total du compte', 'o', { free: 20 * Go }], projets: ['Projets', 'n', { free: 100, launch: 100, scale: 1000 }] },
  vercel: { deploiements: ['Déploiements sur 24 h', 'n', { hobby: 100, pro: 6000 }], build: ['Temps de construction ce mois', 'h', { hobby: 100 }], projets: ['Projets', 'n', { hobby: 200 }], transfert: ['Transfert rapide', 'o', { hobby: 100 * Go, pro: 1000 * Go }, 1], requetes: ['Requêtes', 'n', { hobby: 1e6, pro: 10e6 }, 1], appels: ['Appels de fonctions', 'n', { hobby: 1e6 }, 1], cpu: ['Processeur actif', 'h', { hobby: 4 }, 1], blob: ['Fichiers Blob', 'o', { hobby: Go }] },
  github: { actions: ['Minutes d’automatisation', 'min', { free: 2000, pro: 3000, team: 3000, enterprise: 50000 }], api: ['Requêtes à l’API sur 1 h', 'n', {}], taille: ['Taille du dépôt', 'o', {}], prives: ['Dépôts privés', 'n', {}] },
  resend: { jour: ['E-mails du jour', 'n', { free: 100 }], mois: ['E-mails du mois', 'n', { free: 3000 }], contacts: ['Contacts', 'n', {}], domaines: ['Domaines', 'n', {}] },
  blob: { fichiers: ['Stockage', 'o', { hobby: Go }], nombre: ['Fichiers', 'n', {}], operations: ['Opérations avancées', 'n', { hobby: 2000 }, 1], transfert: ['Transfert', 'o', { hobby: 10 * Go }, 1] },
  cloudflare: { domaines: ['Domaines', 'n', {}] }, hostinger: { domaines: ['Domaines', 'n', {}] },
  autre: { conso: ['Consommation', 'n', {}, 1] }
};
const pct = (m) => m && m.used != null && m.limit > 0 ? Math.round(m.used / m.limit * 1000) / 10 : null;
const SEUILS = { warn: 75, crit: 90 };
/* À ce rythme, la limite sera-t-elle atteinte avant le renouvellement ? Seulement après un dixième de la période, sinon le calcul ne veut rien dire. */
function rythme(m, t = Date.now()) {
  if (!m || !m.start || !m.reset || !(m.limit > 0) || m.used == null) return null; const a = Date.parse(m.start), b = Date.parse(m.reset); if (!(b > a) || t >= b) return null; const p = (t - a) / (b - a); if (p < 0.1 || (t - a) < 86400000) return null;
  const fin = m.used / p, jours = m.used > 0 ? (m.limit - m.used) / (m.used / ((t - a) / 86400000)) : Infinity; return { pct: Math.round(fin / m.limit * 100), depasse: fin > m.limit, jours: Math.max(0, Math.floor(jours)) };
}
function niveau(m, s = SEUILS, t) { const p = pct(m); if (p == null) return 'none'; if (p >= s.crit) return 'crit'; const r = rythme(m, t); return p >= s.warn || (r && r.depasse) ? 'warn' : 'ok'; }
const RANG = { none: 0, ok: 1, warn: 2, crit: 3 };
const pire = (l) => l.reduce((a, b) => RANG[b] > RANG[a] ? b : a, 'none');
/* Mesure la plus proche de sa limite dans une liste de ressources */
function tension(res, s = SEUILS) { let x = null; for (const r of res) for (const m of r.metrics || []) { const p = pct(m); if (p != null && (!x || RANG[niveau(m, s)] > RANG[x.niveau] || (niveau(m, s) === x.niveau && p > x.pct))) x = { pct: p, niveau: niveau(m, s), m, r }; } return x; }
function octets(n) { if (n == null) return '—'; const u = ['o', 'Ko', 'Mo', 'Go', 'To']; let i = 0; n = Number(n); while (n >= 1000 && i < 4) { n /= 1000; i++; } return n.toLocaleString('fr-FR', { maximumFractionDigits: n < 10 && i ? 2 : n < 100 && i ? 1 : 0 }) + ' ' + u[i]; }
const valeur = (v, u) => v == null ? '—' : u === 'o' ? octets(v) : u === 'h' ? Number(v).toLocaleString('fr-FR', { maximumFractionDigits: v < 10 ? 2 : 1 }) + ' h' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + (u === 'min' ? ' min' : '');
/* Ce qu'il faut faire, en une phrase */
function conseil(acc, m, s = SEUILS) {
  const F = FOURNISSEURS[acc.provider], n = niveau(m, s), p = pct(m), r = rythme(m), sup = F.suivant[acc.plan]; if (!['warn', 'crit'].includes(n)) return '';
  const quand = m.reset ? ' avant le ' + new Date(m.reset).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er ') : ''; const agir = sup ? `Passez à la formule ${sup}` : 'Augmentez la limite'; const alleger = { base: 'supprimez les données inutiles', fichiers: 'supprimez les fichiers inutiles', stockage: 'supprimez les données inutiles', nombre: 'supprimez les fichiers inutiles' }[m.k];
  return p >= 100 ? `Limite atteinte. ${agir}${alleger ? ' ou ' + alleger : quand ? ' ou attendez le renouvellement' : ''}.` : r && r.depasse && p < s.crit ? `À ce rythme, la limite est atteinte dans ${r.jours} jour${r.jours > 1 ? 's' : ''}. ${agir}${quand}.` : `${agir}${alleger ? ' ou ' + alleger : ''}${quand}.`;
}
module.exports = { FOURNISSEURS, MESURES, SEUILS, pct, rythme, niveau, pire, RANG, tension, octets, valeur, conseil };
