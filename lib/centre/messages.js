'use strict';
/* Calcul des messages dus. L'unicité (message, boutique, occurrence) en base interdit les doublons. */
const D = require('./db');
const day = (d) => new Date(d).toISOString().slice(0, 10);
const DAY = 86400000;
function occurrence(m, shop, session, now = Date.now()) {
  const today = day(now), start = new Date(m.start_at).getTime();
  if (!m.active || m.deleted_at || (m.project_id && m.project_id !== shop.id)) return null;
  if (start > now || (m.end_at && new Date(m.end_at).getTime() < now)) return null;
  if (m.stop_when_paid && !['retard', 'attente'].includes(shop.sub_status)) return null;
  switch (m.mode) {
    case 'now': case 'scheduled': return 'unique';
    case 'daily': return 'j:' + today;
    case 'every_10_days': return 'd:' + Math.floor((Date.parse(today) - Date.parse(day(start))) / (10 * DAY));
    case 'each_login': return session ? 's:' + session : null;
    case 'on_signup': return new Date(shop.created_at).getTime() >= start ? 'inscription' : null;
    case 'before_due': { if (!shop.next_due || !['paye', 'attente'].includes(shop.sub_status)) return null; const left = (Date.parse(shop.next_due) - Date.parse(today)) / DAY; return left >= 0 && left <= m.days_before ? 'e:' + shop.next_due : null; }
    case 'overdue': return shop.sub_status === 'retard' ? 'r:' + shop.next_due + ':' + today : null;
  }
  return null;
}
async function sync(shop, session) {
  const ms = await D.q('cc_messages', `active=is.true&deleted_at=is.null&start_at=lte.${new Date().toISOString()}&or=(project_id.is.null,project_id.eq.${shop.id})&order=created_at.desc&limit=200`);
  const due = ms.map((m) => ({ m, o: occurrence(m, shop, session) })).filter((x) => x.o);
  if (!due.length) return [];
  await D.ins('cc_deliveries', due.map((x) => ({ message_id: x.m.id, project_id: shop.id, occurrence: x.o })), 'message_id,project_id,occurrence');
  const rows = await D.q('cc_deliveries', `project_id=eq.${shop.id}&message_id=in.(${due.map((x) => x.m.id).join(',')})&dismissed_at=is.null&select=id,message_id,occurrence,created_at,shown_at`);
  return due.map((x) => { const r = rows.find((d) => d.message_id === x.m.id && d.occurrence === x.o); return r && { id: r.id, title: x.m.title, body: x.m.body, kind: x.m.kind, at: r.created_at, seen: !!r.shown_at }; }).filter(Boolean);
}
async function ack(shopId, ids, dismiss) {
  const ok = [].concat(ids || []).filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 50); if (!ok.length) return;
  const now = new Date().toISOString(), w = `project_id=eq.${shopId}&id=in.(${ok.join(',')})`;
  await D.upd('cc_deliveries', w + '&shown_at=is.null', { shown_at: now, shown_count: 1 });
  if (dismiss) await D.upd('cc_deliveries', w, { dismissed_at: now });
}
module.exports = { occurrence, sync, ack };
