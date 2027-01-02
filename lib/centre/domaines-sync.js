'use strict';
/* Synchronisation des domaines : Hostinger et Vercel sont lus, une fiche par nom, sans doublon.
   Trois dates restent distinctes : l'expiration du nom au registre, le prochain prélèvement du vendeur, et la formule d'hébergement (qui n'est pas ici).
   Seule écriture possible chez un fournisseur : le renouvellement automatique, sur demande, relu ensuite chez lui. Jamais d'achat, de paiement, de suppression ni de transfert. */
const D = require('./db'), { appel, net, parLots } = require('./infra/appel');
const now = () => new Date().toISOString(), j10 = (v) => { const t = v && Date.parse(v); return t ? new Date(t).toISOString().slice(0, 10) : null; }, E = D.e, essai = (p) => p.then((v) => ({ v }), (e) => { if (e.cle) throw e; return { e: e.lisible ? e.message : 'Lecture impossible' }; });
const journal = (domaine, genre, texte, ok = true, detail = {}) => D.ins('cc_domaine_journal', { domaine, genre, texte: String(texte).slice(0, 500), ok, detail });
const liste = (r) => Array.isArray(r) ? r : (r && Array.isArray(r.data) ? r.data : []);
const hs = (t, c, o) => appel('hostinger', t, c, o), vc = (t, org, c, o) => appel('vercel', t, c + (c.includes('?') ? '&' : '?') + 'teamId=' + E(org), o);
const abo = (s) => ({ id: String(s.id), nom: String(s.name || ''), statut: String(s.status || ''), auto: s.is_auto_renewed === true ? true : s.is_auto_renewed === false ? false : null, periode: s.billing_period || null, unite: s.billing_period_unit || '', prix: Number.isFinite(s.renewal_price) ? s.renewal_price / 100 : null, devise: s.currency_code || '', prochain: s.is_auto_renewed ? j10(s.next_billing_at) : null, fin: j10(s.expires_at), cree: j10(s.created_at) });
/* Quel abonnement porte quel domaine : uniquement sur un lien écrit par Hostinger (identifiant d'abonnement ou nom du domaine). Sans ce lien, rien n'est associé ni modifiable. */
function relier(d, detail, subs) {
  const ids = [d.subscription_id, detail && detail.subscription_id, detail && detail.subscription && detail.subscription.id].filter(Boolean).map(String), a = subs.find((s) => ids.includes(String(s.id))); if (a) return { s: a, par: 'identifiant' };
  const n = d.domain.toLowerCase(), cite = (s) => Object.entries(s).some(([k, v]) => k !== 'id' && (typeof v === 'string' ? v.toLowerCase().split(/[\s,;()"']+/).includes(n) : v && typeof v === 'object' && JSON.stringify(v).toLowerCase().includes('"' + n + '"'))), l = subs.filter(cite); return l.length === 1 ? { s: l[0], par: 'nom' } : null;
}
async function hostinger(tok) {
  const P = liste(await hs(tok, '/api/domains/v1/portfolio')).filter((d) => d.domain), sr = await essai(hs(tok, '/api/billing/v1/subscriptions')), subs = liste(sr.v), formes = [];
  const out = await parLots(P, 3, async (d) => {
    const [x, r] = await Promise.all([essai(hs(tok, '/api/domains/v1/portfolio/' + E(d.domain))), essai(hs(tok, `/api/domains/v1/portfolio/${E(d.domain)}/renewal`))]), dt = x.v && (x.v.data || x.v), rn = r.v && (r.v.data || r.v), a = relier(d, dt, subs); formes.push({ domaine: d.domain, liste: Object.keys(d), detail: dt ? Object.keys(dt) : x.e, renouvellement: rn || r.e });
    return { nom: d.domain.toLowerCase(), h: { type: d.type || '', statut: d.status || '', expire: j10((rn && rn.expires_at) || (dt && dt.expires_at) || d.expires_at), cree: j10((dt && dt.created_at) || d.created_at), ns: dt && dt.name_servers ? Object.values(dt.name_servers).filter(Boolean) : null, verrou: dt && typeof dt.is_locked === 'boolean' ? dt.is_locked : null, renouvelable: rn && typeof rn.is_renewable === 'boolean' ? rn.is_renewable : null, grace: j10(rn && (rn.grace_period_ends_at || rn.grace_ends_at)), rachat: j10(rn && (rn.redemption_period_ends_at || rn.redemption_ends_at)), abonnement: a ? { ...abo(a.s), par: a.par } : null, manque: a ? '' : sr.e || 'Hostinger ne dit pas quel abonnement porte ce domaine' } };
  });
  return { out, subs: subs.map(abo), formes };
}
async function vercel(tok, org) {
  const l = []; let c = ''; for (let i = 0; i < 5; i++) { const r = await vc(tok, org.ext_id, '/v5/domains?limit=100' + (c ? '&until=' + c : '')); l.push(...(r.domains || [])); c = r.pagination && r.pagination.next; if (!c) break; }
  return parLots(l, 4, async (d) => { const achete = !!(d.boughtAt || d.expiresAt), [cf, px] = await Promise.all([essai(vc(tok, org.ext_id, `/v6/domains/${E(d.name)}/config`)), achete ? essai(vc(tok, org.ext_id, `/v1/registrar/domains/${E(d.name)}/price`)) : {}]); return { nom: d.name.toLowerCase(), v: { org: org.ext_id, equipe: org.name, achete, expire: achete ? j10(d.expiresAt) : null, auto: achete ? (d.renew === true ? true : d.renew === false ? false : null) : null, prix: px.v ? Number(px.v.renewalPrice ?? px.v.renewal_price) || null : null, devise: 'USD', annees: px.v && px.v.years || null, service: d.serviceType || '', verifie: d.verified !== false, mal_configure: cf.v ? cf.v.misconfigured === true : null, dns: cf.v ? cf.v.configuredBy || '' : '', erreur: cf.e || '' } }; });
}
const AB = { hostinger: 'Hostinger', vercel: 'Vercel' };
async function synchroniser() {
  const [A, O, R, I, P, avant] = await Promise.all([D.q('cc_accounts', 'provider=in.(hostinger,vercel)&active=is.true&vault_id=not.is.null'), D.q('cc_orgs', 'provider=eq.vercel&limit=200'), D.q('cc_registrars', 'builtin=not.is.null'), D.q('cc_infra', 'genre=eq.site&select=ext_id,name,data,project_id,org_id&limit=3000'), D.q('cc_projects', 'deleted_at=is.null&select=id,name,site_url&limit=2000'), D.q('cc_domains', 'limit=2000')]), par = new Map(), erreurs = [], lus = [], formes = {};
  const met = (n, k, v) => { const o = par.get(n) || {}; if (k === 'vercel') (o.vercel = o.vercel || []).push(v); else o[k] = v; par.set(n, o); };
  for (const a of A) try {
    const t = await D.rpc('cc_vault_get', { p_id: a.vault_id });
    if (a.provider === 'hostinger') { const r = await hostinger(t); for (const x of r.out) met(x.nom, 'hostinger', { ...x.h, compte: a.id }); formes[a.id] = { abonnements: r.subs, domaines: r.formes }; lus.push('hostinger'); }
    else for (const o of O.filter((y) => y.account_id === a.id)) { for (const x of await vercel(t, o)) met(x.nom, 'vercel', { ...x.v, compte: a.id }); lus.push('vercel:' + o.ext_id); }
  } catch (e) { erreurs.push(`${AB[a.provider]} (${a.label}) : ${e.lisible ? e.message : 'lecture impossible'}`); if (!e.lisible) await D.ins('cc_errors', { source: 'domaines ' + a.provider, message: net(e.message) }).catch(() => {}); }
  const t = now(), reg = (b) => (R.find((r) => r.builtin === b) || {}).id || null, hote = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }; let nouveaux = 0;
  for (const [n, f] of par) {
    const o = avant.find((x) => x.name === n), vendu = (f.vercel || []).find((v) => v.achete), h = f.hostinger, sites = I.filter((i) => (i.data.domaines || []).some((d) => d.replace(/^\*\./, '') === n || d.endsWith('.' + n))).map((i) => ({ nom: i.name, org: (O.find((x) => x.id === i.org_id) || {}).name || '', projet: i.project_id, adresses: i.data.domaines.filter((d) => d.replace(/^\*\./, '') === n || d.endsWith('.' + n)) }));
    const p = (sites.find((s) => s.projet) || {}).projet || (P.find((x) => hote(x.site_url) === n) || {}).id || null, r = { fournisseur: { ...f, sites }, synced_at: t, updated_at: t };
    if (h || vendu) { const exp = h ? h.expire : vendu.expire, auto = h ? (h.abonnement ? h.abonnement.auto : null) : vendu.auto, px = h ? h.abonnement && h.abonnement.prix : vendu.prix; r.registrar_id = reg(h ? 'hostinger' : 'vercel'); if (exp) r.expires_on = exp; r.auto_renew = auto; if (px != null) { r.price = px; r.currency = h ? h.abonnement.devise : vendu.devise; } if (h) r.status = h.statut === 'active' ? 'actif' : h.statut === 'expired' ? 'expire' : 'a_verifier';
      if (o && o.expires_on && exp && exp > o.expires_on) { await journal(n, 'renouvele', `Nouvelle expiration lue chez ${h ? 'Hostinger' : 'Vercel'} : ${exp} (avant : ${o.expires_on})`, true, { avant: o.expires_on, apres: exp }); if (o.paye_le) { r.paye_le = null; r.paye_exp = null; } }
      if (o && o.synced_at && o.auto_renew !== null && auto !== null && o.auto_renew !== auto) await journal(n, 'auto', `Renouvellement automatique ${auto ? 'activé' : 'désactivé'} chez le fournisseur`, true, { avant: o.auto_renew, apres: auto }); }
    if (o) { if (!o.project_id && p) r.project_id = p; await D.upd('cc_domains', { id: o.id }, r); } else { await D.ins('cc_domains', { name: n, project_id: p, status: 'actif', ...r }, 'name'); await journal(n, 'trouve', `Domaine trouvé chez ${[h && 'Hostinger', f.vercel && 'Vercel'].filter(Boolean).join(' et ')}`); nouveaux++; }
  }
  await D.up('cc_settings', { key: 'domaines_sync', value: { le: t, erreurs, lus: lus.length, domaines: par.size, formes }, updated_at: t }, 'key'); return { domaines: par.size, nouveaux, erreurs };
}
module.exports = { synchroniser, hostinger, vercel, relier, journal };
