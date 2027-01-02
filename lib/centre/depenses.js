'use strict';
/* Protection contre les dépenses : budget, consommation inhabituelle d'un site, retour prévu au forfait gratuit.
   Le centre surveille et prévient. Seul Vercel peut couper une dépense chez lui : le centre ne le prétend pas. */
const D = require('./db'), L = require('./limites'); const { fail } = D, JOUR = 864e5;
const DEFAUT = { on: true, budget: 0, seuils: [50, 75, 100], facteur: 3, prioritaires: [] }, CREDIT = { pro: 20 }, PLANCHER = { origine: 2e8, transfert: 1e9, appels: 2000 }, NOM = { origine: 'transfert d’origine', transfert: 'transfert vers les visiteurs', appels: 'appels de fonctions' };
/* Abonnement, sièges et options à prix fixe : ils ne dépendent pas des visites */
const FIXE = /^(pro|hobby|enterprise)$|seat|member|siege|plus$|flat rate|add-?on|token pass/i;
const lire = async () => { const r = await D.one('cc_settings', { key: 'protection' }); return { ...DEFAUT, ...((r && r.value) || {}) }; };
const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
/* Coût du mois d'un espace, séparé en forfait et usage. null tant que Vercel n'a pas donné le détail par service. */
function couts(lignes, org, mois) { const l = lignes.filter((x) => x.org === org && x.k.startsWith('c:') && x.jour.startsWith(mois)); if (!l.length) return null; const o = { fixe: 0, usage: 0, detail: {} }; for (const x of l) { const s = x.k.slice(2), v = Number(x.v) || 0; o[FIXE.test(s) ? 'fixe' : 'usage'] += v; o.detail[s] = (o.detail[s] || 0) + v; } return o; }
const plafond = (plan, budget) => (CREDIT[plan] || 0) + (Number(budget) || 0);
/* Un site est inhabituel quand sa journée dépasse plusieurs fois sa moyenne des jours entiers déjà observés. Moins de trois jours entiers : aucune conclusion. */
function inhabituels(v, facteur, t = Date.now()) {
  const auj = jourDe(t), S = new Map(v.suivi.map((s) => [s.org, s])), P = new Map(), out = []; for (const x of v.lignes) if (x.projet && PLANCHER[x.k]) { const c = `${x.org}|${x.projet}|${x.k}`, p = P.get(c) || { org: x.org, projet: x.projet, nom: x.nom, k: x.k, j: {} }; p.j[x.jour] = Number(x.v) || 0; p.nom = x.nom || p.nom; P.set(c, p); }
  for (const p of P.values()) { const s = S.get(p.org), fac = v.lignes.filter((x) => x.org === p.org && x.s === 'facture').map((x) => x.jour).sort()[0], dep = s && s.depuis ? jourDe(Date.parse(s.depuis) + JOUR) : null, de = [fac, dep].filter(Boolean).sort()[0]; if (!de) continue; const jours = []; for (let i = 1; i <= 7; i++) { const j = jourDe(t - i * JOUR); if (j >= de) jours.push(j); } if (jours.length < 3) continue; const moy = jours.reduce((a, j) => a + (p.j[j] || 0), 0) / jours.length, a = p.j[auj] || 0; if (a > PLANCHER[p.k] && a > moy * facteur) out.push({ ...p, jour: auj, valeur: a, moyenne: moy }); }
  return out;
}
/* Rythme ramené à 30 jours face au forfait gratuit, sur les seuls jours entiers observés */
function versGratuit(v, org, t = Date.now()) {
  const auj = jourDe(t), T = {}; for (const x of v.lignes) if (x.org === org && x.projet && x.jour < auj && x.jour > jourDe(t - 31 * JOUR) && L.MESURES.vercel[x.k]) { const m = T[x.k] = T[x.k] || { v: 0, j: new Set() }; m.v += Number(x.v) || 0; m.j.add(x.jour); }
  return Object.entries(T).map(([k, m]) => { const lim = L.MESURES.vercel[k][2].hobby, val = (k === 'cpu' ? m.v / 36e5 : m.v) / m.j.size * 30; return { k, nom: L.MESURES.vercel[k][0], valeur: val, lim, p: lim ? val / lim * 100 : 0, jours: m.j.size }; }).filter((x) => x.lim).sort((a, b) => b.p - a.p);
}
async function conseil(projet) {
  const s = (await D.q('cc_infra', `provider=eq.vercel&genre=eq.site&ext_id=eq.${D.e(projet)}&select=data`))[0], dep = s && String((s.data || {}).depot || '').toLowerCase(); if (!dep) return 'Ouvrez sa fiche pour voir la page responsable.';
  const o = (await D.q('cc_optims', 'etat=eq.proposee&select=site,titre')).find((x) => x.site.toLowerCase() === dep); if (o) return `Une correction est prête à publier : « ${o.titre} ».`; const r = require('./reglages').liste().find((x) => x.site.toLowerCase() === dep && x.service === 'vercel'); return r ? `Le réglage « ${r.titre} » peut réduire sa consommation.` : 'Ouvrez sa fiche pour voir la page responsable.';
}
async function passer() {
  const r = await D.one('cc_settings', { key: 'protection_vu' }); if (r && Date.now() - Date.parse(r.updated_at) < 3000000) return 0; const t = new Date().toISOString(); await D.up('cc_settings', { key: 'protection_vu', value: {}, updated_at: t }, 'key');
  const g = await lire(); if (!g.on) return 0; const { alerte } = require('./infra/surveillance'), v = await D.rpc('cc_conso_vue', { p_jours: 32 }), O = await D.q('cc_orgs', 'provider=eq.vercel&select=id,ext_id,name,plan,droits&limit=300'), mois = t.slice(0, 7); let n = 0;
  for (const o of O) {
    const c = couts(v.lignes, o.ext_id, mois), max = plafond(o.plan, g.budget); if (c && max > 0) { const p = c.usage / max * 100, s = [...g.seuils].sort((a, b) => b - a).find((x) => p >= x); if (s) { n++; await alerte(s >= 100 ? 'crit' : 'warn', `${o.name} : ${Math.round(p)} % du budget Vercel utilisé`, `Usage du mois : ${c.usage.toFixed(2)} $ sur ${max} $ (crédit inclus${g.budget ? ' et budget accordé' : ''}).${s >= 100 ? ' Au-delà, Vercel peut facturer un supplément.' : ''} Ouvrez Centre de contrôle, Protection.`, `budget:${o.id}:${mois}:${s}`); } }
    const f = (o.droits || {}).facturation; if (f && f.fin && f.renouvelle === false) { const j = Math.ceil((Date.parse(f.fin) - Date.now()) / JOUR), pal = [1, 3, 7, 15].find((x) => j > 0 && j <= x); if (pal) { n++; const x = versGratuit(v, o.ext_id).filter((m) => m.p >= 60); await alerte(x.some((m) => m.p > 100) ? 'crit' : 'warn', `${o.name} revient au forfait gratuit dans ${j} jour${j > 1 ? 's' : ''}`, x.length ? `À surveiller avant cette date : ${x.map((m) => `${m.nom.toLowerCase()} à ${Math.round(m.p)} % de la limite gratuite`).join(', ')}.` : 'La consommation observée tient dans les limites gratuites.', `gratuit:${o.id}:${f.fin.slice(0, 10)}:${pal}`); } }
  }
  for (const x of inhabituels(v, g.facteur)) { n++; await alerte('warn', `${x.nom} : consommation inhabituelle`, `${L.valeur(x.valeur, x.k === 'appels' ? 'n' : 'o')} de ${NOM[x.k]} aujourd’hui, contre ${L.valeur(Math.round(x.moyenne), x.k === 'appels' ? 'n' : 'o')} par jour d’habitude. ${await conseil(x.projet)}`, `anomalie:${x.projet}:${x.k}:${x.jour}`); }
  return n;
}
const routes = () => ({
  'POST protection': async (c) => {
    const b = c.body, a = await lire(), v = { ...a }, nb = (x, min, max, m) => { const n = Number(x); if (!Number.isFinite(n) || n < min || n > max) throw fail(400, m); return n; }; if (b.on !== undefined) v.on = !!b.on; if (b.budget !== undefined) v.budget = nb(b.budget, 0, 500, 'Budget entre 0 et 500 $.'); if (b.facteur !== undefined) v.facteur = nb(b.facteur, 1.5, 10, 'Choisissez entre 1,5 et 10 fois la moyenne.');
    if (b.prioritaires !== undefined) v.prioritaires = [...new Set([].concat(b.prioritaires).map(String).filter((x) => /^[\w-]{3,80}$/.test(x)))].slice(0, 100); await D.up('cc_settings', { key: 'protection', value: v, updated_at: new Date().toISOString() }, 'key'); await c.audit('protection.regle', null, { nom: b.prioritaires !== undefined ? 'Sites prioritaires' : 'Budget et alertes' }); return { protection: v };
  }
});
module.exports = { lire, couts, plafond, inhabituels, versGratuit, passer, routes, CREDIT, FIXE, DEFAUT };
