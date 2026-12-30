'use strict';
/* Incidents, notifications et mise en file des e-mails. Un incident = une boutique + un composant + une fonction : jamais répété tant qu'il est ouvert. */
const D = require('./db');
const COMP = { github: 'Dépôt de code', database: 'Base de données', vercel: 'Hébergement', domain: 'Domaine et certificat', server: 'Serveur et application' };
const KINDS = { incident: 'Problèmes techniques', deploy: 'Échecs de déploiement', connection: 'Connexions aux infrastructures', resolved: 'Problèmes résolus', payment: 'Renouvellements, échéances et retards', request: 'Demandes des clients', security: 'Alertes de sécurité', note: 'Rappels personnalisés et rappels de notes', quota: 'Quotas et limites des services' };
const when = (d) => new Date(d || Date.now()).toLocaleString('fr-FR', { timeZone: 'Africa/Dakar', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const kindOf = (target, part) => target === 'vercel' && part === 'deploiement' ? 'deploy' : ['acces', 'projet', 'api', 'connexion'].includes(part) ? 'connection' : 'incident';
/* Chaque adresse a ses propres choix : ses types d'alertes, et les alertes critiques si elle les accepte. */
async function mail({ kind, severity, subject, body, dedupe, incident_id }) {
  const to = await D.q('cc_recipients', 'active=is.true&select=email,kinds,critical'); const rows = to.filter((t) => (severity === 'critical' && t.critical) || t.kinds.includes(kind)).map((t) => ({ recipient: t.email, kind, severity, subject, body, incident_id: incident_id || null, dedupe: dedupe + ':' + t.email }));
  if (rows.length) await D.ins('cc_emails', rows, 'dedupe'); return rows.length;
}
const link = async (shop) => { const p = await D.one('cc_settings', { key: 'platform' }); const u = ((p && p.value.url) || 'https://www.221.digital') + '/admin?=1'; return u + (shop ? '#/boutique/' + shop.id + '/sante' : '#/sante'); };
async function open(shop, target, part, feature, error, severity) {
  const r = await D.rpc('cc_incident_open', { p_project: shop ? shop.id : null, p_target: target, p_part: part, p_feature: feature, p_error: error, p_severity: severity }); if (!r.new) return r;
  const name = shop ? shop.name : '221 Digital', need = severity === 'critical' ? 'Intervention nécessaire' : 'À vérifier';
  await D.ins('cc_notifications', { kind: 'incident', severity, title: `${name} — ${feature} — ${need}`, body: `${COMP[target]} : ${error}`, project_id: shop ? shop.id : null, incident_id: r.id, dedupe: 'inc:' + r.id }, 'dedupe');
  await mail({ kind: kindOf(target, part), severity, incident_id: r.id, dedupe: 'inc:' + r.id, subject: `${severity === 'critical' ? '[Critique] ' : ''}${name} — ${feature} — ${error}`.slice(0, 180), body: `Boutique : ${name}\nComposant : ${COMP[target]}\nFonction : ${feature}\nErreur : ${error}\nGravité : ${severity === 'critical' ? 'critique' : 'à surveiller'}\nDétecté le : ${when(r.opened_at)} (heure de Dakar)\nStatut : détecté\n\n${need}.\nOuvrir la fiche : ${await link(shop)}` });
  return r;
}
async function close(i, shop, how) {
  const now = new Date().toISOString(); const [x] = await D.upd('cc_incidents', `id=eq.${i.id}&closed_at=is.null`, { closed_at: now, status: 'resolved' }); if (!x) return;
  const name = shop ? shop.name : '221 Digital';
  await D.ins('cc_notifications', { kind: 'incident', severity: 'success', title: `${name} — ${i.feature} — Résolu`, body: how || 'Le contrôle est de nouveau réussi.', project_id: shop ? shop.id : null, incident_id: i.id, dedupe: 'fix:' + i.id }, 'dedupe');
  await mail({ kind: 'resolved', severity: 'info', incident_id: i.id, dedupe: 'fix:' + i.id, subject: `[Résolu] ${name} — ${i.feature}`.slice(0, 180), body: `Boutique : ${name}\nFonction : ${i.feature}\nErreur précédente : ${i.error}\nDétecté le : ${when(i.opened_at)}\nRésolu le : ${when(now)} (heure de Dakar)\n\n${how || 'Le contrôle est de nouveau réussi.'}` });
}
async function evaluate(shop, rows) {
  const cur = await D.q('cc_incidents', (shop ? 'project_id=eq.' + shop.id : 'project_id=is.null') + '&closed_at=is.null');
  for (const r of rows) for (const p of r.parts) {
    if (p.plat) continue;   // une panne centrale donne une seule alerte, sur la plateforme
    const i = cur.find((x) => x.target === r.target && x.part === p.k);
    if (p.s === 'bad') await open(shop, r.target, p.k, p.l, p.d || 'Erreur détectée', p.sev || 'warning'); else if (i && (p.s === 'ok' || p.s === 'warn')) await close(i, shop);
  }
  if (!shop) { const c = cur.find((x) => x.part === 'central'); if (c) await close(c, null, 'Le serveur central répond de nouveau.'); }
}
module.exports = { evaluate, open, close, mail, COMP, KINDS, when, kindOf };
