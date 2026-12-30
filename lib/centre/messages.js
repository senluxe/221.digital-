'use strict';
/* Campagnes : ciblage, occurrences dues, remises. L'unicité (message, boutique, occurrence) en base interdit les doublons. */
const D = require('./db'), R = require('./rythme');
const day = (d) => new Date(d).toISOString().slice(0, 10), DAY = 86400000;
const PH = 'DÉSACTIVER LE VERROUILLAGE';
const health = (s) => { const v = Object.values(s.health || {}).map((c) => c.pct).filter((x) => x != null); return v.length ? Math.min(...v) : null; };
function matches(m, s) {
  if (m.targets) return m.targets.includes(s.id); if (m.project_id) return m.project_id === s.id; const f = m.filters; if (!f) return s.status === 'active';
  return (!f.status || !f.status.length ? s.status === 'active' : f.status.includes(s.status)) && (!f.sub_status || !f.sub_status.length || f.sub_status.includes(s.sub_status)) && (!f.plan || s.plan === f.plan) && (!f.period || s.period === f.period) && (!f.health || (health(s) != null && health(s) < 100));
}
function occurrence(m, shop, session, now = Date.now()) {
  const rule = m.rule || {}, today = R.local(now, rule.tz || 'Africa/Dakar').date, start = new Date(m.start_at).getTime();
  if (!m.active || m.brouillon || m.deleted_at || !matches(m, shop)) return null;
  if (start > now || (m.end_at && new Date(m.end_at).getTime() < now)) return null;
  if (!R.ouvert(rule, now, m.mode === 'recurring' ? start : undefined)) return null;   // jours et heures d'affichage choisis
  if ((m.design || {}).cdfin === 'masquer' && m.countdown_to && new Date(m.countdown_to).getTime() <= now) return null;
  if ((m.stop_when_paid || m.lock === 'paid') && !['retard', 'attente'].includes(shop.sub_status)) return null;
  switch (m.mode) {
    case 'now': case 'scheduled': return 'unique';
    case 'recurring': { const k = R.periode(rule, start, now); return k === null ? null : 'p:' + k; }
    case 'inactive': { const last = shop.last_login || shop.created_at; return now - new Date(last).getTime() >= m.days_before * DAY ? 'i:' + day(last) : null; }
    case 'incident': return shop.open_incidents > 0 ? 'n:' + today : null;
    case 'daily': return 'j:' + today;
    case 'every_10_days': return 'd:' + Math.floor((Date.parse(today) - Date.parse(day(start))) / (10 * DAY));
    case 'each_login': return session ? 's:' + session : null;
    case 'on_signup': return new Date(shop.created_at).getTime() >= start ? 'inscription' : null;
    case 'before_due': { if (!shop.next_due || !['paye', 'attente'].includes(shop.sub_status)) return null; const left = (Date.parse(shop.next_due) - Date.parse(today)) / DAY; return left >= 0 && left <= m.days_before ? 'e:' + shop.next_due : null; }
    case 'overdue': return shop.sub_status === 'retard' ? 'r:' + shop.next_due + ':' + today : null;
  }
  return null;
}
const fill = (t, s) => String(t || '').replace(/\{\{\s*(boutique|proprietaire|echeance|montant|formule)\s*\}\}/g, (_, k) => ({ boutique: s.name, proprietaire: s.owner_name || s.name, echeance: s.next_due ? new Date(s.next_due + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'date à confirmer', montant: Number(s.price_xof).toLocaleString('fr-FR').replace(/\u202f/g, ' ') + ' F CFA', formule: s.plan || '' })[k]);
const active = () => D.q('cc_messages', `active=is.true&deleted_at=is.null&start_at=lte.${new Date().toISOString()}&order=created_at.desc&limit=500`);
async function globalLock() { const r = await D.one('cc_settings', { key: 'lock' }); const l = r && r.value; return l && l.active && !(l.until && new Date(l.until) <= new Date()) ? l : null; }
/* Le compteur suit une date fixe ou la vraie échéance de chaque boutique */
const compteur = (m, s) => (m.design || {}).cdsrc === 'echeance' ? (s.next_due ? s.next_due + 'T23:59:59Z' : null) : m.countdown_to;
async function sync(shop, session) {
  const [ms, lock] = await Promise.all([active(), globalLock()]); const due = ms.map((m) => ({ m, o: occurrence(m, shop, session) })).filter((x) => x.o); let out = [];
  if (due.length) {
    await D.ins('cc_deliveries', due.map((x) => ({ message_id: x.m.id, project_id: shop.id, occurrence: x.o })), 'message_id,project_id,occurrence');
    const rows = await D.q('cc_deliveries', `project_id=eq.${shop.id}&message_id=in.(${due.map((x) => x.m.id).join(',')})&dismissed_at=is.null&select=id,message_id,occurrence,created_at,shown_at`);
    out = due.map((x) => { const r = rows.find((d) => d.message_id === x.m.id && d.occurrence === x.o); return r && { id: r.id, title: fill(x.m.title, shop), body: fill(x.m.body, shop), kind: x.m.kind, design: x.m.design, html: fill(x.m.html, { ...shop, name: esc(shop.name), owner_name: esc(shop.owner_name), plan: esc(shop.plan) }), css: x.m.css, lock: x.m.lock, countdown_to: compteur(x.m, shop), at: r.created_at, seen: !!r.shown_at }; }).filter(Boolean);
  }
  if (lock) out.unshift({ id: 'verrou', title: fill(lock.title, shop), body: fill(lock.body, shop), kind: 'maintenance', design: { ...(lock.design || {}), format: 'grand', position: 'plein' }, html: '', css: '', lock: 'manual', countdown_to: lock.until || null, at: lock.since, seen: true });
  return out;
}
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/* Exécuté par le serveur : prépare les remises de toutes les boutiques, même sans connexion */
async function dispatch() {
  const [ms, shops] = await Promise.all([active(), D.q('cc_shops', 'status=in.(active,suspended)&select=id,name,status,sub_status,plan,period,next_due,created_at,health,last_login,open_incidents&limit=2000')]); const rows = [];
  for (const m of ms) for (const s of shops) { const o = occurrence(m, s, null); if (o) rows.push({ message_id: m.id, project_id: s.id, occurrence: o }); }
  let n = 0; for (let i = 0; i < rows.length; i += 500) n += (await D.ins('cc_deliveries', rows.slice(i, i + 500), 'message_id,project_id,occurrence')).length; return n;
}
async function ack(shopId, ids, dismiss, read) {
  const ok = [].concat(ids || []).filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 50); if (!ok.length) return;
  const now = new Date().toISOString(), w = (l) => `project_id=eq.${shopId}&id=in.(${l.join(',')})`;
  await D.upd('cc_deliveries', w(ok) + '&shown_at=is.null', { shown_at: now, shown_count: 1 }); if (!dismiss) return;
  // un message verrouillé ne se ferme que si sa condition est remplie
  const rows = await D.q('cc_deliveries', w(ok) + '&select=id,cc_messages(lock)'); const free = rows.filter((r) => { const l = r.cc_messages.lock; return l === 'none' || (l === 'ack' && read === true); }).map((r) => r.id);
  if (free.length) await D.upd('cc_deliveries', w(free), { dismissed_at: now }); if (free.length < rows.length) throw D.fail(403, 'Ce message reste affiché tant que la condition n’est pas remplie.', 'locked');
}
module.exports = { occurrence, matches, sync, ack, dispatch, globalLock, fill, PH };
