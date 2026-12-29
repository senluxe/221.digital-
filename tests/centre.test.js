'use strict';
/* Tests de bout en bout du serveur (base de TEST locale). */
const test = require('node:test'), assert = require('node:assert'), { execFileSync } = require('child_process');
const L = require('./centre-local'); const S = L.start(4410);
const sql = (q) => execFileSync('psql', ['-h', '/tmp/ccpg', '-p', '5544', '-U', 'postgres', '-Atqc', q]).toString().trim();
const H = require('../lib/centre/health'), M = require('../lib/centre/messages'), A = require('../lib/centre/auth');
const jar = () => { const c = {}; const f = async (route, body, h = {}) => { const r = await fetch(S.base + '/api/centre/' + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Centre': '1', 'Content-Type': 'application/json', Cookie: Object.entries(c).map((x) => x.join('=')).join('; '), ...h }, body: body === undefined ? undefined : JSON.stringify(body) }); for (const k of r.headers.getSetCookie()) { const [n, v] = k.split(';')[0].split('='); c[n] = v; f.raw = k; } const j = await r.json().catch(() => ({})); j.status = r.status; return j; }; f.c = c; return f; };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), rid = () => require('crypto').randomUUID();
const CODE = 'Test-Local-9384!', ad = jar(), anon = jar(); let a, b, codeA, codeB; const cA = jar(), cB = jar();
const w = async (name, body, origin) => { const r = await fetch(S.base + '/api/centre/w/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) }); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json()) }; };
test.before(() => sql("truncate cc_admins, cc_admin_sessions, cc_projects, cc_payments, cc_client_sessions, cc_logins, cc_visits, cc_messages, cc_deliveries, cc_notes, cc_checks, cc_incidents, cc_files, cc_comments, cc_requests, cc_notifications, cc_errors, cc_settings, cc_secrets cascade; truncate cc_audit; truncate vault.secrets"));
test.after(() => S.close());

test('création puis unicité de l’administrateur, code faible refusé', async () => {
  assert.equal((await anon('state')).setup, true); assert.equal((await anon('setup', { identifier: 'pape', code: 'court' })).status, 400);
  assert.equal((await ad('setup', { identifier: 'pape', code: CODE })).status, 200); assert.match(ad.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await anon('setup', { identifier: 'pirate', code: CODE })).status, 403); assert.ok(!sql('select code_hash from cc_admins').includes(CODE));
});
test('toutes les routes d’administration sont fermées sans session ou avec un cookie boutique', async () => {
  for (const r of ['boot', 'dashboard', 'payments', 'notes', 'security', 'audit', 'files', 'settings', 'messages', 'requests']) assert.ok([401].includes((await anon(r)).status), r);
  for (const r of ['shop/save', 'shop/code', 'pay', 'note/save', 'settings', 'health/run', 'me/code']) assert.equal((await anon(r, {})).status, 401, r);
  assert.equal((await ad('notes', undefined, { 'X-Centre': '' })).status, 403); assert.equal((await ad('note/save', {}, { Origin: 'https://pirate.example' })).status, 403);
});
test('création de deux boutiques, code affiché une seule fois et jamais stocké en clair', async () => {
  const r = await ad('shop/save', { name: 'Boutique Élite', owner_name: 'A', email: 'a@ex.sn', price_xof: 15000, period: 'month', start_date: day(-40), next_due: day(-10), site_url: 'https://elite.example.com', manager_url: 'https://elite.example.com/gestion', github_repo: 'https://github.com/facebook/react', db_kind: 'supabase', db_url: 'https://abc.supabase.co', secrets: { github: 'ghp_secretsecret1234' } });
  assert.equal(r.status, 200, r.error); a = r.shop; codeA = r.code; assert.match(codeA, /^[A-Z0-9]{4}-/); assert.equal(a.slug, 'boutique-elite'); assert.equal(a.github_owner, 'facebook'); assert.equal(a.sub_status, 'retard');
  const r2 = await ad('shop/save', { name: 'Seconde', price_xof: 10000, next_due: day(3), site_url: 'https://seconde.example.com' }); b = r2.shop; codeB = r2.code; assert.equal(b.sub_status, 'attente');
  const t = JSON.stringify(await ad('boot')) + JSON.stringify(await ad('shop?id=' + a.id)); assert.ok(!t.includes('secretsecret') && !t.includes('scrypt$') && !t.includes(codeA)); assert.ok(t.includes('"hint":"1234"'));
  assert.equal((await ad('shop/save', { name: 'X1', username: 'seconde' })).status, 409); assert.equal((await ad('shop/save', { name: 'Neuf', site_url: 'http://127.0.0.1' })).status, 400);
  assert.equal((await ad('shop/save', { name: 'Neuf', db_public_key: 'sb_secret_abc' })).status, 400);
});
test('modification tracée avec valeurs avant', async () => { const r = await ad('shop/save', { id: a.id, price_xof: 20000 }); assert.equal(r.shop.price_xof, 20000); assert.equal(r.shop.slug, a.slug); const l = (await ad('audit')).audit[0]; assert.equal(l.action, 'boutique.modifiee'); assert.equal(l.detail.avant.price_xof, 15000); });
test('paiements : échéance avancée, pas de doublon, annulation rétablit l’échéance', async () => {
  const k = rid(), p = { id: a.id, amount: 20000, paid_on: day(0), method: 'Wave', periods: 1, idem: k }; const r = await ad('pay', p); assert.equal(r.status, 200, r.error); assert.ok(r.shop.next_due > a.next_due); assert.equal(r.shop.sub_status, 'paye');
  await ad('pay', p); assert.equal(sql(`select count(*) from cc_payments where project_id='${a.id}'`), '1'); let d = (await ad('dashboard')).dash; assert.equal(d.received, 20000); assert.equal(d.late, 0); assert.equal(d.total, 2);
  assert.equal((await ad('pay', { ...p, idem: rid(), paid_on: day(2) })).status, 400); assert.equal((await ad('pay', { ...p, idem: rid(), amount: -5 })).status, 400);
  const c = await ad('pay/cancel', { id: r.payment.id, reason: 'erreur de saisie' }); assert.equal(c.due_restored, true); assert.equal(c.shop.next_due, a.next_due); d = (await ad('dashboard')).dash; assert.equal(d.received, 0); assert.equal(d.late, 20000); assert.equal(d.late_count, 1);
});
test('connexion client : bon code, redirection privée, cookie persistant', async () => {
  assert.equal((await cA('c/login', { shop: 'Boutique Élite', code: codeB })).status, 401); assert.equal((await cA('c/login', { shop: 'inexistante', code: codeA })).error, 'Nom de boutique ou code incorrect.');
  const r = await cA('c/login', { shop: 'boutique elite', code: codeA }); assert.equal(r.status, 200, r.error); assert.match(r.next, /^https:\/\/elite\.example\.com\/gestion#acces221=/); assert.match(cA.raw, /Max-Age=2592000/); cA.next = r.next;
  assert.equal((await cB('c/login', { shop: 'seconde', code: codeB })).next, null);
});
test('isolation : un client ne voit que sa boutique et jamais l’administration', async () => {
  const mA = await cA('c/me?id=' + b.id), mB = await cB('c/me'); assert.equal(mA.shop.name, 'Boutique Élite'); assert.equal(mB.shop.name, 'Seconde'); assert.ok(!JSON.stringify(mB).includes(a.id));
  for (const r of ['boot', 'shop?id=' + a.id, 'security']) assert.equal((await cB(r)).status, 401);
  assert.equal((await cB('shop/save', { id: a.id, name: 'pirate' })).status, 401);
});
test('module 221.js : lien à usage unique, lié à la boutique et à son domaine', async () => {
  const keyA = sql(`select public_key from cc_projects where id='${a.id}'`), keyB = sql(`select public_key from cc_projects where id='${b.id}'`), t = cA.next.split('acces221=')[1], O = 'https://elite.example.com';
  assert.equal((await w('exchange', { key: keyA, token: t }, 'https://pirate.example')).status, 403); assert.equal((await w('exchange', { key: keyB, token: t }, 'https://seconde.example.com')).status, 401);
  const r = await w('exchange', { key: keyA, token: t }, O); assert.equal(r.status, 200, r.error); assert.equal(r.cors, O); assert.equal((await w('exchange', { key: keyA, token: t }, O)).status, 401);
  assert.equal((await w('beat', { key: keyA, session: r.session }, O)).status, 200); assert.equal((await w('beat', { key: keyB, session: r.session }, 'https://seconde.example.com')).status, 401);
  assert.equal((await w('verify', { key: keyA, session: r.session })).shop, 'boutique-elite'); assert.equal((await w('verify', { key: keyB, session: r.session })).status, 401);
  assert.equal((await w('login', { key: keyB, code: codeA }, 'https://seconde.example.com')).status, 401); assert.equal((await w('login', { key: keyB, code: codeB }, 'https://seconde.example.com')).status, 200);
  await w('visit', { key: keyA, path: '/produits?x=1' }, O); await w('visit', { key: keyA, path: '/' }, O); const s = await ad(`stats?from=${day(-1)}&to=${day(0)}&grain=day&project=${a.id}`); assert.equal(s.visits, 2); assert.equal(s.visitors, 1); assert.equal(s.logins, 1); assert.equal((await ad(`stats?from=${day(-1)}&to=${day(0)}&grain=day&project=${b.id}`)).visits, 0);
  assert.equal((await ad('dashboard')).dash.online, 2); sql("update cc_client_sessions set last_seen = now() - interval '5 minutes'"); assert.equal((await ad('dashboard')).dash.online, 0);
});
test('communications : ciblage, affichage confirmé, aucun doublon', async () => {
  const k = rid(), m = { project_id: a.id, title: 'Échéance', body: 'Merci de renouveler.', kind: 'payment', mode: 'now', idem: k }; await ad('message/save', m); assert.equal((await ad('message/save', m)).duplicate, true);
  let x = await cA('c/me'); assert.equal(x.messages.length, 1); assert.equal((await cB('c/me')).messages.length, 0); await cA('c/me'); assert.equal(sql('select count(*) from cc_deliveries'), '1');
  await cB('c/ack', { ids: [x.messages[0].id], dismiss: true }); assert.equal(sql('select count(*) from cc_deliveries where shown_at is not null'), '0'); await cA('c/ack', { ids: [x.messages[0].id], dismiss: true }); assert.equal((await cA('c/me')).messages.length, 0); assert.ok((await ad('messages')).deliveries[0].shown_at);
  await ad('message/save', { project_id: a.id, title: 'Plus tard', body: '…', kind: 'info', mode: 'scheduled', start_at: day(2), idem: rid() }); assert.equal((await cA('c/me')).messages.length, 0); sql("update cc_messages set start_at = now() - interval '1 minute' where title = 'Plus tard'"); assert.equal((await cA('c/me')).messages[0].title, 'Plus tard');
  const q = await ad('message/save', { project_id: null, title: 'Quotidien', body: '…', kind: 'info', mode: 'daily', idem: rid() }); assert.equal((await cB('c/me')).messages[0].title, 'Quotidien'); await ad('message/state', { id: q.message.id, active: false }); assert.equal((await cB('c/me')).messages.length, 0);
});
test('règles automatiques : chaque fréquence produit la bonne occurrence', () => {
  const t = Date.parse('2027-01-15T10:00:00Z'), m = (o) => ({ active: true, start_at: '2027-01-01T08:00:00Z', days_before: 7, ...o }), s = { id: 'p', created_at: '2027-01-10T00:00:00Z', next_due: '2027-01-20', sub_status: 'attente' };
  assert.equal(M.occurrence(m({ mode: 'daily' }), s, 'x', t), 'j:2027-01-15'); assert.equal(M.occurrence(m({ mode: 'every_10_days' }), s, 'x', t), 'd:1'); assert.equal(M.occurrence(m({ mode: 'every_10_days' }), s, 'x', t + 5 * 86400000), 'd:1'); assert.equal(M.occurrence(m({ mode: 'every_10_days' }), s, 'x', t + 6 * 86400000), 'd:2');
  assert.equal(M.occurrence(m({ mode: 'each_login' }), s, 'x', t), 's:x'); assert.equal(M.occurrence(m({ mode: 'on_signup' }), s, 'x', t), 'inscription'); assert.equal(M.occurrence(m({ mode: 'on_signup' }), { ...s, created_at: '2026-12-01' }, 'x', t), null);
  assert.equal(M.occurrence(m({ mode: 'before_due' }), s, 'x', t), 'e:2027-01-20'); assert.equal(M.occurrence(m({ mode: 'before_due', days_before: 3 }), s, 'x', t), null); assert.equal(M.occurrence(m({ mode: 'overdue' }), s, 'x', t), null); assert.equal(M.occurrence(m({ mode: 'overdue' }), { ...s, sub_status: 'retard', next_due: '2027-01-14' }, 'x', t), 'r:2027-01-14:2027-01-15');
  assert.equal(M.occurrence(m({ mode: 'daily', stop_when_paid: true }), { ...s, sub_status: 'paye' }, 'x', t), null); assert.equal(M.occurrence(m({ mode: 'daily', end_at: '2027-01-14' }), s, 'x', t), null);
});
test('demandes clients et réponse', async () => { await cA('c/request', { subject: 'Aide', body: 'Bonjour' }); const r = (await ad('requests')).requests[0]; await ad('request/save', { id: r.id, status: 'done', reply: 'Fait' }); assert.equal((await cA('c/me')).requests[0].reply, 'Fait'); assert.equal((await cB('c/me')).requests.length, 0); });
test('notes privées : création, modification, suppression, rechargement', async () => { const n = (await ad('note/save', { title: 'T', body: 'secret interne', project_id: a.id, priority: 'high', pinned: true })).note; await ad('note/save', { ...n, body: 'secret interne 2' }); assert.equal((await ad('notes')).notes[0].body, 'secret interne 2'); assert.ok(!JSON.stringify(await cA('c/me')).includes('secret interne')); await ad('note/delete', { id: n.id }); assert.equal((await ad('notes')).notes.length, 0); });
test('documents et commentaires', async () => { const f = await ad('file/sign', { project_id: a.id, name: 'capture.png', mime: 'image/png', size: 4 }); assert.equal((await ad('file/done', { id: f.file.id })).status, 502); await fetch(f.upload, { method: 'PUT', body: 'abcd' }); assert.equal((await ad('file/done', { id: f.file.id })).status, 200); assert.equal((await ad('files')).files.length, 1); assert.equal((await ad('file/sign', { name: 'x.html', mime: 'text/html', size: 4 })).status, 400); await ad('comment', { id: a.id, body: 'ok' }); assert.equal((await ad('shop?id=' + a.id)).comments.length, 1); });
test('blocage d’accès, suspension et réinitialisation ferment les sessions', async () => {
  await ad('shop/access', { id: b.id, status: 'blocked' }); assert.equal((await cB('c/me')).status, 401); assert.equal((await cB('c/login', { shop: 'seconde', code: codeB })).status, 403); await ad('shop/access', { id: b.id, status: 'active' }); assert.equal((await cB('c/login', { shop: 'seconde', code: codeB })).status, 200);
  const n = await ad('shop/code', { id: b.id }); assert.equal((await cB('c/me')).status, 401); assert.equal((await cB('c/login', { shop: 'seconde', code: codeB })).status, 401); assert.equal((await cB('c/login', { shop: 'seconde', code: n.code })).status, 200); codeB = n.code;
  await ad('shop/status', { id: b.id, status: 'suspended', reason: 'impayé' }); assert.equal((await cB('c/me')).status, 401); assert.equal((await ad('dashboard')).dash.suspended, 1); await ad('shop/status', { id: b.id, status: 'archived' }); assert.equal((await ad('dashboard')).dash.archived, 1); await ad('shop/status', { id: b.id, status: 'active' });
});
test('actions sensibles : confirmation du code exigée après 10 minutes', async () => { sql("update cc_admin_sessions set reauth_at = now() - interval '11 minutes'"); assert.equal((await ad('shop/code', { id: b.id })).code, 'reauth'); assert.equal((await ad('reauth', { code: 'faux' })).status, 401); assert.equal((await ad('reauth', { code: CODE })).status, 200); assert.equal((await ad('settings', { key: 'maintenance', value: { client_closed: true, message: 'Pause' } })).status, 200); assert.equal((await cB('c/login', { shop: 'seconde', code: codeB })).error, 'Pause'); await ad('settings', { key: 'maintenance', value: { client_closed: false } }); });
test('double authentification : activation, connexion, code de secours unique', async () => {
  const s = await ad('me/totp/start', {}); assert.equal((await ad('me/totp/confirm', { code: '000000' })).status, 400); const r = await ad('me/totp/confirm', { code: A.totpAt(s.secret, Math.floor(Date.now() / 30000)) }); assert.equal(r.recovery.length, 8); const x = jar();
  assert.equal((await x('login', { identifier: 'pape', code: CODE })).code, 'otp'); assert.equal((await x('login', { identifier: 'pape', code: CODE, otp: '000000' })).code, 'otp_bad'); assert.equal((await x('login', { identifier: 'pape', code: CODE, otp: r.recovery[0] })).status, 200); assert.equal((await jar()('login', { identifier: 'pape', code: CODE, otp: r.recovery[0] })).code, 'otp_bad');
  assert.equal((await ad('me/totp/disable', { code: CODE, otp: r.recovery[1] })).status, 200);
});
test('RFC 6238 : vecteur officiel', () => assert.equal(A.totpAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082'));
test('verrouillage après échecs répétés', async () => { const x = jar(), h = { 'X-Real-IP': '203.0.113.9' }; for (let i = 0; i < 5; i++) await x('login', { identifier: 'pape', code: 'faux' + i }, h); assert.equal((await x('login', { identifier: 'pape', code: CODE }, h)).status, 429); assert.equal((await x('login', { identifier: 'pape', code: CODE })).status, 200); });
test('changement de code administrateur : autres sessions fermées', async () => { const x = jar(); await x('login', { identifier: 'pape', code: CODE }); assert.equal((await ad('me/code', { old: CODE, code: 'Nouveau-Code-552!' })).status, 200); assert.equal((await x('notes')).status, 401); assert.equal((await ad('notes')).status, 200); });
test('santé : contrôles, incident ouvert puis fermé, clés jamais exposées', async () => {
  const save = { ...H.RUN }; H.RUN.github = async (p, s) => { assert.equal(s, p.id === a.id ? 'ghp_secretsecret1234' : null); return { status: 'ok', detail: '', data: {} }; }; H.RUN.vercel = async () => { throw new Error('échec avec jeton ghp_xxx'); }; H.RUN.database = async () => ({ status: 'ok', detail: '', data: {} }); H.RUN.domain = async () => ({ status: 'ok', detail: '', data: {} });
  await ad('health/run', { id: a.id }); let d = await ad('shop?id=' + a.id); assert.equal(Object.values(d.shop.health).filter((x) => x.status === 'ok').length, 3); assert.equal(d.incidents.length, 1); assert.ok(!JSON.stringify(d).includes('ghp_xxx')); await ad('health/run', { id: a.id }); assert.equal((await ad('shop?id=' + a.id)).incidents.length, 1);
  H.RUN.vercel = async () => ({ status: 'ok', detail: '', data: {} }); await ad('health/run', {}); d = await ad('shop?id=' + a.id); assert.ok(d.incidents[0].closed_at); Object.assign(H.RUN, save);
});
test('santé : réseau interne refusé, configuration absente signalée', async () => { for (const i of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1']) assert.ok(H.isPrivate(i), i); assert.ok(!H.isPrivate('76.76.21.21')); await assert.rejects(H.safeUrl('http://example.com')); await assert.rejects(H.safeUrl('https://169.254.169.254/')); await assert.rejects(H.safeUrl('https://localhost/')); assert.equal((await H.RUN.github({})).status, 'unconfigured'); });
test('GitHub : contrôle réel', { skip: process.env.HORS_LIGNE }, async () => { const r = await H.RUN.github({ github_owner: 'senluxe', github_repo: '221.digital-' }); assert.ok(['ok', 'problem'].includes(r.status)); console.log('   github :', r.status, r.detail); });
test('base : aucun accès direct par la clé publique ; journal d’audit inaltérable', async () => {
  for (const role of ['anon', 'authenticated']) { for (const t of ['cc_projects', 'cc_shops', 'cc_secrets', 'cc_notes', 'cc_payments', 'cc_admins', 'cc_audit']) { const r = await fetch('http://localhost:5545/' + t, { headers: { Authorization: 'Bearer ' + S.jwt(role) } }); assert.ok([401, 403].includes(r.status), role + t + r.status); } const r = await fetch('http://localhost:5545/rpc/cc_secret_get', { method: 'POST', headers: { Authorization: 'Bearer ' + S.jwt(role), 'Content-Type': 'application/json' }, body: JSON.stringify({ p_project: a.id, p_kind: 'github' }) }); assert.ok([401, 403, 404].includes(r.status)); }
  assert.throws(() => sql('update cc_audit set actor = \'x\'')); assert.throws(() => sql('delete from cc_audit')); assert.equal(sql("select count(*) from cc_audit where detail::text ~ 'secretsecret|scrypt'"), '0');
});
