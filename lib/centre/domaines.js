'use strict';
/* Domaines : fiches de suivi, fournisseurs, rappels avant expiration et lecture du registre public (RDAP).
   Rien n'est jamais modifié ni supprimé chez un fournisseur : ce module n'a aucun accès en écriture à Hostinger ou à Vercel. */
const D = require('./db'), X = require('./alerts'), R = require('./rythme');
const { fail } = D, now = () => new Date().toISOString(), JOUR = 86400000, TZ = 'Africa/Dakar', auj = () => R.local(Date.now(), TZ).date;
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/, id = (v) => { if (!UUID.test(String(v || ''))) throw fail(400, 'Référence invalide.'); return String(v); }, str = (v, n, l, min = 0) => { const s = String(v == null ? '' : v).trim(); if (s.length < min) throw fail(400, l + ' : champ obligatoire.'); if (s.length > n) throw fail(400, `${l} : ${n} caractères maximum.`); return s; };
const frd = (d) => String(d).slice(0, 10).split('-').reverse().join('/'), dansJ = (d, a = auj()) => Math.round((Date.parse(d) - Date.parse(a)) / JOUR);
const delai = (j) => j < 0 ? `a expiré il y a ${-j} jour${j < -1 ? 's' : ''}` : j === 0 ? 'expire aujourd’hui' : j === 1 ? 'expire demain' : `expire dans ${j} jours`;
const DEFAUT = { on: true, mail: true, days: [60, 30, 15, 7, 1], heure: 8 }, STATUTS = ['actif', 'attente', 'suspendu', 'transfert', 'expire', 'a_verifier'];
const reglage = async () => { const r = await D.one('cc_settings', { key: 'rappels_domaines' }); return { ...DEFAUT, ...((r && r.value) || {}) }; };
const jours = (v) => { const l = [...new Set([].concat(v || []).map(Number))]; if (!l.length || l.length > 8 || l.some((x) => !Number.isInteger(x) || x < 0 || x > 365)) throw fail(400, 'Choisissez entre 1 et 8 délais, de 0 à 365 jours.'); return l.sort((a, b) => b - a); };
const mails = (v) => { const l = [...new Set([].concat(v || []).flatMap((x) => String(x).toLowerCase().split(/[\s,;]+/)).filter(Boolean))], bad = l.find((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)); if (bad) throw fail(400, 'Adresse e-mail invalide : ' + bad.slice(0, 80)); if (l.length > 10) throw fail(400, '10 adresses maximum.'); return l; };
const alertes = (b) => { b = b || {}; const o = {}; if (b.on !== undefined) o.on = !!b.on; if (b.mail !== undefined) o.mail = !!b.mail; if (b.days && [].concat(b.days).length) o.days = jours(b.days); if (b.emails && [].concat(b.emails).length) o.emails = mails(b.emails); return o; };
/* « https://www.exemple.com/page » → « exemple.com » : ce qui se renouvelle est le nom, pas l'adresse */
function nom(v) { let s = str(v, 260, 'Nom du domaine', 3).toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0].replace(/\.$/, '').replace(/^www\./, ''); try { s = new URL('https://' + s).hostname; } catch (e) { throw fail(400, 'Nom de domaine invalide. Exemple : exemple.com'); } if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(s) || s.length > 253 || /^[\d.]+$/.test(s)) throw fail(400, 'Nom de domaine invalide. Exemple : exemple.com'); return s; }
const dateOu = (v, l) => { if (!v) return null; if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw fail(400, l + ' : date invalide.'); return v; };

