'use strict';
/* Copies de sécurité : données du centre, sans code d'accès, empreinte, clé ni session. La restauration remet seulement ce qui manque : elle n'écrase et n'efface rien. */
const crypto = require('crypto'), D = require('./db');
const T = [['cc_projects', 'id', ['access_hash', 'access_vault']], ['cc_payments', 'id'], ['cc_templates', 'id'], ['cc_messages', 'id'], ['cc_notes', 'id'], ['cc_comments', 'id'], ['cc_requests', 'id'], ['cc_maintenance', 'id'], ['cc_recipients', 'id'], ['cc_accounts', 'id', ['vault_id', 'hint']], ['cc_reminders', 'id'], ['cc_regles', 'id'], ['cc_registrars', 'id'], ['cc_domains', 'id'], ['cc_covers', 'project_id'], ['cc_images', 'id'], ['cc_settings', 'key'], ['cc_incidents', 'id', [], '&limit=2000&order=opened_at.desc']];
const HIDE = ['first', 'mail', 'sonde', 'note_acces'];
async function build() {
  const data = {}, counts = {};
  for (const [t, , drop, x] of T) { let r = await D.q(t, 'select=*' + (x || '&limit=20000')); if (t === 'cc_settings') r = r.filter((s) => !HIDE.includes(s.key)); if (drop) r = r.map((o) => { o = { ...o }; for (const k of drop) delete o[k]; return o; }); data[t] = r; counts[t] = r.length; }
  const s = JSON.stringify(data); return { data, counts, size: Buffer.byteLength(s), sha: crypto.createHash('sha256').update(s).digest('hex') };
}
async function make(kind) {
  const b = await build(), [r] = await D.ins('cc_backups', { kind, ...b }); const old = await D.q('cc_backups', 'kind=eq.auto&order=created_at.desc&offset=14&limit=50&select=id'); for (const o of old) await D.del('cc_backups', { id: o.id }); return { id: r.id, created_at: r.created_at, counts: b.counts, size: b.size };
}
async function daily() { const [l] = await D.q('cc_backups', 'order=created_at.desc&limit=1&select=created_at'); if (l && Date.now() - new Date(l.created_at) < 23.5 * 3600000) return 0; await make('auto'); return 1; }
async function restore(b) { const out = {}; for (const [t, key] of T) { const rows = (b.data || {})[t] || []; let n = 0; if (t === 'cc_settings') continue; for (let i = 0; i < rows.length; i += 200) n += (await D.ins(t, rows.slice(i, i + 200), key)).length; if (n) out[t] = n; } return out; }
module.exports = { make, daily, restore };
