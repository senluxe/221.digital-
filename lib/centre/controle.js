'use strict';
/* Centre de contrôle : réunit les consommations, les fournisseurs, les corrections et leur historique. Lecture seule, sauf les corrections demandées par l'administrateur. */
const D = require('./db'), O = require('./optim'); const { fail } = D, UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const un = async (v) => { if (!UUID.test(String(v || ''))) throw fail(400, 'Référence invalide.'); const o = await D.one('cc_optims', { id: v }); if (!o) throw fail(404, 'Correction introuvable.'); return o; };
const lisible = async (f) => { try { return await f(); } catch (e) { if (e.pub) throw e; throw fail(502, e.lisible ? e.message : 'L’opération n’a pas abouti.'); } };
const routes = (A) => ({
  'GET controle': async () => {
    const [c, orgs, infra, optims, j, a] = await Promise.all([D.rpc('cc_conso_vue', { p_jours: 62 }), D.q('cc_orgs', 'select=id,provider,ext_id,name,plan,etat,detail,droits,url&limit=300'), D.q('cc_infra', 'genre=in.(site,depot,base)&select=id,org_id,provider,genre,ext_id,name,etat,url,liens,services,project_id,data&limit=3000'), D.q('cc_optims', 'order=created_at'), D.q('cc_domaine_journal', 'order=created_at.desc&limit=60'), D.q('cc_audit', 'action=in.(optim.publie,optim.annule,optim.ecarte,optim.relance,quota.compte_ajoute,quota.cle_refusee)&order=created_at.desc&limit=60&select=id,action,detail,created_at')]);
    return { ...c, orgs, infra: infra.map(({ data, ...i }) => ({ ...i, adresse: (data || {}).adresse || '', domaines: (data || {}).domaines || [], depot: (data || {}).depot || '', cadre: (data || {}).cadre || '' })), optims, journal: j, actions: a };
  },
  'GET optim/essai': async (c) => lisible(async () => { const o = await un(c.query.get('id')); return o.etat === 'proposee' ? O.essai(o) : { etat: '' }; }),
  'POST optim/publier': async (c) => { A.fresh(c.session); return lisible(async () => { const o = await O.publier(await un(c.body.id)); await c.audit('optim.publie', null, { nom: o.titre }); return { optim: o }; }); },
  'POST optim/annuler': async (c) => { A.fresh(c.session); return lisible(async () => { const o = await un(c.body.id), x = await O.annuler(o); await c.audit(x.etat === 'annulee' ? 'optim.annule' : 'optim.ecarte', null, { nom: o.titre }); return { optim: x }; }); },
  'POST optim/relancer': async (c) => { const o = await un(c.body.id); if (!['ecartee', 'annulee', 'prete'].includes(o.etat)) throw fail(409, 'Cette correction est déjà en cours.'); const [x] = await D.upd('cc_optims', { id: o.id }, { etat: 'prete', erreur: '', updated_at: new Date().toISOString() }); await c.audit('optim.relance', null, { nom: o.titre }); return { optim: x }; }
});
module.exports = { routes };