/* ---------- registre public ---------- */
let boot = null;
const lire = (u) => fetch(u, { headers: { Accept: 'application/rdap+json, application/json', 'User-Agent': '221-digital-centre' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
async function base(tld) {
  if (D.env('CC_RDAP')) return D.env('CC_RDAP') + '/';
  if (!boot || Date.now() - boot.t > JOUR) { const r = await lire('https://data.iana.org/rdap/dns.json'); if (!r.ok) throw new Error('liste'); boot = { t: Date.now(), s: (await r.json()).services }; }
  const x = boot.s.find(([l]) => l.includes(tld)), u = x && x[1].find((y) => y.startsWith('https://')); return u ? u.replace(/\/?$/, '/') : null;
}
async function registre(n) {
  const le = now(); try {
    const b = await base(n.split('.').pop()); if (!b) return { etat: 'indisponible', raison: 'Cette extension n’a pas de registre public consultable.', le };
    const r = await lire(b + 'domain/' + encodeURIComponent(n)); if (r.status === 404) return { etat: 'introuvable', raison: 'Aucun enregistrement de ce nom au registre.', le }; if (!r.ok) return { etat: 'indisponible', raison: `Le registre a refusé la lecture (${r.status}).`, le };
    const j = await r.json(), ev = (k) => { const e = (j.events || []).find((y) => y.eventAction === k); return e && !isNaN(Date.parse(e.eventDate)) ? new Date(e.eventDate).toISOString().slice(0, 10) : null; }, en = (j.entities || []).find((y) => (y.roles || []).includes('registrar')), fn = en && ((en.vcardArray || [])[1] || []).find((y) => y[0] === 'fn');
    return { etat: 'ok', expire: ev('expiration'), cree: ev('registration'), bureau: String((fn && fn[3]) || '').slice(0, 120), serveurs: (j.nameservers || []).map((y) => String(y.ldhName || '').toLowerCase()).filter(Boolean).slice(0, 6), le };
  } catch (e) { return { etat: 'indisponible', raison: e.name === 'TimeoutError' ? 'Le registre n’a pas répondu à temps.' : 'Le registre est injoignable pour l’instant.', le }; }
}
/* La date déclarée n'est jamais remplacée d'office : l'écart est montré, la décision reste à l'administrateur */
async function verifier(d) {
  const r = await registre(d.name), garde = r.etat === 'indisponible' && (d.registry || {}).etat === 'ok' ? { ...d.registry, echec: r.raison, essai: r.le } : r; const [x] = await D.upd('cc_domains', { id: d.id }, { registry: garde, checked_at: now() });
  if (r.etat === 'ok' && r.expire && d.expires_on && Math.abs(dansJ(r.expire, d.expires_on)) > 1) await D.ins('cc_notifications', { kind: 'domain', severity: 'warning', title: `${d.name} : le registre indique une autre date`, body: `Fiche : ${frd(d.expires_on)}. Registre : ${frd(r.expire)}.`, project_id: d.project_id, dedupe: `dreg:${d.id}:${d.expires_on}:${r.expire}` }, 'dedupe');
  return x;
}

/* ---------- rappels ---------- */
const montant = (d) => d.price == null ? 'non renseigné' : Number(d.price).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ') + ' ' + (d.currency === 'XOF' ? 'F CFA' : d.currency);
async function rappels() {
  const g = await reglage(), l = R.local(Date.now(), TZ); if (!g.on || l.min < g.heure * 60) return 0; let n = 0; const [ds, rs, ps] = await Promise.all([D.q('cc_domains', `archived_at=is.null&expires_on=gte.${new Date(Date.parse(l.date) - 2 * JOUR).toISOString().slice(0, 10)}&expires_on=lte.${new Date(Date.parse(l.date) + 366 * JOUR).toISOString().slice(0, 10)}&limit=1000`), D.q('cc_registrars', 'select=id,name,panel'), D.q('cc_projects', 'deleted_at=is.null&select=id,name&limit=2000')]);
  for (const d of ds) {
    const a = { ...g, ...(d.alerts || {}) }; if (a.on === false) continue; const j = dansJ(d.expires_on, l.date), t = j < 0 ? 'x' : [...a.days].sort((x, y) => x - y).find((x) => x === j || x === j + 1); if (t === undefined) continue;
    const f = rs.find((x) => x.id === d.registrar_id), p = ps.find((x) => x.id === d.project_id), key = `domaine:${d.id}:${d.expires_on}:${t}`, titre = `${d.name} ${delai(j)}`; const [x] = await D.ins('cc_notifications', { kind: 'domain', severity: j <= 7 ? 'critical' : 'warning', title: titre, body: [`Le ${frd(d.expires_on)}`, f && 'chez ' + f.name, d.price != null && montant(d)].filter(Boolean).join(', '), project_id: d.project_id, dedupe: key }, 'dedupe'); if (!x) continue; n++;
    if (a.mail === false) continue; const corps = `Le nom de domaine ${d.name} ${delai(j)}.\n\nDate d’expiration : ${frd(d.expires_on)}\nFournisseur : ${f ? f.name : 'non renseigné'}\nPrix de renouvellement : ${montant(d)}\nProjet : ${p ? p.name : 'aucun'}\nRenouvellement automatique : ${d.auto_renew === true ? 'oui, d’après votre fiche' : d.auto_renew === false ? 'non' : 'à vérifier'}${f && f.panel ? '\n\nRenouveler chez le fournisseur : ' + f.panel : ''}\nOuvrir la fiche : https://www.221.digital/admin?=1#/domaines`;
    const o = { kind: 'payment', severity: j <= 7 ? 'critical' : 'warning', subject: 'Domaine à renouveler — ' + titre, body: corps }; await X.mail({ ...o, dedupe: key }); const plus = (a.emails || []).map((e) => ({ recipient: e, ...o, dedupe: key + ':' + e })); if (plus.length) await D.ins('cc_emails', plus, 'dedupe');
  } return n;
}
async function passer(fin) { const sy = await D.one('cc_settings', { key: 'domaines_sync' }); if (!sy || Date.now() - Date.parse(sy.updated_at) > 6 * 3600000) await require('./domaines-sync').synchroniser().catch((e) => D.ins('cc_errors', { source: 'domaines', message: String(e.message).slice(0, 200) })); const n = await rappels(); const l = await D.q('cc_domains', `archived_at=is.null&or=(checked_at.is.null,checked_at.lt.${new Date(Date.now() - 7 * JOUR).toISOString()})&order=checked_at.asc.nullsfirst&limit=3`); for (const d of l) if (!fin || Date.now() < fin) await verifier(d); return n; }

/* ---------- routes de l'administration ---------- */
const un = async (v) => { const d = await D.one('cc_domains', { id: id(v) }); if (!d) throw fail(404, 'Domaine introuvable.'); return d; };
const lien = (v, l) => { const s = str(v, 300, l); if (!s) return ''; let u; try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch (e) { throw fail(400, l + ' : adresse invalide.'); } if (u.protocol !== 'https:' || !u.hostname.includes('.')) throw fail(400, l + ' : une adresse https est attendue.'); return u.href; };
const projet = async (v) => { if (!v) return null; const p = await D.one('cc_projects', { id: id(v) }, 'select=id,name,deleted_at'); if (!p || p.deleted_at) throw fail(404, 'Projet introuvable.'); return p; };
const routes = () => ({
  'GET domaines': async () => { const [d, f, g, m, c, e] = await Promise.all([D.q('cc_domains', 'order=archived_at.asc.nullsfirst,expires_on.asc.nullslast,name&limit=1000'), D.q('cc_registrars', 'order=builtin.asc.nullslast,name'), reglage(), D.one('cc_settings', { key: 'mail' }), D.q('cc_recipients', 'active=is.true&select=email,kinds'), D.q('cc_emails', 'dedupe=like.domaine:*&select=id,recipient,subject,status,error,created_at,sent_at,delivered_at&order=created_at.desc&limit=30')]); return { domaines: d, fournisseurs: f, reglage: g, aujourdhui: auj(), envois: e, mail: { connecte: !!(m && m.value.vault), adresses: c.filter((x) => x.kinds.includes('payment')).map((x) => x.email) } }; },
  'POST domaine/save': async (c) => {
    const b = c.body, cur = b.id ? await un(b.id) : null, p = await projet(b.project_id), n = nom(b.name); const f = b.registrar_id ? await D.one('cc_registrars', { id: id(b.registrar_id) }) : null; if (b.registrar_id && !f) throw fail(404, 'Fournisseur introuvable.');
    const same = await D.one('cc_domains', { name: n }, 'select=id,archived_at'); if (same && (!cur || same.id !== cur.id)) throw fail(409, `${n} est déjà enregistré${same.archived_at ? ', dans les archives' : ''}.`);
    let px = b.price === '' || b.price == null ? null : Number(String(b.price).replace(',', '.').replace(/\s/g, '')); if (px !== null && (!isFinite(px) || px < 0 || px > 1e9)) throw fail(400, 'Prix de renouvellement invalide.');
    const r = { name: n, project_id: p ? p.id : null, registrar_id: f ? f.id : null, status: STATUTS.includes(b.status) ? b.status : 'actif', expires_on: dateOu(b.expires_on, 'Expiration'), price: px, currency: /^[A-Z]{3}$/.test(b.currency || '') ? b.currency : 'XOF', auto_renew: b.auto_renew === true ? true : b.auto_renew === false ? false : null, note: str(b.note, 4000, 'Informations'), alerts: alertes(b.alerts), updated_at: now(), ...(cur && cur.name !== n ? { registry: {}, checked_at: null } : {}) };
    let [d] = cur ? await D.upd('cc_domains', { id: cur.id }, r) : await D.ins('cc_domains', r); await c.audit(cur ? 'domaine.modifie' : 'domaine.ajoute', p, { nom: n }); if (!cur || cur.name !== n) d = await verifier(d).catch(() => d); return { domaine: d };
  },
  'POST domaine/etat': async (c) => { const d = await un(c.body.id), a = !!c.body.archiver, [x] = await D.upd('cc_domains', { id: d.id }, { archived_at: a ? d.archived_at || now() : null, updated_at: now() }); await c.audit(a ? 'domaine.archive' : 'domaine.restaure', null, { nom: d.name }); return { domaine: x }; },
  'POST domaine/supprimer': async (c) => { const d = await un(c.body.id); if (String(c.body.confirm || '').trim().toLowerCase() !== d.name) throw fail(400, 'Saisissez exactement : ' + d.name); await D.del('cc_domains', { id: d.id }); await c.audit('domaine.supprime', null, { nom: d.name }); return { domaine: d }; },
  'POST domaine/verifier': async (c) => { if (c.body.id) return { domaine: await verifier(await un(c.body.id)) }; const l = await D.q('cc_domains', 'archived_at=is.null&order=checked_at.asc.nullsfirst&limit=12'); await Promise.all(l.map((d) => verifier(d).catch(() => {}))); return { nombre: l.length }; },
  'POST domaine/alertes': async (c) => { const b = c.body, v = { on: !!b.on, mail: !!b.mail, days: jours(b.days), heure: (await reglage()).heure }; await D.up('cc_settings', { key: 'rappels_domaines', value: v, updated_at: now() }, 'key'); await c.audit('domaine.alertes'); return { reglage: v }; },
  'POST fournisseur/save': async (c) => {
    const b = c.body, cur = b.id ? await D.one('cc_registrars', { id: id(b.id) }) : null; if (b.id && !cur) throw fail(404, 'Fournisseur introuvable.'); const n = str(b.name, 60, 'Nom du fournisseur', 2), all = await D.q('cc_registrars', 'select=id,name'); if (all.some((x) => x.name.toLowerCase() === n.toLowerCase() && (!cur || x.id !== cur.id))) throw fail(409, 'Ce fournisseur existe déjà.');
    const logo = String(b.logo || ''); if (logo && (!/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 90000)) throw fail(400, 'Logo invalide ou trop lourd.');
    const r = { name: cur && cur.builtin ? cur.name : n, logo: cur && cur.builtin ? '' : logo, site: lien(b.site, 'Site'), panel: lien(b.panel, 'Page de gestion'), note: str(b.note, 400, 'Informations') }; const [f] = cur ? await D.upd('cc_registrars', { id: cur.id }, r) : await D.ins('cc_registrars', r); await c.audit(cur ? 'domaine.fournisseur_modifie' : 'domaine.fournisseur_ajoute', null, { nom: r.name }); return { fournisseur: f };
  },
  'POST fournisseur/supprimer': async (c) => { const f = await D.one('cc_registrars', { id: id(c.body.id) }); if (!f) throw fail(404, 'Fournisseur introuvable.'); if (f.builtin) throw fail(400, f.name + ' reste toujours disponible.'); if ((await D.q('cc_domains', `registrar_id=eq.${f.id}&select=id&limit=1`)).length) throw fail(409, 'Ce fournisseur est utilisé par un domaine. Changez d’abord le fournisseur de ce domaine.'); await D.del('cc_registrars', { id: f.id }); await c.audit('domaine.fournisseur_retire', null, { nom: f.name }); return {}; }
});
module.exports = { routes, passer, rappels, registre, verifier, nom, DEFAUT };
