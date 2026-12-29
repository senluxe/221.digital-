'use strict';
/* 221 DIGITAL — serveur du Centre d'administration, de l'espace boutique et du module 221.js.
   Tous les droits sont vérifiés ici. Aucune clé ni empreinte de code n'est renvoyée au navigateur. */
const crypto = require('crypto');
const D = require('../lib/centre/db'), A = require('../lib/centre/auth'), H = require('../lib/centre/health'), M = require('../lib/centre/messages');
const { fail } = D;
const now = () => new Date().toISOString(), today = () => now().slice(0, 10);
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const id = (v) => { if (!UUID.test(String(v || ''))) throw fail(400, 'Référence invalide.'); return String(v); };
const str = (v, max, name, min = 0) => { const s = String(v == null ? '' : v).trim(); if (s.length < min) throw fail(400, `${name} : champ obligatoire.`); if (s.length > max) throw fail(400, `${name} : ${max} caractères maximum.`); return s; };
const pick = (v, list, name) => { if (!list.includes(v)) throw fail(400, `${name} : valeur inconnue.`); return v; };
const int = (v, a, b, name) => { const n = Number(v); if (!Number.isInteger(n) || n < a || n > b) throw fail(400, `${name} : nombre entre ${a} et ${b}.`); return n; };
const date = (v, name, req) => { if (!v) { if (req) throw fail(400, `${name} : date obligatoire.`); return null; } if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw fail(400, `${name} : date invalide.`); return v; };
const url = (v, name) => { const s = str(v, 400, name); if (!s) return ''; let u; try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch (e) { throw fail(400, `${name} : adresse invalide.`); } if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username) throw fail(400, `${name} : une adresse https est attendue.`); return u.href; };
const slugify = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const DEFAULTS = { general: { platform_name: '221 Digital', support_email: '', support_phone: '' }, maintenance: { client_closed: false, message: '' }, notifications: { due: true, due_days: 7, late: true, incidents: true, signups: true }, tasks: { health_minutes: 60 }, sessions: { client_days: 30 }, domains: { alert_ssl_days: 14 } };
async function settings() { const rows = await D.q('cc_settings', 'select=key,value'); const s = JSON.parse(JSON.stringify(DEFAULTS)); for (const r of rows) if (s[r.key]) Object.assign(s[r.key], r.value); return s; }
const shopById = async (v) => { const s = await D.one('cc_shops', { id: id(v) }); if (!s) throw fail(404, 'Boutique introuvable.'); return s; };

/* ---------- tâches de fond : alertes d'échéance, sans doublon ---------- */
async function tick() {
  const [s, shops] = await Promise.all([settings(), D.q('cc_shops', 'status=eq.active&select=id,name,next_due,days_left,sub_status,price_xof,health')]); const out = [];
  for (const p of shops) {
    if (s.notifications.late && p.sub_status === 'retard') out.push({ kind: 'payment', severity: 'critical', title: `Paiement en retard : ${p.name}`, body: `Échéance du ${p.next_due}`, project_id: p.id, dedupe: `late:${p.id}:${p.next_due}` });
    else if (s.notifications.due && p.price_xof > 0 && p.days_left != null && p.days_left >= 0 && p.days_left <= s.notifications.due_days) out.push({ kind: 'payment', severity: 'warning', title: `Échéance proche : ${p.name}`, body: `À régler le ${p.next_due}`, project_id: p.id, dedupe: `due:${p.id}:${p.next_due}` });
    const ssl = ((p.health || {}).domain || {}).data; if (ssl && ssl.ssl_days != null && ssl.ssl_days <= s.domains.alert_ssl_days) out.push({ kind: 'domain', severity: 'warning', title: `Certificat SSL à surveiller : ${p.name}`, body: `Expire dans ${ssl.ssl_days} jours`, project_id: p.id, dedupe: `ssl:${p.id}:${ssl.ssl_until}` });
  }
  if (out.length) await D.ins('cc_notifications', out, 'dedupe');
  return out.length;
}
/* ---------- gestionnaire 221 Digital existant : lecture seule de ses vraies données ---------- */
async function legacy() {
  const { getJSON } = require('../lib/store');
  const [hits, ses, lg] = await Promise.all(['stats/hits.json', 'auth/sessions.json', 'auth/log.json'].map((p) => getJSON(p).catch(() => null)));
  if (!hits && !ses && !lg) return { available: false };
  const t = Date.now(), s = Object.values((ses && ses.data.sessions) || {}).filter((x) => x.exp > t);
  return { available: true, days: (hits && hits.data.days) || {}, sessions: s.map((x) => ({ created: x.created, last: x.last, exp: x.exp, ua: x.ua, role: x.role })), events: ((lg && lg.data.events) || []).slice(0, 30).map((x) => ({ t: x.t, ok: x.ok, ua: x.ua, note: x.note })) };
}

