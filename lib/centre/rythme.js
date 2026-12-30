'use strict';
/* Règles de programmation, partagées par le serveur (envoi) et l'administration (aperçu) : jours, heures, fréquence, fuseau horaire. */
const DAY = 86400000, J = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const fmt = {};
/* Date et heure vues depuis un fuseau horaire */
function local(ms, tz) {
  const f = fmt[tz] || (fmt[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])), date = `${p.year}-${p.month}-${p.day}`;
  return { date, min: Number(p.hour) * 60 + Number(p.minute), dow: ((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1 };
}
/* « 2027-01-15T08:00 » dans un fuseau → instant exact */
function versUTC(s, tz) { if (!s) return null; const want = Date.parse(s.slice(0, 16) + ':00Z'); if (isNaN(want)) return null; let t = want; for (let i = 0; i < 3; i++) { const l = local(t, tz), got = Date.parse(l.date + 'T00:00:00Z') + l.min * 60000; if (got === want) break; t += want - got; } return new Date(t).toISOString(); }
function versLocal(iso, tz) { if (!iso) return ''; const l = local(new Date(iso).getTime(), tz); return `${l.date}T${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`; }
const mins = (h) => { const [a, b] = String(h || '').split(':').map(Number); return a * 60 + (b || 0); };
const tzOf = (r) => (r && r.tz) || 'Africa/Dakar';
/* Heure à laquelle une journée d'envoi commence : le début de la plage horaire, sinon l'heure du premier envoi */
const debutJour = (r, startMs, tz) => r.from && r.to && r.from !== r.to ? mins(r.from) : local(startMs, tz).min;
/* L'affichage est-il permis à cet instant ? Une plage peut passer minuit (22:00 → 06:00). Pour une répétition (startMs),
   le jour compté est celui de la journée d'envoi : à 00:10, un envoi quotidien de 08:00 appartient encore à la veille. */
function ouvert(r, ms, startMs) {
  if (!r) return true; const l = local(ms, tzOf(r)); let d = l.dow;
  if (startMs !== undefined && r.unit !== 'hour' && !(r.from && r.to && r.from !== r.to)) d = local(ms - debutJour(r, startMs, tzOf(r)) * 60000, tzOf(r)).dow;
  if (r.from && r.to && r.from !== r.to) { const a = mins(r.from), b = mins(r.to); if (a < b ? l.min < a || l.min >= b : l.min < a && l.min >= b) return false; if (a > b && l.min < b) d = d === 1 ? 7 : d - 1; }
  return !(r.days && r.days.length && r.days.length < 7 && !r.days.includes(d));
}
/* Numéro de la période en cours pour une répétition : un même numéro = un seul envoi */
function periode(r, startMs, ms) {
  const n = Math.max(1, Number(r.n) || 1), tz = tzOf(r), a = local(startMs, tz), b = local(ms - debutJour(r, startMs, tz) * 60000, tz), d = Math.round((Date.parse(b.date) - Date.parse(a.date)) / DAY);
  if (r.unit === 'hour') return Math.floor((ms - startMs) / (n * 3600000));
  if (r.unit === 'week') { const k = Math.floor((d + a.dow - 1) / 7), w = Math.floor(k / n); if (!(r.days && r.days.length)) return w * 10; return k % n ? null : w * 10 + b.dow; }   // semaine sans envoi : null
  if (r.unit === 'month') { const m = (x) => Number(x.date.slice(0, 4)) * 12 + Number(x.date.slice(5, 7)); let k = m(b) - m(a); const last = new Date(Date.UTC(Number(b.date.slice(0, 4)), Number(b.date.slice(5, 7)), 0)).getUTCDate(); if (Number(b.date.slice(8)) < Math.min(Number(a.date.slice(8)), last)) k--; return Math.floor(k / n); }
  return Math.floor(d / n);
}
/* Prochains envois prévus, calculés avec les mêmes règles que le serveur */
function prochains(m, max = 6, from = Date.now()) {
  const r = m.rule || {}, start = new Date(m.start_at || from).getTime(), end = m.end_at ? new Date(m.end_at).getTime() : Infinity, out = [];
  if (m.mode === 'now') return [new Date(from).toISOString()]; if (!['scheduled', 'daily', 'every_10_days', 'recurring'].includes(m.mode)) return out;
  const rr = m.mode === 'daily' ? { ...r, unit: 'day', n: 1 } : m.mode === 'every_10_days' ? { ...r, unit: 'day', n: 10 } : r; let seen = null;
  const pas = 15 * 60000; for (let t = Math.max(start, from), k = 0; t <= end && out.length < max && k < 12000; t = Math.floor(t / pas) * pas + pas, k++) { if (!ouvert(rr, t, m.mode === 'recurring' ? start : undefined)) continue; if (m.mode === 'scheduled') return [new Date(t).toISOString()]; const p = periode(rr, start, t); if (p === null || p === seen) continue; if (seen === null && t > start && from > start && ouvert(rr, start, m.mode === 'recurring' ? start : undefined) && p === periode(rr, start, from) && t - from > pas) continue; seen = p; out.push(new Date(t).toISOString()); const n = Number(rr.n) || 1; t += rr.unit === 'month' ? (n * 28 - 2) * DAY : rr.unit === 'day' ? (n - 1) * DAY : rr.unit === 'hour' ? n * 3600000 - pas : 0; }
  return out;
}
const U = { hour: ['heure', 'heures'], day: ['jour', 'jours'], week: ['semaine', 'semaines'], month: ['mois', 'mois'] };
/* Résumé en français d'une règle */
function dire(m) {
  const r = m.rule || {}, n = Number(r.n) || 1, u = U[r.unit] || U.day; let t = { now: 'Une fois, tout de suite', scheduled: 'Une fois, à la date choisie', recurring: n === 1 ? (r.unit === 'month' ? 'Tous les mois' : r.unit === 'week' ? 'Toutes les semaines' : r.unit === 'hour' ? 'Toutes les heures' : 'Tous les jours') : `${['week', 'hour'].includes(r.unit) ? 'Toutes' : 'Tous'} les ${n} ${u[1]}`, daily: 'Tous les jours', every_10_days: 'Tous les 10 jours', each_login: 'À chaque connexion', on_signup: 'À l’ajout d’une boutique', before_due: `${m.days_before} jours avant l’échéance`, overdue: 'Chaque jour de retard de paiement', inactive: `Après ${m.days_before} jours sans connexion`, incident: 'Pendant un incident technique' }[m.mode] || '';
  if (m.mode === 'recurring' && n === 1 && ['day', 'week'].includes(r.unit || 'day') && r.days && r.days.length && r.days.length < 5 && r.days.join() !== '6,7') t = 'Chaque ' + r.days.map((d) => J[d]).join(', ').replace(/, ([^,]*)$/, ' et $1'); else if (r.days && r.days.length && r.days.length < 7) t += r.days.join() === '1,2,3,4,5' ? ', en semaine' : r.days.join() === '6,7' ? ', le week-end' : r.days.length > 4 ? ', sauf le ' + [1, 2, 3, 4, 5, 6, 7].filter((d) => !r.days.includes(d)).map((d) => J[d]).join(' et le ') : ', ' + r.days.map((d) => J[d]).join(', '); if (r.from && r.to && r.from !== r.to) t += `, de ${r.from} à ${r.to}`; return t;
}
const TZ = { 'Africa/Dakar': 'Dakar (GMT)', 'Africa/Abidjan': 'Abidjan (GMT)', 'Africa/Casablanca': 'Casablanca', 'Africa/Douala': 'Douala, Libreville', 'Europe/Paris': 'Paris, Bruxelles', 'America/Montreal': 'Montréal', 'America/New_York': 'New York' };
/* Rappels : prochaine date exacte après un instant donné. L'heure locale reste la même toute l'année ; un rappel du 31 tombe le dernier jour des mois plus courts. */
function suivant(r, startIso, apres) {
  const start = Date.parse(startIso); if (isNaN(start)) return null; const n = Math.max(1, Number((r || {}).n) || 1), tz = tzOf(r), hors = r && r.unit === 'week' && (r.days || []).length && !r.days.includes(local(start, tz).dow);   // premier jour choisi hors des jours d'envoi : on attend le suivant
  if (start > apres && !hors) return new Date(start).toISOString(); if (!r || !r.unit) return null;
  if (r.unit === 'hour') return new Date(start + (Math.floor((apres - start) / (n * 3600000)) + 1) * n * 3600000).toISOString();
  const a = local(start, tz), h = versLocal(startIso, tz).slice(11, 16), D0 = Date.parse(a.date), pas = r.unit === 'year' ? 12 * n : n, m0 = Number(a.date.slice(0, 4)) * 12 + Number(a.date.slice(5, 7)) - 1, j0 = Number(a.date.slice(8)), jours = (r.days || []).length ? r.days : [a.dow];
  if (['month', 'year'].includes(r.unit)) { const b = local(apres, tz).date, m1 = Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - 1; for (let k = Math.max(0, Math.floor((m1 - m0) / pas)); k < 1200; k++) { const m = m0 + k * pas, y = Math.floor(m / 12), mo = m % 12, der = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), t = versUTC(`${y}-${String(mo + 1).padStart(2, '0')}-${String(Math.min(j0, der)).padStart(2, '0')}T${h}`, tz); if (Date.parse(t) > apres) return t; } return null; }
  for (let d = Math.max(0, Math.round((Date.parse(local(apres, tz).date) - D0) / DAY)), fin = d + n * 7 + 8; d <= fin + n; d++) { const date = new Date(D0 + d * DAY).toISOString().slice(0, 10), dow = ((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1; if (r.unit === 'week' ? Math.floor((d + a.dow - 1) / 7) % n || !jours.includes(dow) : d % n) continue; const t = versUTC(date + 'T' + h, tz); if (Date.parse(t) > apres && Date.parse(t) >= start) return t; }
  return null;
}
module.exports = { suivant, local, versUTC, versLocal, ouvert, periode, prochains, dire, TZ, J, mins };
