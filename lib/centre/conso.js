'use strict';
/* Consommation réelle de Vercel, site par site et page par page.
   Formule gratuite : Vercel ne rend que les 30 dernières minutes des fonctions. Lues en continu et additionnées, elles donnent le transfert d'origine du mois.
   Formule payante : les lignes de facturation donnent en plus le transfert vers les visiteurs et les requêtes, par jour et par projet. Rien n'est estimé : une fenêtre manquée est comptée comme manquante. */
const D = require('./db'), { appel, net } = require('./infra/appel');
const JOUR = 86400000, FEN = 29 * 60000, RETARD = 60000, M = 'vercel.function_invocation.';
const rond = (t) => new Date(Math.floor(t / 1000) * 1000).toISOString().replace('.000Z', 'Z');
const vc = (tok, org, c, o) => appel('vercel', tok, c + (c.includes('?') ? '&' : '?') + 'teamId=' + D.e(org), o);
const MES = { origine: ['fot_total_bytes', 'sum'], appels: ['count', 'count'], cpu: ['function_cpu_time_ms', 'sum'], memoire: ['function_duration_gbhr', 'sum'] };
async function fenetre(tok, org, compte, s) {
  const a = Date.now() - RETARD, de = Math.max(s && s.jusqua ? Date.parse(s.jusqua) : 0, a - FEN); if (a - de < 30000) return false;
  const r = await vc(tok, org, '/v1/observability/metrics', { method: 'POST', body: { metrics: Object.fromEntries(Object.entries(MES).map(([k, [m, g]]) => [k, { metric: M + m, aggregation: g }])), scope: { ownerId: org }, timeRange: { start: rond(de), end: rond(a) }, groupBy: ['projectId', 'projectName', 'route'], rowLimit: 1000 } });
  const l = ((r && r.summary) || []).flatMap((x) => Object.entries(x.values || {}).filter(([k, v]) => MES[k] && Number.isFinite(Number(v))).map(([k, v]) => ({ projet: String((x.dimensions || {}).projectId || ''), nom: String((x.dimensions || {}).projectName || ''), route: String((x.dimensions || {}).route || '').slice(0, 200), mesure: k, valeur: Number(v) })));
  return D.rpc('cc_conso_ajouter', { p_org: org, p_compte: compte, p_de: rond(de), p_a: rond(a), p_lignes: l });
}
/* Noms des services de la facture → mesures. Un service inconnu est gardé sous son nom : rien n'est perdu. */
const NOMS = [[/fast data transfer/i, 'transfert'], [/fast origin transfer/i, 'origine'], [/(edge|cdn) requests?$/i, 'requetes'], [/function invocations/i, 'appels'], [/active cpu/i, 'cpu'], [/provisioned memory|function duration/i, 'memoire'], [/isr reads/i, 'isr_lectures'], [/isr writes/i, 'isr_ecritures'], [/image.*transformation/i, 'images'], [/image cache reads/i, 'images_lectures'], [/image cache writes/i, 'images_ecritures'], [/blob.*(data )?transfer/i, 'blob_transfert'], [/blob.*advanced/i, 'blob_avancees'], [/blob.*simple/i, 'blob_simples'], [/blob.*stor/i, 'blob_stockage'], [/build/i, 'construction']];
/* Octets, unités ou millisecondes selon l'unité écrite par Vercel ; GB = 10^9 octets, comme dans ses tarifs */
function unite(k, n, u) { u = String(u || ''); if (/^(gb|gigabytes?)$/i.test(u)) return n * 1e9; if (/^(mb|megabytes?)$/i.test(u)) return n * 1e6; if (/^(tb|terabytes?)$/i.test(u)) return n * 1e12; if (k === 'cpu' && /hour|hr/i.test(u)) return n * 3600000; return n; }
async function facture(tok, org, compte, depuis) {
  const de = new Date(depuis).toISOString().slice(0, 10), t = await (await vc(tok, org, `/v1/billing/charges?from=${de}T00:00:00.000Z&to=${D.e(new Date().toISOString())}`, { brut: true, delai: 40000 })).text(), l = [], forme = {};
  for (const x of t.split('\n')) { if (!x.trim()) continue; let j; try { j = JSON.parse(x); } catch (e) { continue; } const s = String(j.ServiceName || ''), T = typeof j.Tags === 'object' && j.Tags || {}, k = (NOMS.find(([r]) => r.test(s)) || [])[1] || 's:' + s.slice(0, 60), n = Number(j.ConsumedQuantity), u = j.ConsumedUnit, jour = String(j.ChargePeriodStart || '').slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(jour)) continue;
    const p = { projet: String(T.ProjectId || ''), nom: String(T.ProjectName || ''), jour }; forme[s] = { k, u: u || '', n: (forme[s] ? forme[s].n : 0) + (n || 0) }; if (Number.isFinite(n)) l.push({ ...p, mesure: k, valeur: unite(k, n, u) }); const c = Number(j.BilledCost); if (c > 0) l.push({ ...p, mesure: 'cout', valeur: c }, { ...p, mesure: 'c:' + s.slice(0, 60), valeur: c }); }
  await D.rpc('cc_conso_facturer', { p_org: org, p_compte: compte, p_de: de, p_lignes: l, p_forme: forme }); return l.length;
}
/* À chaque passage du serveur : fenêtre relue dès 12 minutes, facture toutes les heures. Une lecture perdue est donc rattrapée avant les 30 minutes. */
async function passer(fin) {
  const [O, S] = await Promise.all([D.q('cc_orgs', 'provider=eq.vercel&select=ext_id,name,plan,account_id,cc_accounts!inner(vault_id,active)&cc_accounts.vault_id=not.is.null&cc_accounts.active=is.true&limit=100'), D.q('cc_conso_suivi', 'limit=500')]), suivi = new Map(S.map((s) => [s.org, s])); let n = 0;
  for (const o of O) {
    if (Date.now() > fin) break; const s = suivi.get(o.ext_id), lire = !s || !s.jusqua || Date.now() - Date.parse(s.jusqua) >= 12 * 60000, fac = o.plan && o.plan !== 'hobby' && (!s || !s.facture_at || Date.now() - Date.parse(s.facture_at) >= 3600000); if (!lire && !fac) continue;
    try { const k = await D.rpc('cc_vault_get', { p_id: o.cc_accounts.vault_id }); if (lire && await fenetre(k, o.ext_id, o.account_id, s)) n++; if (fac) { const d = new Date(), M0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); await facture(k, o.ext_id, o.account_id, s && s.facture_at ? Math.max(M0 - 2 * JOUR, Date.now() - 4 * JOUR) : Date.now() - 60 * JOUR); } }
    catch (e) { await D.up('cc_conso_suivi', { org: o.ext_id, account_id: o.account_id, erreur: net(e.message).slice(0, 200), maj: new Date().toISOString() }, 'org').catch(() => {}); }
  }
  return n;
}
/* Total du mois pour un espace gratuit, d'après les relevés continus. « start » est le vrai début de l'observation : le rythme n'est jamais calculé sur des jours non observés. */
async function mois(org, M0) { const r = await D.rpc('cc_conso_mois', { p_org: org, p_de: M0.slice(0, 10) }); if (!r) return null; const o = { origine: 0, appels: 0, cpu: 0, memoire: 0 }; for (const k of Object.keys(o)) o[k] = Number(r.mesures[k]) || 0; o.cpu /= 3600000; o.depuis = Date.parse(r.depuis) > Date.parse(M0) ? r.depuis : M0; o.start = o.depuis; return o; }
module.exports = { mois, passer, fenetre, facture, unite, NOMS };
