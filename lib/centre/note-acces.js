'use strict';
/* Note « Code d'accès du gestionnaire ». Source unique : cc_admins. La connexion vérifie l'empreinte (code_hash) ; la valeur, chiffrée dans le coffre de la base, n'est lue qu'ici, et seulement si elle correspond encore à l'empreinte. Rien n'est recopié dans la note. */
const D = require('./db'), A = require('./auth'); const { fail } = D;
const CLE = 'note_acces', IDENT = 'note du code', lire = () => D.one('cc_settings', { key: CLE }), now = () => new Date().toISOString();
const assurer = async (l) => { if (l.some((n) => n.special === 'acces')) return l; try { const [n] = await D.ins('cc_notes', { title: 'Code d’accès du gestionnaire', category: 'Technique', pinned: true, special: 'acces' }); return [n, ...l]; } catch (e) { return l; } };
const intouchable = async (ids) => { const l = [].concat(ids).filter(Boolean); if (l.length && (await D.q('cc_notes', `id=in.(${l.join(',')})&special=not.is.null&select=id&limit=1`)).length) throw fail(409, 'Cette note se met à jour toute seule : elle ne se modifie pas et ne se supprime pas.', 'speciale'); };
const routes = () => ({
  'GET note/acces': async () => { const [x, a] = await Promise.all([lire(), A.admin()]); return { defini: !!x, relie: !!a.code_vault, change_at: a.code_at }; },
  'POST note/acces': async (c) => {
    const x = await lire(); if (!x) throw fail(409, 'Le code de consultation n’est pas encore défini.', 'sans-code'); await A.guard('admin', IDENT, c.req);
    if (!A.verifyCode(String(c.body.code || ''), x.value.hash)) { await A.log('admin', c.req, false, IDENT, null, 'code de consultation'); throw await A.incorrect('admin', IDENT, c.req, 'Code de consultation incorrect.'); }
    const a = await A.admin(), v = a.code_vault ? await D.rpc('cc_vault_get', { p_id: a.code_vault }) : null;
    if (!v || !A.verifyCode(v, a.code_hash)) { if (a.code_vault) { await D.upd('cc_admins', { id: a.id }, { code_vault: null }); await D.rpc('cc_vault_del', { p_id: a.code_vault }); } throw fail(409, 'La note doit être reliée une fois à votre code actuel.', 'a-relier'); }
    await c.audit('note.acces_consulte'); return { code: v, change_at: a.code_at };
  },
  /* Code de consultation : il ouvre seulement cette note, jamais l'administration */
  'POST note/acces/definir': async (c) => {
    A.fresh(c.session); const n = String(c.body.code || ''); if (n !== String(c.body.confirm || '')) throw fail(400, 'Les deux codes ne sont pas identiques.'); if (n.length < 8 || n.length > 200) throw fail(400, 'Choisissez au moins 8 caractères.');
    const a = await A.admin(); if (A.verifyCode(n, a.code_hash)) throw fail(400, 'Choisissez un code différent de votre code d’accès au gestionnaire.'); await D.up('cc_settings', { key: CLE, value: { hash: A.hashCode(n), at: now() }, updated_at: now() }, 'key'); await c.audit('note.acces_protege'); return {};
  }
});
module.exports = { assurer, intouchable, routes };
