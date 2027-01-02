'use strict';
/* Optimisations appliquées aux sites par la connexion GitHub du propriétaire.
   Une correction est d'abord proposée sur une branche à part : le site en ligne ne change pas. Elle n'est publiée que sur un clic, après un essai réussi chez Vercel, et peut être annulée. */
const D = require('./db'), { appel, err, net, parLots } = require('./infra/appel'), { RECETTES } = require('./recettes'), { REGLAGES } = require('./reglages');
const now = () => new Date().toISOString(), gh = (t, c, o) => appel('github', t, c, o), BR = '221-digital/allegement', { fail } = D;
async function jeton(depot) {
  const i = (await D.q('cc_infra', 'provider=eq.github&genre=eq.depot&select=name,org_id&limit=3000')).find((x) => x.name.toLowerCase() === depot.toLowerCase()); if (!i) throw err(`Le dépôt ${depot} n’est visible par aucun compte GitHub connecté`, { definitif: true });
  const o = await D.one('cc_orgs', { id: i.org_id }, 'select=account_id'), a = o && await D.one('cc_accounts', { id: o.account_id }, 'select=vault_id'), k = a && a.vault_id && await D.rpc('cc_vault_get', { p_id: a.vault_id }); if (!k) throw err('La clé GitHub de ce dépôt manque', { definitif: true }); return k;
}
const maj = (id, p) => D.upd('cc_optims', { id }, { ...p, updated_at: now() });
/* Fiches des corrections connues, créées quand le dépôt est visible */
async function semer() { const [I, O] = await Promise.all([D.q('cc_infra', 'provider=eq.github&genre=eq.depot&select=name&limit=3000'), D.q('cc_optims', 'select=cle')]); for (const [k, r] of Object.entries(RECETTES)) if (!O.some((o) => o.cle === k) && I.some((i) => i.name.toLowerCase() === r.depot.toLowerCase())) await D.ins('cc_optims', { cle: k, recette: k, site: r.depot, titre: r.titre, constat: r.constat, effet: r.effet, risque: r.risque, etat: 'prete' }, 'cle'); }
/* Lit le code actuel, calcule la correction et la dépose sur une branche, avec une demande de fusion */
async function calculer(cle, niveau) {
  const r = RECETTES[cle] || REGLAGES[cle]; if (!r) throw err('Correction inconnue', { definitif: true }); const t = await jeton(r.depot), R = '/repos/' + r.depot, info = await gh(t, R), br = info.default_branch, tete = (await gh(t, `${R}/git/ref/heads/${br}`)).object.sha, arbre = (await gh(t, `${R}/git/commits/${tete}`)).tree.sha, src = {};
  const noms = r.lire.some((f) => f.endsWith('?')) ? new Set((await gh(t, `${R}/git/trees/${arbre}`)).tree.map((x) => x.path)) : null;
  for (const n of r.lire) { const f = n.replace(/\?$/, ''); if (f !== n && !noms.has(f)) continue; src[f] = Buffer.from(await (await gh(t, `${R}/contents/${f}?ref=${tete}`, { brut: true, headers: { Accept: 'application/vnd.github.raw+json' }, delai: 60000 })).arrayBuffer()); }
  return { r, t, R, br, tete, arbre, x: r.faire(src, niveau) };
}
/* Aperçu d'un réglage : calculé sur le code actuel du site, sans rien écrire */
async function apercu(cle, niveau) { const { x } = await calculer(cle, niveau); return { avant: x.avant, apres: { niveau: x.apres.niveau, texte: x.apres.texte, gain: x.apres.gain }, lignes: x.lignes }; }
const fermer = async (o) => { if (o.etat === 'proposee' && (o.apres || {}).pr) { const t = await jeton(o.site); await gh(t, `/repos/${o.site}/pulls/${o.apres.pr}`, { method: 'PATCH', body: { state: 'closed' } }); } };
/* Un réglage choisi devient une correction comme les autres : branche à part, essai Vercel, publication sur clic, retour possible */
async function regler(cle, niveau) {
  const r = REGLAGES[cle], a = await apercu(cle, niveau); if (a.avant.niveau === niveau && a.lignes.every(([x, y]) => x === y)) throw fail(409, 'Le site est déjà sur ce réglage.'); const k = 'reglage:' + cle, v = await D.one('cc_optims', { cle: k }); if (v) await fermer(v);
  const l = { recette: cle, site: r.depot, titre: `${r.nom} : ${r.titre.toLowerCase()}, réglage ${r.crans[niveau].n.toLowerCase()}`, constat: r.quoi, effet: r.crans[niveau].t, risque: r.risque, etat: 'prete', avant: {}, apres: { niveau }, lien: '', erreur: '', publiee_at: null }; const [o] = v ? await maj(v.id, l) : await D.ins('cc_optims', { cle: k, ...l });
  try { await proposer(o); } catch (e) { await maj(o.id, { erreur: net(e.message).slice(0, 300) }); throw e; } return D.one('cc_optims', { id: o.id });
}
async function proposer(o) {
  const { r, t, R, br, tete, arbre, x } = await calculer(o.recette, (o.apres || {}).niveau || 0), T = REGLAGES[o.recette] ? o : r; if (REGLAGES[o.recette] && x.lignes.every(([a, b]) => a === b)) throw err('Le site est déjà sur ce réglage.', { definitif: true });
  const l = [...x.fichiers], blobs = await parLots(l, 5, async ([path, b]) => ({ path, mode: '100644', type: 'blob', sha: (await gh(t, R + '/git/blobs', { method: 'POST', body: { content: b.toString('base64'), encoding: 'base64' }, delai: 60000 })).sha }));
  const tr = await gh(t, R + '/git/trees', { method: 'POST', body: { base_tree: arbre, tree: blobs }, delai: 60000 }), c = await gh(t, R + '/git/commits', { method: 'POST', body: { message: T.titre + '\n\nProposé par le centre de contrôle de 221 Digital.', tree: tr.sha, parents: [tete] } }), nom = `${BR}-${c.sha.slice(0, 7)}`;
  await gh(t, R + '/git/refs', { method: 'POST', body: { ref: 'refs/heads/' + nom, sha: c.sha } });
  const pr = await gh(t, R + '/pulls', { method: 'POST', body: { title: T.titre, head: nom, base: br, body: `${T.constat}\n\n${T.effet}\n\nRisque : ${T.risque}` } });
  const page = x.fichiers.get('accueil.html') || x.fichiers.get('index.html'), empreinte = page && require('crypto').createHash('sha256').update(page).digest('hex');
  await maj(o.id, { etat: 'proposee', avant: { ...x.avant, commit: tete }, apres: { ...x.apres, commit: c.sha, pr: pr.number, branche: br, tete: nom, empreinte: x.apres.preuve ? '' : empreinte }, lien: pr.html_url, erreur: '' }); return pr.number;
}
/* Résultat de l'essai de construction chez Vercel, écrit par Vercel sur le commit */
async function essai(o) { const t = await jeton(o.site), R = '/repos/' + o.site, [s, k] = await Promise.all([gh(t, `${R}/commits/${o.apres.commit}/status`), gh(t, `${R}/commits/${o.apres.commit}/check-runs`).catch(() => ({ check_runs: [] }))]), v = (s.statuses || []).find((x) => /vercel/i.test(x.context)), w = v ? null : (k.check_runs || []).find((x) => /vercel/i.test(x.name + ((x.app || {}).slug || ''))); return v ? { etat: v.state, lien: v.target_url, texte: net(v.description) } : w ? { etat: w.status !== 'completed' ? 'pending' : w.conclusion === 'success' ? 'success' : 'failure', lien: w.details_url, texte: w.conclusion || '' } : { etat: 'absent', texte: 'Vercel n’a pas encore répondu' }; }
async function publier(o) {
  if (o.etat !== 'proposee') throw fail(409, 'Cette correction n’est pas prête à être publiée.'); const e = await essai(o); if (e.etat !== 'success') throw fail(409, e.etat === 'failure' || e.etat === 'error' ? `L’essai a échoué chez Vercel${e.texte ? ' : ' + e.texte : ''}. Rien n’a été publié.` : 'L’essai chez Vercel n’est pas terminé. Réessayez dans une minute.');
  const t = await jeton(o.site), R = '/repos/' + o.site, tete = (await gh(t, `${R}/git/ref/heads/${o.apres.branche}`)).object.sha; if (tete !== o.avant.commit) { await maj(o.id, { etat: 'prete', erreur: '' }); throw fail(409, 'Le site a été modifié depuis la préparation. La correction est recalculée sur la version actuelle : revenez dans quelques minutes.'); }
  const m = await gh(t, `${R}/pulls/${o.apres.pr}/merge`, { method: 'PUT', body: { sha: o.apres.commit, merge_method: 'squash' } }); return (await maj(o.id, { etat: 'publiee', publiee_at: now(), apres: { ...o.apres, fusion: m.sha }, erreur: '' }))[0];
}
/* Retour : le code d'avant est remis tel quel, dans un nouveau commit. Refusé si le site a changé depuis, pour ne jamais effacer un travail plus récent. */
async function annuler(o) {
  const t = await jeton(o.site), R = '/repos/' + o.site; if (o.etat === 'proposee' || o.etat === 'prete' || o.etat === 'constat') { if (o.apres.pr) await gh(t, `${R}/pulls/${o.apres.pr}`, { method: 'PATCH', body: { state: 'closed' } }); return (await maj(o.id, { etat: 'ecartee' }))[0]; }
  if (!['publiee', 'verifiee'].includes(o.etat)) throw fail(409, 'Rien à annuler.'); const ref = `${R}/git/refs/heads/${o.apres.branche}`, tete = (await gh(t, `${R}/git/ref/heads/${o.apres.branche}`)).object.sha; if (tete !== o.apres.fusion) throw fail(409, 'Le site a été modifié après cette correction : l’annulation automatique effacerait ces changements. Elle est donc refusée.');
  const arbre = (await gh(t, `${R}/git/commits/${o.avant.commit}`)).tree.sha, c = await gh(t, R + '/git/commits', { method: 'POST', body: { message: 'Retour à la version précédente\n\nDemandé depuis le centre de contrôle de 221 Digital.', tree: arbre, parents: [tete] } }); await gh(t, ref, { method: 'PATCH', body: { sha: c.sha, force: false } }); return (await maj(o.id, { etat: 'annulee', apres: { ...o.apres, retour: c.sha } }))[0];
}
/* Après publication, la vraie page en ligne est relue : même contenu attendu, photos présentes, cache actif */
async function verifier(o) {
  const s = (await D.q('cc_infra', 'provider=eq.vercel&genre=eq.site&select=data&limit=3000')).find((i) => String(i.data.depot || '').toLowerCase() === o.site.toLowerCase() && (i.data.domaines || []).length); if (!s) throw err('Adresse du site inconnue'); const h = s.data.domaines.find((d) => !/\.vercel\.app$/.test(d) && /^www\./.test(d)) || s.data.domaines.find((d) => !/\.vercel\.app$/.test(d)) || s.data.domaines[0], u = 'https://' + h;
  const r = await fetch(u + '/', { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': '221-digital-centre' } }), b = Buffer.from(await r.arrayBuffer()), ok = r.status === 200 && (o.apres.preuve ? b.includes(o.apres.preuve) : require('crypto').createHash('sha256').update(b).digest('hex') === o.apres.empreinte), M = [...new Set(b.toString('utf8').match(/\/medias\/[0-9a-f]{20}\.[a-z0-9]+/g) || [])], essais = M.slice(0, 12), bons = ok ? (await Promise.all(essais.map((m) => fetch(u + m, { method: 'HEAD', signal: AbortSignal.timeout(15000) }).then((x) => x.status === 200 && /immutable/.test(x.headers.get('cache-control') || ''), () => false)))).filter(Boolean).length : 0;
  const v = { le: now(), adresse: u, statut: r.status, page: b.length, medias: M.length, testes: essais.length, bons, cache: r.headers.get('x-vercel-cache') || '' }; if (ok && bons === essais.length) { await maj(o.id, { etat: 'verifiee', apres: { ...o.apres, mesure: v }, erreur: '' }); return true; }
  const age = Date.now() - Date.parse(o.publiee_at); await maj(o.id, { apres: { ...o.apres, mesure: v }, erreur: age > 15 * 60000 ? (r.status !== 200 ? `Le site répond ${r.status}. Vérifiez-le, ou annulez la correction.` : ok ? `${essais.length - bons} photo(s) ne répondent pas. Vérifiez le site, ou annulez la correction.` : 'La nouvelle page n’est pas encore en ligne : le déploiement Vercel a peut-être échoué.') : '' }); return false;
}
async function passer(fin) {
  await semer(); let n = 0; for (const o of await D.q('cc_optims', 'etat=in.(prete,proposee,publiee)&order=created_at&limit=10')) { if (Date.now() > fin) break; if (o.etat === 'prete' && o.erreur && Date.now() - Date.parse(o.updated_at) < 3600000) continue;
    try { if (o.etat === 'prete') await proposer(o); else if (o.etat === 'proposee') { const e = await essai(o), v = (o.apres || {}).essai || {}; if (v.etat !== e.etat || v.texte !== e.texte) await maj(o.id, { apres: { ...o.apres, essai: { ...e, le: now() } }, erreur: '' }); } else if (Date.now() - Date.parse(o.publiee_at) > 60000) await verifier(o); n++; } catch (e) { await maj(o.id, { erreur: net(e.message).slice(0, 300) }); } } return n;
}
module.exports = { regler, apercu, passer, proposer, publier, annuler, verifier, essai, semer };
