'use strict';
/* Serveur des opérations longues : transferts, sauvegardes, règles et inventaires. Appelé par la base chaque minute, jamais par un navigateur. */
const D = require('../lib/centre/db'), V = require('../lib/centre/infra/surveillance');
module.exports = async (req, res) => {
  const fin = Date.now() + 270000, dire = (c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  try { if (req.method !== 'POST' || !(await D.rpc('cc_cron_ok', { p_key: String(req.headers['x-tache'] || '') }))) return dire(401, { ok: false }); dire(200, { ok: true, ...(await V.passer(fin)) }); }
  catch (e) { console.error('[infra]', e.message); await D.ins('cc_errors', { source: 'infrastructure', message: String(e.message).slice(0, 300) }).catch(() => {}); if (!res.headersSent) dire(500, { ok: false }); }
};