/* ================= ADMINISTRATION ================= */
const SHOP_LIST = 'select=id,slug,name,owner_name,email,phone,username,has_code,access_status,site_url,manager_url,status,plan,price_xof,period,start_date,next_due,days_left,created_on,created_at,sub_status,last_paid,paid_total,paid_count,late_amount,online,last_login,last_seen,health,secrets,widget_seen,github_owner,github_repo,db_kind,vercel_project&order=created_at.desc&limit=1000';
const admin = {
  'GET boot': async () => { const [shops, st, plans, dash] = await Promise.all([D.q('cc_shops', SHOP_LIST), settings(), D.q('plans', 'select=id,name,price_month_xof,price_year_xof&active=is.true&order=sort').catch(() => []), D.rpc('cc_dashboard')]); return { shops, settings: st, plans, dash, production: process.env.VERCEL_ENV === 'production' }; },
  'GET dashboard': async () => { await tick().catch((e) => D.ins('cc_errors', { source: 'tâches', message: String(e.message).slice(0, 300) })); const [dash, lg, st] = await Promise.all([D.rpc('cc_dashboard'), legacy().catch(() => ({ available: false })), D.rpc('cc_stats', { p_from: new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10), p_to: today(), p_grain: 'day', p_project: null })]); return { dash, legacy: lg, week: st }; },
  'GET stats': async (c) => { const p = c.query; return D.rpc('cc_stats', { p_from: date(p.get('from'), 'Début', 1), p_to: date(p.get('to'), 'Fin', 1), p_grain: pick(p.get('grain'), ['day', 'week', 'month', 'year'], 'Pas'), p_project: p.get('project') ? id(p.get('project')) : null }); },
  'GET activity': async (c) => { const w = c.query.get('project') ? '&project_id=eq.' + id(c.query.get('project')) : ''; const [sessions, logins] = await Promise.all([D.q('cc_client_sessions', 'select=id,project_id,source,ip,ua,created_at,last_seen,last_page,expires_at,ended_at,revoked_at,parent&order=last_seen.desc&limit=150' + w), D.q('cc_logins', 'scope=eq.client&order=created_at.desc&limit=150' + w)]); return { sessions, logins }; },

  'GET shop': async (c) => {
    const s = await shopById(c.query.get('id')), w = 'project_id=eq.' + s.id;
    const [payments, sessions, logins, checks, incidents, files, comments, messages, deliveries, requests, notes, audit] = await Promise.all([
      D.q('cc_payments', w + '&order=paid_on.desc,created_at.desc&limit=200'), D.q('cc_client_sessions', w + '&parent=is.null&select=id,source,ip,ua,created_at,last_seen,ended_at,revoked_at,expires_at&order=created_at.desc&limit=30'), D.q('cc_logins', w + '&order=created_at.desc&limit=40'),
      D.q('cc_checks', w + '&order=created_at.desc&limit=60'), D.q('cc_incidents', w + '&order=opened_at.desc&limit=50'), D.q('cc_files', w + '&ready=is.true&order=created_at.desc'), D.q('cc_comments', w + '&order=created_at.desc&limit=100'),
      D.q('cc_messages', `or=(project_id.eq.${s.id},project_id.is.null)&deleted_at=is.null&order=created_at.desc&limit=50`), D.q('cc_deliveries', w + '&order=created_at.desc&limit=100'), D.q('cc_requests', w + '&order=created_at.desc&limit=50'), D.q('cc_notes', w + '&deleted_at=is.null&order=pinned.desc,updated_at.desc'), D.q('cc_audit', w + '&order=created_at.desc&limit=60')]);
    return { shop: s, payments, sessions, logins, checks, incidents, files, comments, messages, deliveries, requests, notes, audit };
  },
  'POST shop/save': async (c) => {
    const b = c.body, cur = b.id ? await shopById(b.id) : null; const has = (k) => b[k] !== undefined; const p = {};
    if (!cur || has('name')) p.name = str(b.name, 120, 'Nom de la boutique', 2);
    for (const [k, l, m] of [['owner_name', 'Propriétaire', 120], ['phone', 'Téléphone', 40], ['plan', 'Formule', 80], ['github_owner', 'Propriétaire du dépôt', 100], ['github_repo', 'Dépôt', 100], ['db_public_key', 'Clé publique', 2000], ['vercel_project', 'Projet Vercel', 120], ['vercel_team', 'Équipe Vercel', 120], ['notes', 'Notes', 8000]]) if (has(k)) p[k] = str(b[k], m, l);
    if (has('github_repo') && /github\.com/i.test(p.github_repo)) { const m = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(p.github_repo); if (!m) throw fail(400, 'Dépôt GitHub : adresse invalide.'); p.github_owner = m[1]; p.github_repo = m[2]; }
    for (const k of ['github_owner', 'github_repo']) if (p[k] && !/^[\w.-]+$/.test(p[k])) throw fail(400, 'Dépôt GitHub : caractères invalides.');
    if (p.db_public_key && /^sb_secret_/.test(p.db_public_key)) throw fail(400, 'C’est une clé secrète : placez-la dans « Clé serveur », pas dans « Clé publique ».');
    if (p.db_public_key && p.db_public_key.split('.').length === 3) { try { if (JSON.parse(Buffer.from(p.db_public_key.split('.')[1], 'base64url')).role === 'service_role') throw fail(400, 'C’est une clé serveur (service_role) : placez-la dans « Clé serveur ».'); } catch (e) { if (e.pub) throw e; } }
    if (has('email')) { p.email = str(b.email, 200, 'E-mail').toLowerCase(); if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw fail(400, 'E-mail invalide.'); }
    for (const [k, l] of [['site_url', 'Adresse du site'], ['manager_url', 'Adresse du gestionnaire'], ['db_url', 'URL de la base'], ['vercel_url', 'URL Vercel']]) if (has(k)) p[k] = url(b[k], l);
    if (has('db_kind')) p.db_kind = pick(b.db_kind, ['none', 'supabase', 'neon'], 'Base');
    if (has('period')) p.period = pick(b.period, ['free', 'month', 'quarter', 'semester', 'year'], 'Périodicité');
    if (has('price_xof')) p.price_xof = int(b.price_xof || 0, 0, 100000000, 'Prix');
    for (const [k, l] of [['start_date', 'Date de début'], ['next_due', 'Prochain paiement']]) if (has(k)) p[k] = date(b[k], l);
    if (b.created_on) p.created_on = date(b.created_on, 'Date de création');
    if (has('username') || !cur) { p.username = String(b.username || '').trim().toLowerCase() || slugify(p.name); if (!/^[a-z0-9._-]{2,60}$/.test(p.username)) throw fail(400, 'Nom d’utilisateur : lettres, chiffres, point, tiret (2 à 60).'); }
    if (p.name && (!cur || p.name !== cur.name)) { const base = slugify(p.name); if (base.length < 2) throw fail(400, 'Nom de la boutique : lettres ou chiffres attendus.'); let s = base, n = 2; for (;;) { const x = await D.one('cc_projects', { slug: s }, 'select=id'); if (!x || (cur && x.id === cur.id)) break; s = base.slice(0, 55) + '-' + n++; } p.slug = s; }
    let code; if (!cur) { code = String(b.code || '').trim(); if (code) { const w = A.weak(code, 8); if (w) throw fail(400, w); } else code = A.genCode(); p.access_hash = A.hashCode(code); p.access_set_at = now(); }
    p.updated_at = now();
    const [row] = cur ? await D.upd('cc_projects', { id: cur.id }, p) : await D.ins('cc_projects', p);
    const secrets = b.secrets || {}; for (const k of ['github', 'database', 'vercel']) if (secrets[k]) await setSecret(row.id, k, secrets[k]);
    const changed = cur ? Object.keys(p).filter((k) => k !== 'updated_at' && String(cur[k] ?? '') !== String(p[k] ?? '')) : [];
    await c.audit(cur ? 'boutique.modifiee' : 'boutique.creee', row, cur ? { champs: changed, avant: Object.fromEntries(changed.filter((k) => ['price_xof', 'plan', 'next_due', 'period', 'status'].includes(k)).map((k) => [k, cur[k]])) } : {});
    if (!cur) { const s = await settings(); if (s.notifications.signups) await D.ins('cc_notifications', { kind: 'signup', severity: 'success', title: `Nouvelle boutique : ${row.name}`, project_id: row.id }); }
    return { shop: await shopById(row.id), code };
  },
  'POST shop/status': async (c) => {
    const s = await shopById(c.body.id), st = pick(c.body.status, ['active', 'suspended', 'closed', 'archived'], 'Statut'), reason = str(c.body.reason, 400, 'Motif'); if (st === 'closed' || st === 'archived') A.fresh(c.session);
    await D.upd('cc_projects', { id: s.id }, { status: st, status_reason: reason, closed_at: ['closed', 'archived'].includes(st) ? s.closed_at || now() : null, updated_at: now() });
    if (st !== 'active') await D.upd('cc_client_sessions', `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() });
    await c.audit('boutique.' + { active: 'reactivee', suspended: 'suspendue', closed: 'cloturee', archived: 'archivee' }[st], s, { motif: reason, avant: s.status }); return { shop: await shopById(s.id) };
  },
  'POST shop/code': async (c) => { A.fresh(c.session); const s = await shopById(c.body.id); let code = String(c.body.code || '').trim(); if (code) { const w = A.weak(code, 8); if (w) throw fail(400, w); } else code = A.genCode(); await D.upd('cc_projects', { id: s.id }, { access_hash: A.hashCode(code), access_set_at: now(), updated_at: now() }); await D.upd('cc_client_sessions', `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() }); await c.audit('acces.code_reinitialise', s); return { code }; },
  'POST shop/access': async (c) => { const s = await shopById(c.body.id), st = pick(c.body.status, ['active', 'blocked'], 'Accès'); await D.upd('cc_projects', { id: s.id }, { access_status: st, updated_at: now() }); if (st === 'blocked') await D.upd('cc_client_sessions', `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() }); await c.audit(st === 'blocked' ? 'acces.bloque' : 'acces.reactive', s); return { shop: await shopById(s.id) }; },
  'POST shop/secret': async (c) => { A.fresh(c.session); const s = await shopById(c.body.id), k = pick(c.body.kind, ['github', 'database', 'vercel'], 'Clé'); if (c.body.remove) await D.del('cc_secrets', { project_id: s.id, kind: k }); else await setSecret(s.id, k, c.body.value); await c.audit(c.body.remove ? 'connexion.cle_retiree' : 'connexion.cle_enregistree', s, { type: k }); return { shop: await shopById(s.id) }; },
  'POST shop/settings': async (c) => { const s = await shopById(c.body.id); const list = [].concat(c.body.origins || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 10).map((o) => new URL(url(o, 'Origine autorisée')).origin); const st = { ...s.settings, origins: list, redirect: pick(c.body.redirect || 'auto', ['auto', 'espace', 'direct'], 'Redirection') }; await D.upd('cc_projects', { id: s.id }, { settings: st, updated_at: now() }); await c.audit('boutique.configuration', s, { origines: list, redirection: st.redirect }); return { shop: await shopById(s.id) }; },

  'GET payments': async (c) => { const p = c.query; let w = 'order=paid_on.desc,created_at.desc&limit=1000'; if (p.get('from')) w += '&paid_on=gte.' + date(p.get('from'), 'Début'); if (p.get('to')) w += '&paid_on=lte.' + date(p.get('to'), 'Fin'); if (p.get('project')) w += '&project_id=eq.' + id(p.get('project')); return { payments: await D.q('cc_payments', w) }; },
  'POST pay': async (c) => { const b = c.body, s = await shopById(b.id); if (['closed', 'archived'].includes(s.status)) throw fail(400, 'Cette boutique est clôturée.'); const on = date(b.paid_on, 'Date', 1); if (on > today()) throw fail(400, 'La date du paiement ne peut pas être dans le futur.');
    const r = await D.rpc('cc_pay', { p_project: s.id, p_amount: int(b.amount, 1, 100000000, 'Montant'), p_on: on, p_method: str(b.method, 60, 'Moyen'), p_ref: str(b.reference, 120, 'Référence'), p_note: str(b.note, 500, 'Note'), p_periods: int(b.periods ?? 1, 0, 24, 'Périodes'), p_idem: str(b.idem, 60, 'Clé', 8) });
    await c.audit('paiement.enregistre', s, { montant: r.amount_xof, echeance: r.new_due }); return { payment: r, shop: await shopById(s.id) }; },
  'POST pay/cancel': async (c) => { A.fresh(c.session); const r = await D.rpc('cc_pay_cancel', { p_id: id(c.body.id), p_reason: str(c.body.reason, 300, 'Motif', 3) }); const s = await shopById(r.project_id); await c.audit('paiement.annule', s, { montant: r.amount, motif: c.body.reason, echeance_retablie: r.due_restored }); return { shop: s, due_restored: r.due_restored }; },

  'GET messages': async () => { const [messages, deliveries] = await Promise.all([D.q('cc_messages', 'deleted_at=is.null&order=created_at.desc&limit=300'), D.q('cc_deliveries', 'order=created_at.desc&limit=1000')]); return { messages, deliveries }; },
  'POST message/save': async (c) => {
    const b = c.body, cur = b.id ? await D.one('cc_messages', { id: id(b.id) }) : null; if (b.id && !cur) throw fail(404, 'Message introuvable.');
    const shop = b.project_id ? await shopById(b.project_id) : null; const mode = pick(b.mode, ['now', 'scheduled', 'daily', 'every_10_days', 'each_login', 'on_signup', 'before_due', 'overdue'], 'Fréquence');
    const dt = (v, n) => { if (!v) return null; const t = new Date(v); if (isNaN(t)) throw fail(400, n + ' : date invalide.'); return t.toISOString(); };
    const start = mode === 'now' ? (cur ? cur.start_at : now()) : dt(b.start_at, 'Début') || (cur ? cur.start_at : now()); if (mode === 'scheduled' && !b.start_at) throw fail(400, 'Choisissez la date d’envoi.'); if (mode === 'on_signup' && shop) throw fail(400, 'Le message d’inscription s’adresse aux nouvelles boutiques : choisissez « Toutes les boutiques ».');
    const end = dt(b.end_at, 'Fin'); if (end && end <= start) throw fail(400, 'La fin doit être après le début.');
    const row = { project_id: shop ? shop.id : null, title: str(b.title, 160, 'Titre', 1), body: str(b.body, 4000, 'Message', 1), kind: pick(b.kind, ['info', 'payment', 'alert', 'maintenance', 'news'], 'Type'), mode, start_at: start, end_at: end, days_before: int(b.days_before || 7, 1, 60, 'Jours avant échéance'), stop_when_paid: !!b.stop_when_paid, updated_at: now() };
    let m; if (cur) [m] = await D.upd('cc_messages', { id: cur.id }, row); else { const idem = str(b.idem, 60, 'Clé', 8); [m] = await D.ins('cc_messages', { ...row, idem }, 'idem'); if (!m) return { message: await D.one('cc_messages', { idem }), duplicate: true }; }
    if (!cur && mode === 'now') { const targets = shop ? [shop] : await D.q('cc_shops', 'status=eq.active&select=id'); if (targets.length) await D.ins('cc_deliveries', targets.map((t) => ({ message_id: m.id, project_id: t.id, occurrence: 'unique' })), 'message_id,project_id,occurrence'); }
    await c.audit(cur ? 'message.modifie' : 'message.cree', shop, { titre: row.title, frequence: mode }); return { message: m };
  },
  'POST message/state': async (c) => { const m = await D.one('cc_messages', { id: id(c.body.id) }); if (!m) throw fail(404, 'Message introuvable.'); const del = !!c.body.remove; await D.upd('cc_messages', { id: m.id }, del ? { deleted_at: now(), active: false } : { active: !!c.body.active, updated_at: now() }); await c.audit(del ? 'message.supprime' : c.body.active ? 'message.relance' : 'message.arrete', null, { titre: m.title }); return {}; },

  'GET notes': async () => ({ notes: await D.q('cc_notes', 'deleted_at=is.null&order=pinned.desc,updated_at.desc&limit=1000') }),
  'POST note/save': async (c) => { const b = c.body; const r = { project_id: b.project_id ? (await shopById(b.project_id)).id : null, title: str(b.title, 200, 'Titre'), body: str(b.body, 20000, 'Note'), category: str(b.category, 60, 'Catégorie') || 'Général', priority: pick(b.priority || 'normal', ['low', 'normal', 'high'], 'Priorité'), note_date: date(b.note_date, 'Date') || today(), pinned: !!b.pinned, updated_at: now() }; const [n] = b.id ? await D.upd('cc_notes', { id: id(b.id) }, r) : await D.ins('cc_notes', r); if (!n) throw fail(404, 'Note introuvable.'); return { note: n }; },
  'POST note/delete': async (c) => { await D.upd('cc_notes', { id: id(c.body.id) }, { deleted_at: c.body.restore ? null : now() }); return {}; },

  'POST health/run': async (c) => { const list = c.body.id ? [await shopById(c.body.id)] : await D.q('cc_shops', 'status=in.(active,suspended)&limit=200'); const out = []; for (let i = 0; i < list.length; i += 6) out.push(...await Promise.all(list.slice(i, i + 6).map(async (s) => ({ id: s.id, checks: await H.checkShop(s) })))); if (c.body.id) await c.audit('sante.controle', list[0]); return { results: out }; },
  'GET incidents': async () => ({ incidents: await D.q('cc_incidents', 'order=opened_at.desc&limit=200') }),

  'GET files': async () => ({ files: await D.q('cc_files', 'ready=is.true&order=created_at.desc&limit=500') }),
  'POST file/sign': async (c) => { const b = c.body, s = b.project_id ? await shopById(b.project_id) : null; const mime = pick(b.mime, ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], 'Type de fichier'); const size = int(b.size, 1, 10485760, 'Taille du fichier'); const name = str(b.name, 160, 'Nom', 1).replace(/[\\/\0-\x1f"<>]/g, '_'); const path = (s ? s.id : 'general') + '/' + crypto.randomUUID(); const up = await D.signUpload(path); const [f] = await D.ins('cc_files', { project_id: s ? s.id : null, name, mime, size, path, caption: str(b.caption, 300, 'Légende') }); return { file: f, upload: up }; },
  'POST file/done': async (c) => { const f = await D.one('cc_files', { id: id(c.body.id) }); if (!f) throw fail(404, 'Fichier introuvable.'); await D.objectInfo(f.path); await D.upd('cc_files', { id: f.id }, { ready: true }); await c.audit('document.ajoute', f.project_id ? await shopById(f.project_id) : null, { nom: f.name }); return {}; },
  'GET file/url': async (c) => { const f = await D.one('cc_files', { id: id(c.query.get('id')) }); if (!f) throw fail(404, 'Fichier introuvable.'); return { url: await D.signRead(f.path, f.mime.startsWith('image/') ? '' : f.name) }; },
  'POST file/delete': async (c) => { A.fresh(c.session); const f = await D.one('cc_files', { id: id(c.body.id) }); if (!f) throw fail(404, 'Fichier introuvable.'); await D.removeFile(f.path); await D.del('cc_files', { id: f.id }); await c.audit('document.supprime', null, { nom: f.name }); return {}; },
  'POST comment': async (c) => { if (c.body.remove) { await D.del('cc_comments', { id: id(c.body.remove) }); return {}; } const s = await shopById(c.body.id); const [r] = await D.ins('cc_comments', { project_id: s.id, body: str(c.body.body, 4000, 'Commentaire', 1) }); return { comment: r }; },

  'GET requests': async () => ({ requests: await D.q('cc_requests', 'order=created_at.desc&limit=500') }),
  'POST request/save': async (c) => { const r = await D.one('cc_requests', { id: id(c.body.id) }); if (!r) throw fail(404, 'Demande introuvable.'); const reply = str(c.body.reply, 4000, 'Réponse'); await D.upd('cc_requests', { id: r.id }, { status: pick(c.body.status, ['new', 'progress', 'done'], 'Statut'), reply, replied_at: reply && reply !== r.reply ? now() : r.replied_at, updated_at: now() }); await c.audit('demande.traitee', await shopById(r.project_id), { objet: r.subject, statut: c.body.status }); return {}; },
  'GET notifications': async () => ({ notifications: await D.q('cc_notifications', 'order=created_at.desc&limit=200') }),
  'POST notifications/read': async (c) => { await D.upd('cc_notifications', c.body.id ? { id: id(c.body.id) } : 'read_at=is.null', { read_at: now() }); return {}; },
  'GET audit': async () => { const [audit, errors] = await Promise.all([D.q('cc_audit', 'order=created_at.desc&limit=500'), D.q('cc_errors', 'order=created_at.desc&limit=100')]); return { audit, errors }; },
  'POST settings': async (c) => { A.fresh(c.session); const k = pick(c.body.key, Object.keys(DEFAULTS), 'Rubrique'), v = {}; for (const [f, d] of Object.entries(DEFAULTS[k])) { const x = (c.body.value || {})[f]; v[f] = typeof d === 'boolean' ? !!x : typeof d === 'number' ? int(x, 1, 1440, f) : str(x, 1000, f); } await D.up('cc_settings', { key: k, value: v, updated_at: now() }, 'key'); await c.audit('parametres.modifies', null, { rubrique: k }); return { settings: await settings() }; },
  'GET system': async (c) => { const t = Date.now(); await D.q('cc_settings', 'limit=1&select=key'); return { env: process.env.VERCEL_ENV || 'local', region: process.env.VERCEL_REGION || '', commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7), branch: process.env.VERCEL_GIT_COMMIT_REF || '', db_ms: Date.now() - t, cron: !!D.env('CRON_SECRET'), host: c.req.headers.host }; },
  'GET manager221': async () => ({ legacy: await legacy().catch(() => ({ available: false })) }),

  'GET security': async (c) => { const [sessions, logins, client, a] = await Promise.all([D.q('cc_admin_sessions', 'select=id,ip,ua,created_at,last_seen,expires_at,revoked_at&order=last_seen.desc&limit=30'), D.q('cc_logins', 'order=created_at.desc&limit=300'), D.q('cc_client_sessions', `parent=is.null&revoked_at=is.null&ended_at=is.null&expires_at=gt.${now()}&select=id,project_id,ip,ua,created_at,last_seen&order=last_seen.desc&limit=200`), A.admin()]); return { sessions, current: c.session.id, logins, client, me: { identifier: a.identifier, totp: a.totp_enabled, hours: a.session_hours, recovery: a.recovery.length, updated_at: a.updated_at } }; },
  'POST session/revoke': async (c) => { const t = pick(c.body.scope, ['admin', 'client'], 'Type'); if (c.body.others) await D.upd('cc_admin_sessions', `id=neq.${c.session.id}&revoked_at=is.null`, { revoked_at: now() }); else { const [r] = await D.upd(t === 'admin' ? 'cc_admin_sessions' : 'cc_client_sessions', { id: id(c.body.id) }, { revoked_at: now() }); if (t === 'client') await D.upd('cc_client_sessions', { parent: r.id }, { revoked_at: now() }); } await c.audit('session.revoquee', null, { type: t }); return {}; },
  'POST me/code': async (c) => { const a = await A.admin(); await A.guard('admin', a.identifier, c.req); if (!A.verifyCode(c.body.old || '', a.code_hash)) { await A.log('admin', c.req, false, a.identifier, null, 'changement de code'); throw fail(401, 'Code actuel incorrect.'); } const w = A.weak(c.body.code, 12); if (w) throw fail(400, w); if (c.body.code === c.body.old) throw fail(400, 'Choisissez un code différent.'); await D.upd('cc_admins', { id: a.id }, { code_hash: A.hashCode(c.body.code), updated_at: now() }); await D.upd('cc_admin_sessions', `id=neq.${c.session.id}&revoked_at=is.null`, { revoked_at: now() }); await c.audit('admin.code_modifie'); return {}; },
  'POST me/profile': async (c) => { A.fresh(c.session); const a = await A.admin(); const i = str(c.body.identifier, 40, 'Identifiant', 3).toLowerCase(); if (!/^[a-z0-9._-]{3,40}$/.test(i)) throw fail(400, 'Identifiant : lettres, chiffres, point ou tiret.'); await D.upd('cc_admins', { id: a.id }, { identifier: i, session_hours: int(c.body.hours, 1, 72, 'Durée de session'), updated_at: now() }); await c.audit('admin.profil_modifie'); return {}; },
  'POST me/totp/start': async (c) => { A.fresh(c.session); const a = await A.admin(); if (a.totp_enabled) throw fail(400, 'Déjà activée.'); const s = A.newTotp(); const v = await D.rpc('cc_vault_put', { p_old: a.totp_vault, p_name: 'cc:totp', p_value: s }); await D.upd('cc_admins', { id: a.id }, { totp_vault: v }); return { secret: s, uri: A.totpUri(s, a.identifier) }; },
  'POST me/totp/confirm': async (c) => { A.fresh(c.session); const a = await A.admin(); if (a.totp_enabled || !a.totp_vault) throw fail(400, 'Recommencez l’activation.'); if (!A.totpOk(await D.rpc('cc_vault_get', { p_id: a.totp_vault }), c.body.code)) throw fail(400, 'Code incorrect : vérifiez l’heure de votre téléphone.'); const codes = Array.from({ length: 8 }, () => A.genCode(2)); await D.upd('cc_admins', { id: a.id }, { totp_enabled: true, recovery: codes.map(A.sha), updated_at: now() }); await c.audit('admin.2fa_activee'); return { recovery: codes }; },
  'POST me/totp/disable': async (c) => { const a = await A.admin(); await A.guard('admin', a.identifier, c.req); if (!A.verifyCode(c.body.code || '', a.code_hash)) { await A.log('admin', c.req, false, a.identifier, null, 'désactivation 2FA'); throw fail(401, 'Code incorrect.'); } await A.checkSecond(a, c.body.otp); if (a.totp_vault) await D.rpc('cc_vault_del', { p_id: a.totp_vault }); await D.upd('cc_admins', { id: a.id }, { totp_enabled: false, totp_vault: null, recovery: [], updated_at: now() }); await c.audit('admin.2fa_desactivee'); return {}; },
};
async function setSecret(pid, kind, value) { const v = str(value, 4000, 'Clé', 8); if (/\s/.test(v)) throw fail(400, 'La clé ne doit pas contenir d’espace.'); if (kind === 'database' && /^postgres/.test(v)) { let h = ''; try { h = new URL(v).hostname; } catch (e) { throw fail(400, 'Chaîne de connexion invalide.'); } if (!/\.neon\.tech$/.test(h)) throw fail(400, 'Seules les chaînes de connexion Neon sont acceptées.'); } await D.rpc('cc_secret_set', { p_project: pid, p_kind: kind, p_value: v, p_hint: /^postgres/.test(v) ? '' : v.slice(-4) }); }

/* ================= BOUTIQUES (clients) ================= */
async function clientLogin(req, ref, code, byKey) {
  const raw = String(ref || '').trim().slice(0, 120), norm = byKey ? raw : slugify(raw), ident = norm || '?';
  await A.guard('client', ident, req);
  const st = await settings(); let p = null;
  if (byKey) p = await D.one('cc_projects', { public_key: norm });
  else if (norm) p = await D.one('cc_projects', { slug: norm }) || (/^[a-z0-9._-]{2,60}$/.test(raw.toLowerCase()) ? await D.one('cc_projects', { username: raw.toLowerCase() }) : null);
  if (!A.verifyCode(String(code || '').trim(), (p && p.access_hash) || A.DUMMY) || !p || !p.access_hash) { await A.log('client', req, false, ident, p && p.id, 'code'); throw fail(401, 'Nom de boutique ou code incorrect.', 'bad'); }
  if (st.maintenance.client_closed) throw fail(503, st.maintenance.message || 'Accès momentanément fermé pour maintenance.', 'maintenance');
  if (p.access_status !== 'active' || p.status !== 'active') { await A.log('client', req, false, ident, p.id, 'accès fermé'); throw fail(403, 'Cet accès est suspendu. Contactez 221 Digital.', 'closed'); }
  await A.log('client', req, true, ident, p.id, 'connexion'); return { p, days: st.sessions.client_days };
}
async function openShop(req, p, days, source, parent) { const t = A.token(); const [s] = await D.ins('cc_client_sessions', { project_id: p.id, token_hash: A.sha(t), source, ip: A.ipOf(req), ua: A.uaOf(req), parent: parent || null, expires_at: new Date(Date.now() + days * 86400000).toISOString() }); return { t, s }; }
async function shopSession(tok, pid) {
  if (!tok || String(tok).length !== 43) throw fail(401, 'Session expirée.', 'auth');
  const s = await D.one('cc_client_sessions', { token_hash: A.sha(tok) }); if (!s || s.revoked_at || s.ended_at || new Date(s.expires_at) <= new Date() || (pid && s.project_id !== pid)) throw fail(401, 'Session expirée.', 'auth');
  const p = await D.one('cc_shops', { id: s.project_id }); if (!p || p.status !== 'active' || p.access_status !== 'active') throw fail(403, 'Accès suspendu.', 'closed'); return { s, p };
}
const pub = (p) => ({ name: p.name, plan: p.plan, price_xof: p.price_xof, period: p.period, next_due: p.next_due, days_left: p.days_left, sub_status: p.sub_status, site_url: p.site_url, has_manager: !!p.manager_url });
const originsOf = (p) => [p.site_url, p.manager_url, ...((p.settings || {}).origins || [])].filter(Boolean).map((u) => { try { return new URL(u).origin; } catch (e) { return ''; } });
const beat = (s, page) => D.upd('cc_client_sessions', { id: s.id }, { last_seen: now(), last_page: String(page || '').slice(0, 200) });
const root = (s) => s.parent || s.id;
async function newRequest(p, b) { const n = await D.q('cc_requests', `project_id=eq.${p.id}&created_at=gte.${new Date(Date.now() - 3600000).toISOString()}&select=id`); if (n.length >= 5) throw fail(429, 'Vous avez déjà envoyé plusieurs demandes. Réessayez plus tard.'); const [r] = await D.ins('cc_requests', { project_id: p.id, subject: str(b.subject, 160, 'Objet', 1), body: str(b.body, 4000, 'Message', 1) }); await D.ins('cc_notifications', { kind: 'request', severity: 'info', title: `Demande de ${p.name}`, body: r.subject, project_id: p.id }); return {}; }
async function handoff(req, s, p) { const t = A.token(); await openHand(req, s, p, t); const u = new URL(p.manager_url); u.hash = 'acces221=' + t; return u.href; }
const openHand = (req, s, p, t) => D.ins('cc_client_sessions', { project_id: p.id, parent: root(s), token_hash: A.sha(A.token()), handoff_hash: A.sha(t), handoff_exp: new Date(Date.now() + 90000).toISOString(), source: 'gestionnaire', ip: A.ipOf(req), ua: A.uaOf(req), expires_at: s.expires_at });
const client = {
  'POST login': async (c) => {
    const { p, days } = await clientLogin(c.req, c.body.shop, c.body.code); const { t, s } = await openShop(c.req, p, days, 'espace'); A.setCookie(c.res, A.C_SHOP, t, days * 86400, 'Lax');
    const shop = await D.one('cc_shops', { id: p.id }), msgs = await M.sync(shop, s.id), mode = (p.settings || {}).redirect || 'auto', live = p.widget_seen && Date.now() - new Date(p.widget_seen) < 30 * 86400000;
    const direct = p.manager_url && (mode === 'direct' || (mode === 'auto' && (live || !msgs.length)));   // sans module installé, les messages sont montrés d'abord dans l'espace
    return { shop: p.name, next: direct ? await handoff(c.req, s, p) : null };
  },
  'GET me': async (c) => { const { s, p } = await shopSession(c.cookie); await beat(s, '/boutique'); const [messages, payments, requests] = await Promise.all([M.sync(p, root(s)), D.q('cc_payments', `project_id=eq.${p.id}&status=eq.paid&select=amount_xof,paid_on,method&order=paid_on.desc&limit=12`), D.q('cc_requests', `project_id=eq.${p.id}&select=subject,body,status,reply,created_at&order=created_at.desc&limit=20`)]); return { shop: pub(p), messages, payments, requests }; },
  'POST open': async (c) => { const { s, p } = await shopSession(c.cookie); if (!p.manager_url) throw fail(400, 'L’adresse de votre gestionnaire n’est pas encore renseignée.'); return { next: await handoff(c.req, s, p) }; },
  'POST ack': async (c) => { const { p } = await shopSession(c.cookie); await M.ack(p.id, c.body.ids, c.body.dismiss); return {}; },
  'POST request': async (c) => { const { p } = await shopSession(c.cookie); return newRequest(p, c.body); },
  'POST logout': async (c) => { try { const { s } = await shopSession(c.cookie); await D.upd('cc_client_sessions', `or=(id.eq.${s.id},parent.eq.${s.id})`, { ended_at: now() }); } catch (e) { if (!e.pub) throw e; } A.setCookie(c.res, A.C_SHOP, '', 0, 'Lax'); return {}; },
};
/* Module 221.js, appelé depuis le site ou le gestionnaire de la boutique : origine vérifiée */
const widget = {
  exchange: async (c, p) => { const [s] = await D.q('cc_client_sessions', `handoff_hash=eq.${A.sha(c.body.token)}&project_id=eq.${p.id}&handoff_exp=gt.${now()}`); if (!s) throw fail(401, 'Lien expiré.', 'auth'); const t = A.token(); const r = await D.upd('cc_client_sessions', `id=eq.${s.id}&handoff_hash=not.is.null`, { token_hash: A.sha(t), handoff_hash: null, handoff_exp: null, last_seen: now() }); if (!r.length) throw fail(401, 'Lien déjà utilisé.', 'auth'); await shopSession(t, p.id); return { session: t }; },
  login: async (c, p) => { const r = await clientLogin(c.req, p.public_key, c.body.code, true); const { t } = await openShop(c.req, p, r.days, 'gestionnaire'); return { session: t }; },
  beat: async (c, p0) => { const { s, p } = await shopSession(c.body.session, p0.id); await beat(s, c.body.page); if (!p0.widget_seen || Date.now() - new Date(p0.widget_seen) > 600000) await D.upd('cc_projects', { id: p.id }, { widget_seen: now() }); return { shop: { name: p.name, sub_status: p.sub_status, days_left: p.days_left }, messages: await M.sync(p, root(s)) }; },
  ack: async (c, p) => { await shopSession(c.body.session, p.id); await M.ack(p.id, c.body.ids, c.body.dismiss); return {}; },
  request: async (c, p) => { await shopSession(c.body.session, p.id); return newRequest(p, c.body); },
  logout: async (c, p) => { const { s } = await shopSession(c.body.session, p.id); await D.upd('cc_client_sessions', { id: s.id }, { ended_at: now() }); return {}; },
  visit: async (c, p) => { const ua = A.uaOf(c.req); if (/bot|crawl|spider|preview|lighthouse|headless/i.test(ua) || p.status !== 'active') return {}; const v = crypto.createHmac('sha256', D.cfg().key).update([today(), p.id, A.ipOf(c.req), ua].join('|')).digest('hex').slice(0, 24); const n = await D.q('cc_visits', `project_id=eq.${p.id}&visitor=eq.${v}&created_at=gte.${new Date(Date.now() - 60000).toISOString()}&select=id&limit=30`); if (n.length < 30) await D.ins('cc_visits', { project_id: p.id, visitor: v, path: String(c.body.path || '/').split(/[?#]/)[0].slice(0, 200) }); return {}; },
};

/* ================= AIGUILLAGE ================= */
function send(res, status, obj) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.end(JSON.stringify(obj)); }
async function body(req) {
  if (req.method !== 'POST') return {}; let t;
  if (req.body !== undefined) t = Buffer.isBuffer(req.body) ? req.body.toString() : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  else { const b = []; let n = 0; for await (const x of req) { n += x.length; if (n > 200000) throw fail(413, 'Contenu trop volumineux.'); b.push(x); } t = Buffer.concat(b).toString(); }
  if (t.length > 200000) throw fail(413, 'Contenu trop volumineux.');
  try { const j = JSON.parse(t || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch (e) { /* */ } throw fail(400, 'Requête invalide.');
}
const setupAllowed = () => process.env.VERCEL_ENV !== 'production';
module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x'), route = (u.searchParams.get('c') || u.pathname.replace(/^\/api\/centre\/?/, '')).replace(/^\/+|\/+$/g, '');
  try {
    if (route.startsWith('w/')) {
      const o = String(req.headers.origin || ''); res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Origin', o || 'null'); res.setHeader('Access-Control-Allow-Methods', 'POST'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '600'); res.statusCode = 204; return res.end(); }
      if (req.method !== 'POST') throw fail(405, 'Méthode refusée.');
      const b = await body(req), name = route.slice(2); if (!/^b_[0-9a-f]{24}$/.test(b.key || '')) throw fail(400, 'Clé de boutique invalide.');
      const p = await D.one('cc_projects', { public_key: b.key }); if (!p) throw fail(404, 'Boutique inconnue.');
      if (name === 'verify') { const { p: s } = await shopSession(b.session, p.id); return send(res, 200, { ok: true, valid: true, shop: s.slug, username: s.username }); }   // de serveur à serveur
      if (!Object.hasOwn(widget, name)) throw fail(404, 'Route inconnue.');
      if (!o || !originsOf(p).includes(o)) throw fail(403, 'Ce site n’est pas autorisé pour cette boutique.', 'origin');
      res.setHeader('Access-Control-Allow-Origin', o); return send(res, 200, { ok: true, ...(await widget[name]({ req, res, body: b }, p)) });
    }
    if (route === 'cron') { const s = D.env('CRON_SECRET'), h = Buffer.from(String(req.headers.authorization || '')), w = Buffer.from('Bearer ' + s); if (!s || h.length !== w.length || !crypto.timingSafeEqual(h, w)) throw fail(401, 'Non autorisé.'); const n = await tick(); const r = await admin['POST health/run']({ body: {} }); return send(res, 200, { ok: true, alertes: n, boutiques: r.results.length }); }
    if (req.method !== 'GET') A.sameOrigin(req); else if (req.headers['x-centre'] !== '1') throw fail(403, 'Requête refusée.', 'csrf');
    const b = await body(req);
    if (route.startsWith('c/')) { const k = req.method + ' ' + route.slice(2); if (!Object.hasOwn(client, k)) throw fail(404, 'Route inconnue.'); return send(res, 200, { ok: true, ...(await client[k]({ req, res, body: b, cookie: A.cookies(req)[A.C_SHOP] })) }); }
    if (route === 'state') { const a = await A.admin(), s = await A.adminSession(req); return send(res, 200, { ok: true, setup: !a && setupAllowed(), ready: !!a, logged: !!s, identifier: s && a ? a.identifier : null }); }
    if (route === 'setup' && req.method === 'POST') { if (!setupAllowed() || await A.admin()) throw fail(403, 'L’administrateur existe déjà.'); const i = String(b.identifier || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,40}$/.test(i)) throw fail(400, 'Identifiant : 3 à 40 lettres, chiffres, point ou tiret.'); const w = A.weak(b.code, 12); if (w) throw fail(400, w); const [a] = await D.ins('cc_admins', { identifier: i, code_hash: A.hashCode(b.code) }); await A.openAdmin(req, res, a); await D.ins('cc_audit', { actor: i, action: 'admin.cree', ip: A.ipOf(req) }); return send(res, 200, { ok: true }); }
    if (route === 'login' && req.method === 'POST') { await A.loginAdmin(req, res, b); return send(res, 200, { ok: true }); }
    const session = await A.adminSession(req); if (!session) throw fail(401, 'Session expirée : reconnectez-vous.', 'auth');
    if (route === 'logout' && req.method === 'POST') { await D.upd('cc_admin_sessions', { id: session.id }, { revoked_at: now() }); A.setCookie(res, A.C_ADMIN, '', 0, 'Strict'); return send(res, 200, { ok: true }); }
    if (route === 'reauth' && req.method === 'POST') { const a = await A.admin(); await A.guard('admin', a.identifier, req); if (!A.verifyCode(b.code || '', a.code_hash)) { await A.log('admin', req, false, a.identifier, null, 'confirmation'); throw fail(401, 'Code incorrect.'); } await D.upd('cc_admin_sessions', { id: session.id }, { reauth_at: now() }); return send(res, 200, { ok: true }); }
    const k = req.method + ' ' + route; if (!Object.hasOwn(admin, k)) throw fail(404, 'Route inconnue.');
    const audit = async (action, shop, detail) => { const a = await A.admin(); await D.ins('cc_audit', { actor: a.identifier, action, project_id: shop ? shop.id : null, project_name: shop ? shop.name : '', detail: detail || {}, ip: A.ipOf(req) }); };
    return send(res, 200, { ok: true, ...(await admin[k]({ req, res, body: b, query: u.searchParams, session, audit })) });
  } catch (e) {
    if (!e.pub) { console.error('[centre]', route.slice(0, 40), e.message); D.ins('cc_errors', { source: route.slice(0, 80), message: String(e.message).slice(0, 300) }).catch(() => {}); }
    return send(res, e.pub ? e.status : 502, { ok: false, error: e.pub ? e.message : 'Le service ne répond pas correctement. Réessayez dans un instant.', code: e.code && e.pub ? e.code : '' });
  }
};
