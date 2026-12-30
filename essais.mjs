import { Buffer } from 'node:buffer'; import process from 'node:process'; import { createRequire } from 'node:module'; const require = createRequire('file:///essais.js');
var __getOwnPropNames = Object.getOwnPropertyNames;
var __require = /* @__PURE__ */ ((x) => typeof require < "u" ? require : typeof Proxy < "u" ? new Proxy(x, {
  get: (a, b) => (typeof require < "u" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require < "u") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// lib/centre/db.js
var require_db = __commonJS({
  "lib/centre/db.js"(exports, module) {
    "use strict";
    var env = (k) => (process.env[k] || "").trim(), fail = (status, message, code) => Object.assign(new Error(message), { status, code: code || "", pub: !0 });
    function cfg() {
      let url = env("SUPABASE_URL").replace(/\/$/, ""), key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
      if (!url || !key) throw fail(503, "La connexion serveur \xE0 la base n\u2019est pas configur\xE9e dans cet environnement.", "config");
      return { url, key };
    }
    async function call(path, { method = "GET", body, headers } = {}) {
      let c = cfg(), r = await fetch(c.url + path, { method, headers: { apikey: c.key, Authorization: "Bearer " + c.key, "Content-Type": "application/json", Accept: "application/json", ...headers || {} }, body: body === void 0 ? void 0 : JSON.stringify(body), signal: AbortSignal.timeout(2e4) }), t = await r.text(), d = null;
      try {
        d = t ? JSON.parse(t) : null;
      } catch {
        d = null;
      }
      if (!r.ok) {
        if (d && d.code === "23505") throw fail(409, "Cette valeur est d\xE9j\xE0 utilis\xE9e par une autre fiche.", "duplicate");
        if (d && d.code === "23514") throw fail(400, "Une valeur saisie n\u2019est pas accept\xE9e.", "check");
        if (d && d.code === "P0001") throw fail(400, d.message);
        let e2 = new Error("Base : " + r.status + " " + (d && d.code + " " + d.message || ""));
        throw e2.status = 502, e2;
      }
      return d;
    }
    var e = encodeURIComponent, eq = (o) => Object.entries(o).map(([k, v]) => k + "=" + (v === null ? "is.null" : "eq." + e(v))).join("&"), q = (table, query = "") => call("/rest/v1/" + table + "?" + query), one = async (table, where, extra = "") => (await q(table, eq(where) + "&limit=1" + (extra ? "&" + extra : "")))[0] || null, ins = async (table, row, conflict) => call("/rest/v1/" + table + (conflict ? "?on_conflict=" + conflict : ""), { method: "POST", body: row, headers: { Prefer: "return=representation" + (conflict ? ",resolution=ignore-duplicates" : "") } }), up = async (table, row, conflict) => call("/rest/v1/" + table + "?on_conflict=" + conflict, { method: "POST", body: row, headers: { Prefer: "return=representation,resolution=merge-duplicates" } }), upd = (table, where, patch) => call("/rest/v1/" + table + "?" + (typeof where == "string" ? where : eq(where)), { method: "PATCH", body: patch, headers: { Prefer: "return=representation" } }), del = (table, where) => call("/rest/v1/" + table + "?" + eq(where), { method: "DELETE", headers: { Prefer: "return=representation" } }), rpc = (fn, args) => call("/rest/v1/rpc/" + fn, { method: "POST", body: args || {} });
    async function signUpload(path) {
      let d = await call("/storage/v1/object/upload/sign/centre-prive/" + path, { method: "POST", body: {} });
      return cfg().url + "/storage/v1" + d.url;
    }
    async function signRead(path, name) {
      let d = await call("/storage/v1/object/sign/centre-prive/" + path, { method: "POST", body: { expiresIn: 300 } });
      return cfg().url + "/storage/v1" + d.signedURL + (name ? "&download=" + e(name) : "");
    }
    var objectInfo = (path) => call("/storage/v1/object/info/centre-prive/" + path), bucket = () => call("/storage/v1/bucket/centre-prive"), removeFile = (path) => call("/storage/v1/object/centre-prive", { method: "DELETE", body: { prefixes: [path] } });
    module.exports = { env, fail, cfg, call, q, one, ins, up, upd, del, rpc, e, signUpload, signRead, objectInfo, removeFile, bucket };
  }
});

// lib/centre/auth.js
var require_auth = __commonJS({
  "lib/centre/auth.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), D = require_db(), sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex"), token = () => crypto.randomBytes(32).toString("base64url"), PROD_COOKIE = !!process.env.VERCEL, C_ADMIN = (PROD_COOKIE ? "__Host-" : "") + "centre221", C_SHOP = (PROD_COOKIE ? "__Host-" : "") + "boutique221";
    function hashCode(code) {
      let salt = crypto.randomBytes(16);
      return "scrypt$32768$8$1$" + salt.toString("base64") + "$" + crypto.scryptSync(String(code), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 67108864 }).toString("base64");
    }
    function verifyCode(code, stored) {
      try {
        let [a, N, r, p, s, h] = String(stored).split("$");
        if (a !== "scrypt") return !1;
        let want = Buffer.from(h, "base64");
        return crypto.timingSafeEqual(crypto.scryptSync(String(code), Buffer.from(s, "base64"), want.length, { N: +N, r: +r, p: +p, maxmem: 67108864 }), want);
      } catch {
        return !1;
      }
    }
    var DUMMY = hashCode("x".repeat(20)), ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", genCode = (groups = 3) => Array.from({ length: groups }, () => Array.from({ length: 4 }, () => ABC[crypto.randomInt(ABC.length)]).join("")).join("-");
    function weak(code, min) {
      let c = String(code || "");
      return c.length < min ? `Le code doit contenir au moins ${min} caract\xE8res.` : c.length > 200 ? "Code trop long." : new Set(c).size < 5 ? "Code trop simple." : "";
    }
    var suite = (c) => [1, -1].some((s) => [...c].every((x, i) => !i || (Number(x) - Number(c[i - 1]) + 10) % 10 === (s + 10) % 10));
    function weakNum(code) {
      let c = String(code || "");
      return /^\d+$/.test(c) ? c.length < 6 ? "Le code doit contenir au moins 6 chiffres." : c.length > 20 ? "Code trop long : 20 chiffres maximum." : new Set(c).size < 4 || suite(c) || /^(\d{2,5})\1+$/.test(c) ? "Code trop facile \xE0 deviner : \xE9vitez les suites et les r\xE9p\xE9titions." : "" : "Le code est compos\xE9 uniquement de chiffres.";
    }
    function genNum(n = 8) {
      for (; ; ) {
        let c = Array.from({ length: n }, () => crypto.randomInt(10)).join("");
        if (!weakNum(c)) return c;
      }
    }
    function weakAdmin(code) {
      let c = String(code || ""), w = weak(c, 12);
      return w || (!/\p{L}/u.test(c) || !/\d/.test(c) ? "M\xE9langez des lettres et des chiffres." : /221\W*digital|azerty|qwerty|password|motdepasse|12345/i.test(c) ? "Ce code est trop facile \xE0 deviner." : "");
    }
    var ipOf = (req) => String(req.headers["x-vercel-forwarded-for"] || req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || req.socket && req.socket.remoteAddress || "").split(",")[0].trim().slice(0, 60), uaOf = (req) => String(req.headers["user-agent"] || "").slice(0, 200);
    function cookies(req) {
      let o = {};
      return String(req.headers.cookie || "").split(";").forEach((p) => {
        let i = p.indexOf("=");
        if (i > 0)
          try {
            o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
          } catch {
          }
      }), o;
    }
    function setCookie(res, name, value, maxAge, same) {
      let prev = res.getHeader("Set-Cookie") || [];
      res.setHeader("Set-Cookie", [].concat(prev, `${name}=${value}; Path=/; HttpOnly; SameSite=${same}; Max-Age=${Math.floor(maxAge)}${PROD_COOKIE ? "; Secure" : ""}`));
    }
    async function guard(scope, identifier, req) {
      let since = new Date(Date.now() - 9e5).toISOString(), ip = ipOf(req), rows = await D.q("cc_logins", `scope=eq.${scope}&ok=eq.false&ip=eq.${D.e(ip)}&created_at=gte.${since}&select=identifier&limit=30`);
      if (rows.length >= 20 || rows.filter((r) => r.identifier === identifier).length >= 5) throw D.fail(429, "Trop de tentatives. R\xE9essayez dans 15 minutes.", "locked");
    }
    var log = (scope, req, ok, identifier, project_id, reason) => D.ins("cc_logins", { scope, ok, identifier: String(identifier).slice(0, 80), project_id: project_id || null, reason: reason || "", ip: ipOf(req), ua: uaOf(req) }), admin = () => D.one("cc_admins", { singleton: !0 });
    async function openAdmin(req, res, a) {
      let t = token(), exp = new Date(Date.now() + a.session_hours * 36e5);
      await D.ins("cc_admin_sessions", { admin_id: a.id, token_hash: sha(t), ip: ipOf(req), ua: uaOf(req), expires_at: exp.toISOString() }), setCookie(res, C_ADMIN, t, a.session_hours * 3600, "Strict");
    }
    var ME = "administrateur";
    async function slow() {
      (await D.q("cc_logins", `scope=eq.admin&ok=eq.false&created_at=gte.${new Date(Date.now() - 9e5).toISOString()}&select=id&limit=60`)).length >= 60 && await new Promise((r) => setTimeout(r, 3e3));
    }
    async function loginAdmin(req, res, b) {
      await guard("admin", ME, req), await slow();
      let a = await admin();
      if (!(verifyCode(b.code || "", a ? a.code_hash : DUMMY) && a))
        throw await log("admin", req, !1, ME, null, "code incorrect"), D.fail(401, "Code incorrect.", "bad");
      return await openAdmin(req, res, a), await log("admin", req, !0, ME, null, "connexion"), a;
    }
    async function adminSession(req) {
      let t = cookies(req)[C_ADMIN];
      if (!t || t.length !== 43) return null;
      let s = await D.one("cc_admin_sessions", { token_hash: sha(t) });
      return !s || s.revoked_at || new Date(s.expires_at) <= /* @__PURE__ */ new Date() ? null : (Date.now() - new Date(s.last_seen) > 6e4 && await D.upd("cc_admin_sessions", { id: s.id }, { last_seen: (/* @__PURE__ */ new Date()).toISOString() }), s);
    }
    function sameOrigin(req) {
      if (req.headers["x-centre"] !== "1") throw D.fail(403, "Requ\xEAte refus\xE9e.", "csrf");
      let o = req.headers.origin;
      if (o) {
        let h = "";
        try {
          h = new URL(o).host;
        } catch {
        }
        if (h !== (req.headers["x-forwarded-host"] || req.headers.host)) throw D.fail(403, "Origine refus\xE9e.", "csrf");
      }
    }
    var fresh = (s) => {
      if (Date.now() - new Date(s.reauth_at) > 6e5) throw D.fail(403, "Confirmez votre code pour cette action sensible.", "reauth");
    };
    module.exports = { sha, token, hashCode, verifyCode, genCode, genNum, weakNum, weak, weakAdmin, ME, slow, ipOf, uaOf, cookies, setCookie, guard, log, admin, openAdmin, loginAdmin, adminSession, sameOrigin, fresh, C_ADMIN, C_SHOP, DUMMY };
  }
});

// lib/centre/alerts.js
var require_alerts = __commonJS({
  "lib/centre/alerts.js"(exports, module) {
    "use strict";
    var D = require_db(), COMP = { github: "D\xE9p\xF4t de code", database: "Base de donn\xE9es", vercel: "H\xE9bergement", domain: "Domaine et certificat", server: "Serveur et application" }, KINDS = { incident: "Probl\xE8mes techniques", deploy: "\xC9checs de d\xE9ploiement", connection: "Connexions aux infrastructures", resolved: "Probl\xE8mes r\xE9solus", payment: "Renouvellements, \xE9ch\xE9ances et retards", request: "Demandes des clients", security: "Alertes de s\xE9curit\xE9", note: "Rappels personnalis\xE9s et rappels de notes", quota: "Quotas et limites des services" }, when = (d) => new Date(d || Date.now()).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }), kindOf = (target, part) => target === "vercel" && part === "deploiement" ? "deploy" : ["acces", "projet", "api", "connexion"].includes(part) ? "connection" : "incident";
    async function mail({ kind, severity, subject, body, dedupe, incident_id }) {
      let rows = (await D.q("cc_recipients", "active=is.true&select=email,kinds,critical")).filter((t) => severity === "critical" && t.critical || t.kinds.includes(kind)).map((t) => ({ recipient: t.email, kind, severity, subject, body, incident_id: incident_id || null, dedupe: dedupe + ":" + t.email }));
      return rows.length && await D.ins("cc_emails", rows, "dedupe"), rows.length;
    }
    var link = async (shop) => {
      let p = await D.one("cc_settings", { key: "platform" });
      return (p && p.value.url || "https://www.221.digital") + "/admin?=1" + (shop ? "#/boutique/" + shop.id + "/sante" : "#/sante");
    };
    async function open(shop, target, part, feature, error, severity) {
      let r = await D.rpc("cc_incident_open", { p_project: shop ? shop.id : null, p_target: target, p_part: part, p_feature: feature, p_error: error, p_severity: severity });
      if (!r.new) return r;
      let name = shop ? shop.name : "221 Digital", need = severity === "critical" ? "Intervention n\xE9cessaire" : "\xC0 v\xE9rifier";
      return await D.ins("cc_notifications", { kind: "incident", severity, title: `${name} \u2014 ${feature} \u2014 ${need}`, body: `${COMP[target]} : ${error}`, project_id: shop ? shop.id : null, incident_id: r.id, dedupe: "inc:" + r.id }, "dedupe"), await mail({ kind: kindOf(target, part), severity, incident_id: r.id, dedupe: "inc:" + r.id, subject: `${severity === "critical" ? "[Critique] " : ""}${name} \u2014 ${feature} \u2014 ${error}`.slice(0, 180), body: `Boutique : ${name}
Composant : ${COMP[target]}
Fonction : ${feature}
Erreur : ${error}
Gravit\xE9 : ${severity === "critical" ? "critique" : "\xE0 surveiller"}
D\xE9tect\xE9 le : ${when(r.opened_at)} (heure de Dakar)
Statut : d\xE9tect\xE9

${need}.
Ouvrir la fiche : ${await link(shop)}` }), r;
    }
    async function close(i, shop, how) {
      let now = (/* @__PURE__ */ new Date()).toISOString(), [x] = await D.upd("cc_incidents", `id=eq.${i.id}&closed_at=is.null`, { closed_at: now, status: "resolved" });
      if (!x) return;
      let name = shop ? shop.name : "221 Digital";
      await D.ins("cc_notifications", { kind: "incident", severity: "success", title: `${name} \u2014 ${i.feature} \u2014 R\xE9solu`, body: how || "Le contr\xF4le est de nouveau r\xE9ussi.", project_id: shop ? shop.id : null, incident_id: i.id, dedupe: "fix:" + i.id }, "dedupe"), await mail({ kind: "resolved", severity: "info", incident_id: i.id, dedupe: "fix:" + i.id, subject: `[R\xE9solu] ${name} \u2014 ${i.feature}`.slice(0, 180), body: `Boutique : ${name}
Fonction : ${i.feature}
Erreur pr\xE9c\xE9dente : ${i.error}
D\xE9tect\xE9 le : ${when(i.opened_at)}
R\xE9solu le : ${when(now)} (heure de Dakar)

${how || "Le contr\xF4le est de nouveau r\xE9ussi."}` });
    }
    async function evaluate(shop, rows) {
      let cur = await D.q("cc_incidents", (shop ? "project_id=eq." + shop.id : "project_id=is.null") + "&closed_at=is.null");
      for (let r of rows) for (let p of r.parts) {
        if (p.plat) continue;
        let i = cur.find((x) => x.target === r.target && x.part === p.k);
        p.s === "bad" ? await open(shop, r.target, p.k, p.l, p.d || "Erreur d\xE9tect\xE9e", p.sev || "warning") : i && (p.s === "ok" || p.s === "warn") && await close(i, shop);
      }
      if (!shop) {
        let c = cur.find((x) => x.part === "central");
        c && await close(c, null, "Le serveur central r\xE9pond de nouveau.");
      }
    }
    module.exports = { evaluate, open, close, mail, COMP, KINDS, when, kindOf };
  }
});

// vide:postgres
var require_postgres = __commonJS({
  "vide:postgres"(exports, module) {
    module.exports = {};
  }
});

// lib/centre/health.js
var require_health = __commonJS({
  "lib/centre/health.js"(exports, module) {
    "use strict";
    var tls = __require("node:tls"), dns = __require("node:dns").promises, net = __require("node:net"), crypto = __require("node:crypto"), D = require_db(), X = require_alerts(), TARGETS = ["github", "database", "vercel", "domain", "server"], isPrivate = (ip) => net.isIPv6(ip) ? /^(::1?$|f[cd]|fe[89ab]|::ffff:(10|127|0|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip) : /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(ip);
    async function safeUrl(u) {
      let x;
      try {
        x = new URL(u);
      } catch {
        throw D.fail(400, "Adresse invalide.");
      }
      if (x.protocol !== "https:" || x.username || x.password || x.port && x.port !== "443" || net.isIP(x.hostname.replace(/[[\]]/g, ""))) throw D.fail(400, "Seules les adresses https publiques sont accept\xE9es.");
      let ips = await dns.lookup(x.hostname, { all: !0 }).catch(() => []);
      if (!ips.length) throw D.fail(400, "Domaine introuvable (DNS).");
      if (ips.some((i) => isPrivate(i.address))) throw D.fail(400, "Adresse interne refus\xE9e.");
      return x;
    }
    var get = (u, headers, ms = 9e3) => fetch(u, { headers: { "User-Agent": "221-digital-centre", ...headers }, redirect: "manual", signal: AbortSignal.timeout(ms) }), P = (k, l, s, d, sev) => ({ k, l, s, d: d || "", ...sev ? { sev } : {} }), safe = (e) => e.pub ? e.message : e.name === "TimeoutError" ? "D\xE9lai de r\xE9ponse d\xE9pass\xE9" : "Connexion impossible";
    async function part(k, l, fn, sev) {
      let t = Date.now(), r;
      try {
        r = await fn();
      } catch (e) {
        r = P(k, l, "bad", safe(e));
      }
      return typeof r == "string" && (r = P(k, l, "ok", r)), { k, l, ms: Date.now() - t, ...r.s === "bad" && sev ? { sev } : {}, ...r };
    }
    var code = (n) => n === 401 || n === 403 ? "Acc\xE8s refus\xE9 (erreur " + n + ")" : n === 404 ? "Introuvable (erreur 404)" : n >= 500 ? "Erreur du serveur (" + n + ")" : "R\xE9ponse inattendue (" + n + ")";
    function sum(parts, data) {
      let v = parts.filter((p) => p.s !== "none"), pct = v.length ? Math.round(100 * v.reduce((a, p) => a + (p.s === "ok" ? 1 : p.s === "warn" ? 0.5 : 0), 0) / v.length) : null, bad = parts.filter((p) => p.s === "bad");
      return { parts, pct: pct === 100 && parts.some((p) => p.s === "warn" || p.s === "bad") ? 99 : pct, status: pct === null ? "unconfigured" : pct === 100 ? "ok" : pct === 0 ? "down" : "partial", detail: pct === null ? (parts[0] || {}).d || "Non configur\xE9" : bad.length ? bad.map((p) => p.l).join(", ") + " : en erreur" : parts.some((p) => p.s === "warn") ? "\xC0 surveiller" : "Fonctionnement normal", data: data || {} };
    }
    async function github(p, secret) {
      if (!p.github_owner || !p.github_repo) return sum([P("acces", "Acc\xE8s au d\xE9p\xF4t", "none", "D\xE9p\xF4t non renseign\xE9")]);
      let h = { Accept: "application/vnd.github+json", ...secret ? { Authorization: "Bearer " + secret } : {} }, base = `https://api.github.com/repos/${D.e(p.github_owner)}/${D.e(p.github_repo)}`, data = {}, d = null, limited = (r) => r.status === 429 || r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0", a = await part("acces", "Acc\xE8s au d\xE9p\xF4t", async () => {
        let r = await get(base, h);
        return limited(r) ? P("acces", "Acc\xE8s au d\xE9p\xF4t", "none", "Limite GitHub atteinte : ajoutez un jeton") : r.status === 401 ? P("acces", "Acc\xE8s au d\xE9p\xF4t", "bad", "Jeton GitHub refus\xE9") : r.status === 404 ? P("acces", "Acc\xE8s au d\xE9p\xF4t", "bad", secret ? "D\xE9p\xF4t introuvable avec ce jeton" : "D\xE9p\xF4t introuvable ou priv\xE9") : r.ok ? (d = await r.json(), d.archived ? P("acces", "Acc\xE8s au d\xE9p\xF4t", "warn", "D\xE9p\xF4t archiv\xE9") : "Accessible") : P("acces", "Acc\xE8s au d\xE9p\xF4t", "bad", code(r.status));
      }, "critical");
      if (!d) return sum([a, P("code", "Lecture du code", "none", "D\xE9pend de l\u2019acc\xE8s au d\xE9p\xF4t")]);
      let [c, w] = await Promise.all([
        part("code", "Lecture du code", async () => {
          let r = await get(base + "/commits?per_page=1&sha=" + D.e(d.default_branch), h);
          if (limited(r)) return P("code", "Lecture du code", "none", "Limite GitHub atteinte");
          if (!r.ok) return P("code", "Lecture du code", "bad", code(r.status));
          let x = (await r.json())[0];
          return data.commit = { sha: x.sha.slice(0, 7), message: String(x.commit.message).split(`
`)[0].slice(0, 140), at: x.commit.committer.date }, "Branche " + d.default_branch;
        }),
        part("actions", "Automatisations GitHub", async () => {
          let n = (s, t) => P("actions", "Automatisations GitHub", s, t), r = await get(base + "/actions/runs?per_page=1&status=completed&branch=" + D.e(d.default_branch), h);
          if (!r.ok) return n("none", "Non accessible");
          let x = ((await r.json()).workflow_runs || [])[0];
          return x ? ["failure", "timed_out", "startup_failure"].includes(x.conclusion) ? n("bad", "Derni\xE8re ex\xE9cution en \xE9chec : " + String(x.name).slice(0, 80)) : "Derni\xE8re ex\xE9cution r\xE9ussie" : n("none", "Aucune automatisation");
        })
      ]);
      return sum([a, c, w], data);
    }
    async function database(p, secret) {
      if (!["supabase", "neon"].includes(p.db_kind)) return sum([P("connexion", "Connexion", "none", { none: "Aucune base d\xE9clar\xE9e", blob: "Donn\xE9es gard\xE9es dans Vercel Blob : non contr\xF4lable sans acc\xE8s au projet", shopify: "Base g\xE9r\xE9e par Shopify : non contr\xF4lable", autre: "Base non prise en charge par les contr\xF4les" }[p.db_kind] || "Base \xE0 renseigner")]);
      let tables = ((p.settings || {}).tables || []).slice(0, 8);
      if (p.db_kind === "neon") {
        if (!secret) return sum([P("connexion", "Connexion", "none", "Cha\xEEne de connexion absente")]);
        let u2 = new URL(secret);
        if (!/\.neon\.tech$/.test(u2.hostname)) return sum([P("connexion", "Connexion", "bad", "H\xF4te Neon non reconnu")]);
        let sql = require_postgres()(secret, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: "require", prepare: !1, onnotice() {
        } }), out = [];
        try {
          let c = await part("connexion", "Connexion", async () => (await sql`select 1`, "Base joignable"), "critical");
          if (out.push(c), c.s === "ok") for (let t of tables) out.push(await part("lecture:" + t.table, "Lecture : " + t.label, async () => {
            try {
              return await sql`select 1 from ${sql(t.table)} limit 1`, "Lecture r\xE9ussie";
            } catch (e) {
              return P("lecture:" + t.table, "Lecture : " + t.label, "bad", e.code === "42P01" ? "Table introuvable" : e.code === "42501" ? "Lecture non autoris\xE9e" : "Lecture impossible");
            }
          }));
        } finally {
          await sql.end({ timeout: 1 }).catch(() => {
          });
        }
        return sum(out, { engine: "Neon" });
      }
      let key = secret || p.db_public_key;
      if (!p.db_url) return sum([P("connexion", "Connexion", "none", "URL de la base absente")]);
      let u;
      try {
        u = await safeUrl(p.db_url);
      } catch (e) {
        return sum([P("connexion", "Connexion", "bad", safe(e), "critical")]);
      }
      if (!key) return sum([await part("api", "Adresse de la base", async () => {
        let r = await get(u.origin + "/auth/v1/health", {});
        return r.status < 500 ? "L\u2019adresse r\xE9pond" : P("api", "Adresse de la base", "bad", code(r.status));
      }, "critical"), P("lecture", "Lecture des donn\xE9es", "none", "Cl\xE9 absente : contenu non v\xE9rifi\xE9")], { engine: "Supabase", sans_cle: !0 });
      let h = { apikey: key, Authorization: "Bearer " + key }, list = [
        part("api", "Connexion \xE0 la base", async () => {
          let r = await get(u.origin + "/rest/v1/" + (tables[0] ? D.e(tables[0].table) : "") + "?limit=1&select=*", h);
          if (r.status >= 500) return P("api", "Connexion \xE0 la base", "bad", code(r.status));
          if (r.status === 401 && !secret) {
            let j = await r.json().catch(() => ({}));
            if (/Invalid API key/i.test(j.message || "")) return P("api", "Connexion \xE0 la base", "bad", "Cl\xE9 refus\xE9e");
          }
          return "La base r\xE9pond";
        }, "critical"),
        part("comptes", "Connexion des utilisateurs", async () => {
          let r = await get(u.origin + "/auth/v1/health", h);
          return r.ok ? "Service disponible" : P("comptes", "Connexion des utilisateurs", "bad", code(r.status));
        }, "critical"),
        part("images", "Service des images", async () => {
          let r = await get(u.origin + "/storage/v1/status", h);
          return r.status < 500 ? "Service disponible" : P("images", "Service des images", "bad", code(r.status));
        }),
        ...tables.map((t) => part("lecture:" + t.table, "Lecture : " + t.label, async () => {
          let r = await get(u.origin + "/rest/v1/" + D.e(t.table) + "?select=*&limit=1", h);
          return r.ok ? "Lecture r\xE9ussie" : P("lecture:" + t.table, "Lecture : " + t.label, "bad", code(r.status));
        }))
      ];
      return sum(await Promise.all(list), { engine: "Supabase" });
    }
    async function vercel(p, secret) {
      if (!p.vercel_project || !secret) return sum([P("projet", "Acc\xE8s au projet", "none", p.vercel_project ? "Jeton absent" : "Projet non renseign\xE9")]);
      let h = { Authorization: "Bearer " + secret }, t = p.vercel_team ? "teamId=" + D.e(p.vercel_team) : "", data = {}, pr = null, a = await part("projet", "Acc\xE8s au projet", async () => {
        let r = await get("https://api.vercel.com/v9/projects/" + D.e(p.vercel_project) + "?" + t, h);
        return r.ok ? (pr = await r.json(), pr.paused ? P("projet", "Acc\xE8s au projet", "bad", "Projet mis en pause") : "Accessible") : P("projet", "Acc\xE8s au projet", "bad", r.status === 401 || r.status === 403 ? "Jeton refus\xE9 pour ce projet" : code(r.status));
      }, "critical");
      if (!pr) return sum([a, P("deploiement", "Dernier d\xE9ploiement", "none", "D\xE9pend de l\u2019acc\xE8s au projet")]);
      let l = await part("deploiement", "Dernier d\xE9ploiement", async () => {
        let n = (s, x, v) => P("deploiement", "Dernier d\xE9ploiement", s, x, v), r = await get("https://api.vercel.com/v6/deployments?limit=1&target=production&projectId=" + D.e(pr.id) + "&" + t, h);
        if (!r.ok) return n("bad", code(r.status));
        let d = ((await r.json()).deployments || [])[0];
        if (!d) return n("bad", "Aucun d\xE9ploiement en production");
        let st = d.state || d.readyState;
        return Object.assign(data, { state: st, at: new Date(d.created || d.createdAt).toISOString(), commit: ((d.meta || {}).githubCommitMessage || "").split(`
`)[0].slice(0, 140) }), st === "ERROR" ? n("bad", "Le dernier d\xE9ploiement a \xE9chou\xE9", "critical") : st === "CANCELED" ? n("warn", "Le dernier d\xE9ploiement a \xE9t\xE9 annul\xE9") : st === "READY" ? "En ligne" : "En cours";
      });
      return sum([a, l], data);
    }
    var cert = (host) => new Promise((ok, ko) => {
      let s = tls.connect({ host, port: 443, servername: host, timeout: 8e3 }, () => {
        let c = s.getPeerCertificate();
        if (s.end(), !c || !c.valid_to) return ko(Object.assign(new Error("illisible"), { illisible: !0 }));
        ok({ valid_to: new Date(c.valid_to).toISOString(), issuer: (c.issuer || {}).O || "" });
      });
      s.on("error", ko), s.on("timeout", () => {
        s.destroy(), ko(new Error("d\xE9lai d\xE9pass\xE9"));
      });
    });
    async function page(u0, ms) {
      let u = await safeUrl(u0), r, hops = 0, t = Date.now();
      for (; ; ) {
        r = await get(u.href, {}, ms);
        let loc = r.headers.get("location");
        if (r.status < 300 || r.status >= 400 || !loc || ++hops > 5) break;
        u = await safeUrl(new URL(loc, u).href);
      }
      return { r, u, ms: Date.now() - t };
    }
    var HOME = "https://www.221.digital";
    function embeddable(h, href) {
      let same = new URL(href).origin === HOME, csp = /frame-ancestors([^;]*)/i.exec(h.get("content-security-policy") || "");
      if (csp) return csp[1].trim().split(/\s+/).some((x2) => x2 === "*" || x2 === "https:" || x2 === HOME || x2 === "www.221.digital" || x2 === "https://*.221.digital" || x2 === "'self'" && same);
      let x = (h.get("x-frame-options") || "").toUpperCase();
      return !x || x.includes("SAMEORIGIN") && same;
    }
    async function canEmbed(href) {
      try {
        let x = await page(href, 5e3);
        return x.r.body && x.r.body.cancel && x.r.body.cancel().catch(() => {
        }), embeddable(x.r.headers, x.u.href);
      } catch {
        return null;
      }
    }
    var ogImage = (t, u) => {
      let m = /<meta[^>]+(?:property|name)=["'](?:og|twitter):image["'][^>]*>/i.exec(t || ""), c = m && /content=["']([^"']+)/i.exec(m[0]);
      if (!c) return "";
      try {
        let x = new URL(c[1].replace(/&amp;/g, "&"), u);
        return x.protocol === "https:" ? x.href.slice(0, 600) : "";
      } catch {
        return "";
      }
    };
    async function domain(p) {
      if (!p.site_url) return sum([P("site", "Site accessible", "none", "Adresse du site absente")]);
      let data = {}, host = new URL(p.site_url).hostname, a = await part("site", "Site accessible", async () => {
        let x = await page(p.site_url);
        return host = x.u.hostname, data.http = x.r.status, data.ms = x.ms, x.r.ok && /html/.test(x.r.headers.get("content-type") || "") && (data.image = ogImage((await x.r.text().catch(() => "")).slice(0, 2e5), x.u)), x.r.status < 400 || x.r.status === 401 ? "Le site r\xE9pond" : P("site", "Site accessible", "bad", code(x.r.status));
      }, "critical"), [c, g] = await Promise.all([
        part("ssl", "Certificat de s\xE9curit\xE9", async () => {
          let c2;
          try {
            c2 = await cert(host);
          } catch (e) {
            return e.illisible ? P("ssl", "Certificat de s\xE9curit\xE9", "none", "Date d\u2019expiration illisible depuis ce serveur") : P("ssl", "Certificat de s\xE9curit\xE9", "bad", "Certificat invalide ou absent", "critical");
          }
          let days = Math.floor((new Date(c2.valid_to) - Date.now()) / 864e5);
          return Object.assign(data, { ssl_days: days, ssl_until: c2.valid_to, issuer: c2.issuer }), days < 3 ? P("ssl", "Certificat de s\xE9curit\xE9", "bad", `Expire dans ${days} jour(s)`) : days < 10 ? P("ssl", "Certificat de s\xE9curit\xE9", "warn", `Expire dans ${days} jours`) : `Valide encore ${days} jours`;
        }),
        p.manager_url ? part("gestionnaire", "Gestionnaire accessible", async () => {
          let x = await page(p.manager_url);
          return data.embed = embeddable(x.r.headers, x.u.href), x.r.status < 400 || x.r.status === 401 ? "Le gestionnaire r\xE9pond" : P("gestionnaire", "Gestionnaire accessible", "bad", code(x.r.status));
        }, "critical") : null
      ]), v = data.ms == null ? P("vitesse", "Vitesse de r\xE9ponse", "none", "Le site ne r\xE9pond pas") : data.ms > 6e3 ? P("vitesse", "Vitesse de r\xE9ponse", "warn", `${(data.ms / 1e3).toFixed(1).replace(".", ",")} s : lent`) : P("vitesse", "Vitesse de r\xE9ponse", "ok", data.ms + " ms"), i = p.manager_url && data.embed !== void 0 ? P("integration", "Ouverture dans 221 Digital", data.embed ? "ok" : "warn", data.embed ? "Le gestionnaire peut s\u2019ouvrir ici" : "Le site du client refuse encore l\u2019affichage int\xE9gr\xE9") : null;
      return sum([a, c, v, g, i].filter(Boolean), data);
    }
    async function appParts(p) {
      let sig = await D.q("cc_signals", `project_id=eq.${p.id}&order=label&limit=30`), probes = ((p.settings || {}).probes || []).slice(0, 8), a = sig.map((s) => P("f:" + s.key, s.label, s.ok ? "ok" : "bad", s.ok ? "Derni\xE8re utilisation r\xE9ussie" : s.detail, s.ok ? null : "critical")), b = await Promise.all(probes.map((x) => part("page:" + x.id, x.label, async () => {
        let y = await page(x.url, 12e3);
        return y.r.status >= 400 ? P("page:" + x.id, x.label, "bad", code(y.r.status), "critical") : x.expect && !(await y.r.text()).slice(0, 2e6).includes(x.expect) ? P("page:" + x.id, x.label, "bad", "La r\xE9ponse attendue est absente") : "Contr\xF4le r\xE9ussi";
      })));
      return a.concat(b);
    }
    var cache = null;
    async function platform(force) {
      if (!force && cache && Date.now() - cache.t < 6e4) return cache.v;
      let site = D.env("CC_SITE") || "https://www.221.digital", prod = process.env.VERCEL_ENV === "production", now = (/* @__PURE__ */ new Date()).toISOString(), none = (k, l, d) => P(k, l, "none", d), web = (k, l, path, ok) => part(k, l, async () => {
        if (D.env("CC_SITE") === "non") return none(k, l, "Non v\xE9rifi\xE9 hors ligne");
        let x = await page(site + path);
        return x.r.status !== 200 ? P(k, l, "bad", code(x.r.status)) : ok && !ok(await x.r.text()) ? P(k, l, "bad", "R\xE9ponse inattendue") : "R\xE9pond en " + x.ms + " ms";
      }, "critical"), parts = await Promise.all([
        P("serveur", "Serveur central", "ok", "R\xE9pond"),
        part("lecture", "Lecture des donn\xE9es", async () => (await D.q("cc_settings", "select=key&limit=1"), "Lecture r\xE9ussie"), "critical"),
        part("ecriture", "Enregistrement des donn\xE9es", async () => {
          await D.up("cc_settings", { key: "sonde", value: { at: now }, updated_at: now }, "key");
          let r = await D.one("cc_settings", { key: "sonde" });
          return r && r.value.at ? "Enregistrement r\xE9ussi" : P("ecriture", "Enregistrement des donn\xE9es", "bad", "La valeur enregistr\xE9e n\u2019a pas \xE9t\xE9 relue");
        }, "critical"),
        part("coffre", "Coffre des cl\xE9s", async () => {
          let v2 = await D.rpc("cc_vault_put", { p_old: null, p_name: "cc:sonde", p_value: "essai" }), r = await D.rpc("cc_vault_get", { p_id: v2 });
          return await D.rpc("cc_vault_del", { p_id: v2 }), r === "essai" ? "Chiffrement v\xE9rifi\xE9" : P("coffre", "Coffre des cl\xE9s", "bad", "Lecture chiffr\xE9e impossible");
        }, "critical"),
        part("documents", "Stockage des documents", async () => (await D.bucket(), "Disponible")),
        web("site", "Site 221 Digital", "/"),
        web("contenu", "Contenus du site", "/api/content", (t) => /"ok":true/.test(t)),
        web("gestionnaire", "Gestionnaire 221 Digital", "/api/auth/me", (t) => /"configured":true/.test(t)),
        part("taches", "T\xE2ches automatiques", async () => {
          if (!prod) return none("taches", "T\xE2ches automatiques", "Actives en production seulement");
          let [r] = await D.q("cc_runs", "ok=is.true&order=ended_at.desc&limit=1&select=ended_at");
          if (!r) return none("taches", "T\xE2ches automatiques", "Premi\xE8re ex\xE9cution attendue");
          let m = Math.round((Date.now() - new Date(r.ended_at)) / 6e4);
          return m > 16 ? P("taches", "T\xE2ches automatiques", "bad", `Derni\xE8re ex\xE9cution il y a ${m} min`, "critical") : "Derni\xE8re ex\xE9cution il y a " + m + " min";
        }),
        part("emails", "Envoi des e-mails", async () => {
          let m = await D.one("cc_settings", { key: "mail" });
          if (!m || !m.value.vault) return none("emails", "Envoi des e-mails", "Service d\u2019envoi \xE0 connecter");
          let r = await D.q("cc_emails", `created_at=gte.${new Date(Date.now() - 864e5).toISOString()}&status=in.(failed,bounced)&select=id&limit=20`);
          return r.length ? P("emails", "Envoi des e-mails", "warn", r.length + " \xE9chec(s) sur 24 h") : "Service connect\xE9";
        })
      ]), v = sum(parts);
      return cache = { t: Date.now(), v }, v;
    }
    var RUN = { github, database, vercel, domain };
    async function save(project, results) {
      let run = crypto.randomUUID(), rows = results.map(([t, r, ms]) => ({ run_id: run, project_id: project ? project.id : null, target: t, status: r.status, pct: r.pct, detail: r.detail, parts: r.parts, data: r.data, latency: ms }));
      return await D.ins("cc_checks", rows), await X.evaluate(project, rows), rows;
    }
    var failing = (r) => r.parts.filter((x) => x.s === "bad");
    async function checkShop(p) {
      let go = async (t) => {
        let t02 = Date.now(), r;
        try {
          let s = (p.secrets || {})[t] ? await D.rpc("cc_secret_get", { p_project: p.id, p_kind: t }) : null;
          r = await RUN[t](p, s);
        } catch (e) {
          r = sum([P("controle", "Contr\xF4le", "bad", safe(e))]);
        }
        return [t, r, Date.now() - t02];
      }, out = await Promise.all(Object.keys(RUN).map(async (t) => {
        let x = await go(t);
        return failing(x[1]).length && (await new Promise((r) => setTimeout(r, D.env("CC_SITE") === "non" ? 5 : 2500)), x = await go(t)), x;
      })), t0 = Date.now(), [pl, ap] = await Promise.all([platform(), appParts(p).catch((e) => [P("application", "Fonctions du gestionnaire", "bad", safe(e))])]), own = pl.parts.filter((x) => ["serveur", "lecture", "ecriture"].includes(x.k)).map((x) => ({ ...x, k: "p:" + x.k, l: "221 Digital : " + x.l.toLowerCase(), plat: !0 }));
      return out.push(["server", sum([...ap, ...own], { fonctions: ap.length }), Date.now() - t0]), save(p, out);
    }
    async function checkPlatform() {
      let t0 = Date.now(), r = await platform(!0);
      return failing(r).length && D.env("CC_SITE") !== "non" && (await new Promise((x) => setTimeout(x, 2500)), r = await platform(!0)), save(null, [["server", r, Date.now() - t0]]);
    }
    module.exports = { checkShop, checkPlatform, platform, canEmbed, embeddable, ogImage, safeUrl, isPrivate, TARGETS, RUN, sum, P };
  }
});

// lib/centre/rythme.js
var require_rythme = __commonJS({
  "lib/centre/rythme.js"(exports, module) {
    "use strict";
    var J = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], fmt = {};
    function local(ms, tz) {
      let f = fmt[tz] || (fmt[tz] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })), p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])), date = `${p.year}-${p.month}-${p.day}`;
      return { date, min: Number(p.hour) * 60 + Number(p.minute), dow: ((/* @__PURE__ */ new Date(date + "T12:00:00Z")).getUTCDay() + 6) % 7 + 1 };
    }
    function versUTC(s, tz) {
      if (!s) return null;
      let want = Date.parse(s.slice(0, 16) + ":00Z");
      if (isNaN(want)) return null;
      let t = want;
      for (let i = 0; i < 3; i++) {
        let l = local(t, tz), got = Date.parse(l.date + "T00:00:00Z") + l.min * 6e4;
        if (got === want) break;
        t += want - got;
      }
      return new Date(t).toISOString();
    }
    function versLocal(iso, tz) {
      if (!iso) return "";
      let l = local(new Date(iso).getTime(), tz);
      return `${l.date}T${String(Math.floor(l.min / 60)).padStart(2, "0")}:${String(l.min % 60).padStart(2, "0")}`;
    }
    var mins = (h) => {
      let [a, b] = String(h || "").split(":").map(Number);
      return a * 60 + (b || 0);
    }, tzOf = (r) => r && r.tz || "Africa/Dakar", debutJour = (r, startMs, tz) => r.from && r.to && r.from !== r.to ? mins(r.from) : local(startMs, tz).min;
    function ouvert(r, ms, startMs) {
      if (!r) return !0;
      let l = local(ms, tzOf(r)), d = l.dow;
      if (startMs !== void 0 && r.unit !== "hour" && !(r.from && r.to && r.from !== r.to) && (d = local(ms - debutJour(r, startMs, tzOf(r)) * 6e4, tzOf(r)).dow), r.from && r.to && r.from !== r.to) {
        let a = mins(r.from), b = mins(r.to);
        if (a < b ? l.min < a || l.min >= b : l.min < a && l.min >= b) return !1;
        a > b && l.min < b && (d = d === 1 ? 7 : d - 1);
      }
      return !(r.days && r.days.length && r.days.length < 7 && !r.days.includes(d));
    }
    function periode(r, startMs, ms) {
      let n = Math.max(1, Number(r.n) || 1), tz = tzOf(r), a = local(startMs, tz), b = local(ms - debutJour(r, startMs, tz) * 6e4, tz), d = Math.round((Date.parse(b.date) - Date.parse(a.date)) / 864e5);
      if (r.unit === "hour") return Math.floor((ms - startMs) / (n * 36e5));
      if (r.unit === "week") {
        let k = Math.floor((d + a.dow - 1) / 7), w = Math.floor(k / n);
        return r.days && r.days.length ? k % n ? null : w * 10 + b.dow : w * 10;
      }
      if (r.unit === "month") {
        let m = (x) => Number(x.date.slice(0, 4)) * 12 + Number(x.date.slice(5, 7)), k = m(b) - m(a), last = new Date(Date.UTC(Number(b.date.slice(0, 4)), Number(b.date.slice(5, 7)), 0)).getUTCDate();
        return Number(b.date.slice(8)) < Math.min(Number(a.date.slice(8)), last) && k--, Math.floor(k / n);
      }
      return Math.floor(d / n);
    }
    function prochains(m, max = 6, from = Date.now()) {
      let r = m.rule || {}, start = new Date(m.start_at || from).getTime(), end = m.end_at ? new Date(m.end_at).getTime() : 1 / 0, out = [];
      if (m.mode === "now") return [new Date(from).toISOString()];
      if (!["scheduled", "daily", "every_10_days", "recurring"].includes(m.mode)) return out;
      let rr = m.mode === "daily" ? { ...r, unit: "day", n: 1 } : m.mode === "every_10_days" ? { ...r, unit: "day", n: 10 } : r, seen = null, pas = 15 * 6e4;
      for (let t = Math.max(start, from), k = 0; t <= end && out.length < max && k < 12e3; t = Math.floor(t / pas) * pas + pas, k++) {
        if (!ouvert(rr, t, m.mode === "recurring" ? start : void 0)) continue;
        if (m.mode === "scheduled") return [new Date(t).toISOString()];
        let p = periode(rr, start, t);
        if (p === null || p === seen || seen === null && t > start && from > start && ouvert(rr, start, m.mode === "recurring" ? start : void 0) && p === periode(rr, start, from) && t - from > pas) continue;
        seen = p, out.push(new Date(t).toISOString());
        let n = Number(rr.n) || 1;
        t += rr.unit === "month" ? (n * 28 - 2) * 864e5 : rr.unit === "day" ? (n - 1) * 864e5 : rr.unit === "hour" ? n * 36e5 - pas : 0;
      }
      return out;
    }
    var U = { hour: ["heure", "heures"], day: ["jour", "jours"], week: ["semaine", "semaines"], month: ["mois", "mois"] };
    function dire(m) {
      let r = m.rule || {}, n = Number(r.n) || 1, u = U[r.unit] || U.day, t = { now: "Une fois, tout de suite", scheduled: "Une fois, \xE0 la date choisie", recurring: n === 1 ? r.unit === "month" ? "Tous les mois" : r.unit === "week" ? "Toutes les semaines" : r.unit === "hour" ? "Toutes les heures" : "Tous les jours" : `${["week", "hour"].includes(r.unit) ? "Toutes" : "Tous"} les ${n} ${u[1]}`, daily: "Tous les jours", every_10_days: "Tous les 10 jours", each_login: "\xC0 chaque connexion", on_signup: "\xC0 l\u2019ajout d\u2019une boutique", before_due: `${m.days_before} jours avant l\u2019\xE9ch\xE9ance`, overdue: "Chaque jour de retard de paiement", inactive: `Apr\xE8s ${m.days_before} jours sans connexion`, incident: "Pendant un incident technique" }[m.mode] || "";
      return m.mode === "recurring" && n === 1 && ["day", "week"].includes(r.unit || "day") && r.days && r.days.length && r.days.length < 5 && r.days.join() !== "6,7" ? t = "Chaque " + r.days.map((d) => J[d]).join(", ").replace(/, ([^,]*)$/, " et $1") : r.days && r.days.length && r.days.length < 7 && (t += r.days.join() === "1,2,3,4,5" ? ", en semaine" : r.days.join() === "6,7" ? ", le week-end" : r.days.length > 4 ? ", sauf le " + [1, 2, 3, 4, 5, 6, 7].filter((d) => !r.days.includes(d)).map((d) => J[d]).join(" et le ") : ", " + r.days.map((d) => J[d]).join(", ")), r.from && r.to && r.from !== r.to && (t += `, de ${r.from} \xE0 ${r.to}`), t;
    }
    var TZ = { "Africa/Dakar": "Dakar (GMT)", "Africa/Abidjan": "Abidjan (GMT)", "Africa/Casablanca": "Casablanca", "Africa/Douala": "Douala, Libreville", "Europe/Paris": "Paris, Bruxelles", "America/Montreal": "Montr\xE9al", "America/New_York": "New York" };
    function suivant(r, startIso, apres) {
      let start = Date.parse(startIso);
      if (isNaN(start)) return null;
      let n = Math.max(1, Number((r || {}).n) || 1), tz = tzOf(r), hors = r && r.unit === "week" && (r.days || []).length && !r.days.includes(local(start, tz).dow);
      if (start > apres && !hors) return new Date(start).toISOString();
      if (!r || !r.unit) return null;
      if (r.unit === "hour") return new Date(start + (Math.floor((apres - start) / (n * 36e5)) + 1) * n * 36e5).toISOString();
      let a = local(start, tz), h = versLocal(startIso, tz).slice(11, 16), D0 = Date.parse(a.date), pas = r.unit === "year" ? 12 * n : n, m0 = Number(a.date.slice(0, 4)) * 12 + Number(a.date.slice(5, 7)) - 1, j0 = Number(a.date.slice(8)), jours = (r.days || []).length ? r.days : [a.dow];
      if (["month", "year"].includes(r.unit)) {
        let b = local(apres, tz).date, m1 = Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - 1;
        for (let k = Math.max(0, Math.floor((m1 - m0) / pas)); k < 1200; k++) {
          let m = m0 + k * pas, y = Math.floor(m / 12), mo = m % 12, der = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), t = versUTC(`${y}-${String(mo + 1).padStart(2, "0")}-${String(Math.min(j0, der)).padStart(2, "0")}T${h}`, tz);
          if (Date.parse(t) > apres) return t;
        }
        return null;
      }
      for (let d = Math.max(0, Math.round((Date.parse(local(apres, tz).date) - D0) / 864e5)), fin = d + n * 7 + 8; d <= fin + n; d++) {
        let date = new Date(D0 + d * 864e5).toISOString().slice(0, 10), dow = ((/* @__PURE__ */ new Date(date + "T12:00:00Z")).getUTCDay() + 6) % 7 + 1;
        if (r.unit === "week" ? Math.floor((d + a.dow - 1) / 7) % n || !jours.includes(dow) : d % n) continue;
        let t = versUTC(date + "T" + h, tz);
        if (Date.parse(t) > apres && Date.parse(t) >= start) return t;
      }
      return null;
    }
    module.exports = { suivant, local, versUTC, versLocal, ouvert, periode, prochains, dire, TZ, J, mins };
  }
});

// lib/centre/messages.js
var require_messages = __commonJS({
  "lib/centre/messages.js"(exports, module) {
    "use strict";
    var D = require_db(), R = require_rythme(), day = (d) => new Date(d).toISOString().slice(0, 10), DAY = 864e5, PH = "D\xC9SACTIVER LE VERROUILLAGE", health = (s) => {
      let v = Object.values(s.health || {}).map((c) => c.pct).filter((x) => x != null);
      return v.length ? Math.min(...v) : null;
    };
    function matches(m, s) {
      if (m.targets) return m.targets.includes(s.id);
      if (m.project_id) return m.project_id === s.id;
      let f = m.filters;
      return f ? (!f.status || !f.status.length ? s.status === "active" : f.status.includes(s.status)) && (!f.sub_status || !f.sub_status.length || f.sub_status.includes(s.sub_status)) && (!f.plan || s.plan === f.plan) && (!f.period || s.period === f.period) && (!f.health || health(s) != null && health(s) < 100) : s.status === "active";
    }
    function occurrence(m, shop, session, now = Date.now()) {
      let rule = m.rule || {}, today = R.local(now, rule.tz || "Africa/Dakar").date, start = new Date(m.start_at).getTime();
      if (!m.active || m.deleted_at || !matches(m, shop) || start > now || m.end_at && new Date(m.end_at).getTime() < now || !R.ouvert(rule, now, m.mode === "recurring" ? start : void 0) || (m.design || {}).cdfin === "masquer" && m.countdown_to && new Date(m.countdown_to).getTime() <= now || (m.stop_when_paid || m.lock === "paid") && !["retard", "attente"].includes(shop.sub_status)) return null;
      switch (m.mode) {
        case "now":
        case "scheduled":
          return "unique";
        case "recurring": {
          let k = R.periode(rule, start, now);
          return k === null ? null : "p:" + k;
        }
        case "inactive": {
          let last = shop.last_login || shop.created_at;
          return now - new Date(last).getTime() >= m.days_before * DAY ? "i:" + day(last) : null;
        }
        case "incident":
          return shop.open_incidents > 0 ? "n:" + today : null;
        case "daily":
          return "j:" + today;
        case "every_10_days":
          return "d:" + Math.floor((Date.parse(today) - Date.parse(day(start))) / (10 * DAY));
        case "each_login":
          return session ? "s:" + session : null;
        case "on_signup":
          return new Date(shop.created_at).getTime() >= start ? "inscription" : null;
        case "before_due": {
          if (!shop.next_due || !["paye", "attente"].includes(shop.sub_status)) return null;
          let left = (Date.parse(shop.next_due) - Date.parse(today)) / DAY;
          return left >= 0 && left <= m.days_before ? "e:" + shop.next_due : null;
        }
        case "overdue":
          return shop.sub_status === "retard" ? "r:" + shop.next_due + ":" + today : null;
      }
      return null;
    }
    var fill = (t, s) => String(t || "").replace(/\{\{\s*(boutique|proprietaire|echeance|montant|formule)\s*\}\}/g, (_, k) => ({ boutique: s.name, proprietaire: s.owner_name || s.name, echeance: s.next_due ? (/* @__PURE__ */ new Date(s.next_due + "T12:00:00Z")).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "date \xE0 confirmer", montant: Number(s.price_xof).toLocaleString("fr-FR").replace(/\u202f/g, " ") + " F CFA", formule: s.plan || "" })[k]), active = () => D.q("cc_messages", `active=is.true&deleted_at=is.null&start_at=lte.${(/* @__PURE__ */ new Date()).toISOString()}&order=created_at.desc&limit=500`);
    async function globalLock() {
      let r = await D.one("cc_settings", { key: "lock" }), l = r && r.value;
      return l && l.active && !(l.until && new Date(l.until) <= /* @__PURE__ */ new Date()) ? l : null;
    }
    var compteur = (m, s) => (m.design || {}).cdsrc === "echeance" ? s.next_due ? s.next_due + "T23:59:59Z" : null : m.countdown_to;
    async function sync(shop, session) {
      let [ms, lock] = await Promise.all([active(), globalLock()]), due = ms.map((m) => ({ m, o: occurrence(m, shop, session) })).filter((x) => x.o), out = [];
      if (due.length) {
        await D.ins("cc_deliveries", due.map((x) => ({ message_id: x.m.id, project_id: shop.id, occurrence: x.o })), "message_id,project_id,occurrence");
        let rows = await D.q("cc_deliveries", `project_id=eq.${shop.id}&message_id=in.(${due.map((x) => x.m.id).join(",")})&dismissed_at=is.null&select=id,message_id,occurrence,created_at,shown_at`);
        out = due.map((x) => {
          let r = rows.find((d) => d.message_id === x.m.id && d.occurrence === x.o);
          return r && { id: r.id, title: fill(x.m.title, shop), body: fill(x.m.body, shop), kind: x.m.kind, design: x.m.design, html: fill(x.m.html, { ...shop, name: esc(shop.name), owner_name: esc(shop.owner_name), plan: esc(shop.plan) }), css: x.m.css, lock: x.m.lock, countdown_to: compteur(x.m, shop), at: r.created_at, seen: !!r.shown_at };
        }).filter(Boolean);
      }
      return lock && out.unshift({ id: "verrou", title: fill(lock.title, shop), body: fill(lock.body, shop), kind: "maintenance", design: { ...lock.design || {}, format: "grand", position: "plein" }, html: "", css: "", lock: "manual", countdown_to: lock.until || null, at: lock.since, seen: !0 }), out;
    }
    var esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
    async function dispatch() {
      let [ms, shops] = await Promise.all([active(), D.q("cc_shops", "status=in.(active,suspended)&select=id,name,status,sub_status,plan,period,next_due,created_at,health,last_login,open_incidents&limit=2000")]), rows = [];
      for (let m of ms) for (let s of shops) {
        let o = occurrence(m, s, null);
        o && rows.push({ message_id: m.id, project_id: s.id, occurrence: o });
      }
      let n = 0;
      for (let i = 0; i < rows.length; i += 500) n += (await D.ins("cc_deliveries", rows.slice(i, i + 500), "message_id,project_id,occurrence")).length;
      return n;
    }
    async function ack(shopId, ids, dismiss, read) {
      let ok = [].concat(ids || []).filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 50);
      if (!ok.length) return;
      let now = (/* @__PURE__ */ new Date()).toISOString(), w = (l) => `project_id=eq.${shopId}&id=in.(${l.join(",")})`;
      if (await D.upd("cc_deliveries", w(ok) + "&shown_at=is.null", { shown_at: now, shown_count: 1 }), !dismiss) return;
      let rows = await D.q("cc_deliveries", w(ok) + "&select=id,cc_messages(lock)"), free = rows.filter((r) => {
        let l = r.cc_messages.lock;
        return l === "none" || l === "ack" && read === !0;
      }).map((r) => r.id);
      if (free.length && await D.upd("cc_deliveries", w(free), { dismissed_at: now }), free.length < rows.length) throw D.fail(403, "Ce message reste affich\xE9 tant que la condition n\u2019est pas remplie.", "locked");
    }
    module.exports = { occurrence, matches, sync, ack, dispatch, globalLock, fill, PH };
  }
});

// lib/centre/mail.js
var require_mail = __commonJS({
  "lib/centre/mail.js"(exports, module) {
    "use strict";
    var D = require_db(), API = () => D.env("CC_MAIL_API") || "https://api.resend.com", conf = async () => {
      let m = await D.one("cc_settings", { key: "mail" });
      return m && m.value || {};
    };
    async function key(c) {
      return c.vault ? D.rpc("cc_vault_get", { p_id: c.vault }) : null;
    }
    var why = (s, j) => s === 401 || s === 403 ? /verify|testing emails|domain/i.test(j.message || "") ? "Adresse d\u2019envoi non autoris\xE9e : v\xE9rifiez votre domaine chez le fournisseur" : "Cl\xE9 du service d\u2019envoi refus\xE9e" : s === 422 ? "Adresse refus\xE9e par le fournisseur" : s === 429 ? "Limite d\u2019envoi atteinte" : "Le fournisseur a r\xE9pondu " + s;
    async function process2(limit = 20) {
      let c = await conf(), k = await key(c);
      if (!k) return { connected: !1 };
      let out = { connected: !0, sent: 0, failed: 0, checked: 0 };
      await D.upd("cc_emails", `status=eq.queued&created_at=lt.${new Date(Date.now() - 7 * 864e5).toISOString()}`, { status: "failed", error: "Non envoy\xE9 : rest\xE9 plus de sept jours en attente" });
      for (let m of await D.rpc("cc_email_claim", { p_limit: limit })) {
        let err = "", id = null, dead = !1;
        try {
          let r = await fetch(API() + "/emails", { method: "POST", headers: { Authorization: "Bearer " + k, "Content-Type": "application/json", "Idempotency-Key": m.id }, body: JSON.stringify({ from: c.from, to: [m.recipient], subject: m.subject, text: m.body }), signal: AbortSignal.timeout(1e4) }), j = await r.json().catch(() => ({}));
          r.ok && j.id ? id = j.id : (err = why(r.status, j), dead = [401, 403, 422].includes(r.status));
        } catch {
          err = "Service d\u2019envoi injoignable";
        }
        id ? (await D.upd("cc_emails", { id: m.id }, { status: "sent", provider_id: id, sent_at: (/* @__PURE__ */ new Date()).toISOString(), error: "" }), out.sent++) : (await D.upd("cc_emails", { id: m.id }, { status: dead || m.attempts >= 6 ? "failed" : "queued", error: err }), out.failed++);
      }
      let ago = (min) => new Date(Date.now() - min * 6e4).toISOString(), wait = await D.q("cc_emails", `status=eq.sent&provider_id=not.is.null&sent_at=gte.${ago(4320)}&or=(checked_at.is.null,checked_at.lt.${ago(2)})&order=checked_at.asc.nullsfirst&limit=15`);
      for (let m of wait)
        if (!m.provider_id.startsWith("base:"))
          try {
            let r = await fetch(API() + "/emails/" + D.e(m.provider_id), { headers: { Authorization: "Bearer " + k }, signal: AbortSignal.timeout(8e3) }), e = r.ok ? (await r.json()).last_event : null, now = (/* @__PURE__ */ new Date()).toISOString(), p = { checked_at: now };
            ["delivered", "opened", "clicked"].includes(e) && Object.assign(p, { status: "delivered", delivered_at: now }), ["bounced", "complained", "suppressed"].includes(e) && Object.assign(p, { status: "bounced", error: e === "complained" ? "Signal\xE9 comme ind\xE9sirable" : "Refus\xE9 par la messagerie du destinataire" }), e === "failed" && Object.assign(p, { status: "failed", error: "\xC9chec chez le fournisseur" }), await D.upd("cc_emails", { id: m.id }, p), out.checked++;
          } catch {
          }
      return out;
    }
    module.exports = { process: process2, conf, key };
  }
});

// lib/centre/backup.js
var require_backup = __commonJS({
  "lib/centre/backup.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), D = require_db(), T = [["cc_projects", "id", ["access_hash", "access_vault"]], ["cc_payments", "id"], ["cc_templates", "id"], ["cc_messages", "id"], ["cc_notes", "id"], ["cc_comments", "id"], ["cc_requests", "id"], ["cc_maintenance", "id"], ["cc_recipients", "id"], ["cc_accounts", "id", ["vault_id", "hint"]], ["cc_reminders", "id"], ["cc_registrars", "id"], ["cc_domains", "id"], ["cc_covers", "project_id"], ["cc_images", "id"], ["cc_settings", "key"], ["cc_incidents", "id", [], "&limit=2000&order=opened_at.desc"]], HIDE = ["first", "mail", "sonde"];
    async function build() {
      let data = {}, counts = {};
      for (let [t, , drop, x] of T) {
        let r = await D.q(t, "select=*" + (x || "&limit=20000"));
        t === "cc_settings" && (r = r.filter((s2) => !HIDE.includes(s2.key))), drop && (r = r.map((o) => {
          o = { ...o };
          for (let k of drop) delete o[k];
          return o;
        })), data[t] = r, counts[t] = r.length;
      }
      let s = JSON.stringify(data);
      return { data, counts, size: Buffer.byteLength(s), sha: crypto.createHash("sha256").update(s).digest("hex") };
    }
    async function make(kind) {
      let b = await build(), [r] = await D.ins("cc_backups", { kind, ...b }), old = await D.q("cc_backups", "kind=eq.auto&order=created_at.desc&offset=14&limit=50&select=id");
      for (let o of old) await D.del("cc_backups", { id: o.id });
      return { id: r.id, created_at: r.created_at, counts: b.counts, size: b.size };
    }
    async function daily() {
      let [l] = await D.q("cc_backups", "order=created_at.desc&limit=1&select=created_at");
      return l && Date.now() - new Date(l.created_at) < 23.5 * 36e5 ? 0 : (await make("auto"), 1);
    }
    async function restore(b) {
      let out = {};
      for (let [t, key] of T) {
        let rows = (b.data || {})[t] || [], n = 0;
        if (t !== "cc_settings") {
          for (let i = 0; i < rows.length; i += 200) n += (await D.ins(t, rows.slice(i, i + 200), key)).length;
          n && (out[t] = n);
        }
      }
      return out;
    }
    module.exports = { make, daily, restore };
  }
});

// lib/centre/activite.js
var require_activite = __commonJS({
  "lib/centre/activite.js"(exports, module) {
    "use strict";
    var D = require_db(), KINDS = ["ajout", "modification", "suppression", "autre"], VALEURS = ["nom", "name", "title", "titre", "prix", "price", "stock", "quantity", "quantite", "statut", "status", "categorie", "category", "promo", "discount", "actif", "active", "published", "reference", "sku"], PRIVE = /client|customer|user|utilisateur|commande|order|paiement|payment|message|reservation|facture|livraison/i, net = (o) => {
      if (!o || typeof o != "object" || Array.isArray(o)) return null;
      let r = {};
      for (let [k, v] of Object.entries(o).slice(0, 40)) VALEURS.includes(k) && ["string", "number", "boolean"].includes(typeof v) && (r[k] = typeof v == "string" ? v.slice(0, 160) : v);
      return Object.keys(r).length ? r : null;
    };
    function propre(x, detail) {
      let object = String(x.object || "").toLowerCase().slice(0, 60), prive = PRIVE.test(object);
      return { kind: KINDS.includes(x.kind) ? x.kind : "autre", object, item: detail && !prive ? String(x.item || "").slice(0, 200) : "", before: detail && !prive ? net(x.before) : null, after: detail && !prive ? net(x.after) : null, ok: x.ok !== !1, code: Number.isInteger(x.code) ? Math.max(0, Math.min(599, x.code)) : null, page: String(x.page || "").split(/[?#]/)[0].slice(0, 200), ...x.at && Math.abs(Date.now() - new Date(x.at)) < 864e5 ? { created_at: new Date(Math.min(Date.now(), new Date(x.at))).toISOString() } : { created_at: (/* @__PURE__ */ new Date()).toISOString() } };
    }
    async function noter(base, list) {
      let rows = (list || []).map((x) => ({ project_id: null, session_id: null, before: null, after: null, ok: !0, code: null, page: "", object: "", ...base, ...x, item: String(x.item || "").slice(0, 200) }));
      return rows.length && await D.ins("cc_actions", rows), rows.length;
    }
    module.exports = { noter, propre, KINDS, net };
  }
});

// lib/centre/limites.js
var require_limites = __commonJS({
  "lib/centre/limites.js"(exports, module) {
    "use strict";
    var FOURNISSEURS = {
      supabase: { nom: "Supabase", plans: { free: "Free", pro: "Pro", team: "Team", enterprise: "Enterprise" }, suivant: { free: "Pro" }, minutes: 15, cle: "Jeton d\u2019acc\xE8s personnel", forme: "sbp_\u2026", creer: "https://supabase.com/dashboard/account/tokens", usage: "https://supabase.com/dashboard/org/_/usage", aide: "Un seul jeton couvre toutes vos organisations et tous leurs projets." },
      neon: { nom: "Neon", plans: { free: "Free", launch: "Launch", scale: "Scale" }, suivant: { free: "Launch", launch: "Scale" }, minutes: 15, cle: "Cl\xE9 d\u2019API", forme: "napi_\u2026", creer: "https://console.neon.tech/app/settings/api-keys", usage: "https://console.neon.tech/app/billing", aide: "Une cl\xE9 personnelle couvre toutes vos organisations. Une cl\xE9 d\u2019organisation n\u2019en couvre qu\u2019une." },
      vercel: { nom: "Vercel", plans: { hobby: "Hobby", pro: "Pro", enterprise: "Enterprise" }, suivant: { hobby: "Pro" }, minutes: 15, cle: "Jeton d\u2019acc\xE8s", forme: "vcp_\u2026", creer: "https://vercel.com/account/settings/tokens", usage: "https://vercel.com/dashboard/usage", aide: "Choisissez l\u2019\xE9quipe concern\xE9e et une dur\xE9e longue au moment de cr\xE9er le jeton." },
      github: { nom: "GitHub", plans: { free: "Free", pro: "Pro", team: "Team", enterprise: "Enterprise" }, suivant: { free: "Pro" }, minutes: 30, cle: "Jeton d\u2019acc\xE8s", forme: "github_pat_\u2026", creer: "https://github.com/settings/personal-access-tokens/new", usage: "https://github.com/settings/billing/usage", aide: "Jeton \xE0 acc\xE8s limit\xE9, lecture seule : \xAB Metadata \xBB pour les d\xE9p\xF4ts, \xAB Plan \xBB pour les minutes d\u2019automatisation." },
      resend: { nom: "Resend", plans: { free: "Free", pro: "Pro", scale: "Scale" }, suivant: { free: "Pro", pro: "Scale" }, minutes: 15, cle: "Cl\xE9 d\u2019API", forme: "re_\u2026", creer: "https://resend.com/api-keys", usage: "https://resend.com/settings/usage", aide: "La cl\xE9 d\xE9j\xE0 donn\xE9e pour les alertes e-mail est reprise automatiquement." },
      blob: { nom: "Vercel Blob", plans: { hobby: "Hobby", pro: "Pro" }, suivant: { hobby: "Pro" }, minutes: 720, cle: "Jeton du stockage", forme: "vercel_blob_rw_\u2026", creer: "https://vercel.com/dashboard/stores", usage: "https://vercel.com/dashboard/stores", aide: "Mesur\xE9 deux fois par jour : chaque lecture de la liste compte dans vos op\xE9rations." },
      autre: { nom: "Autre service", plans: {}, suivant: {}, minutes: 0, cle: "", forme: "", creer: "", usage: "", aide: "Pour un abonnement sans API : vous saisissez la limite et la consommation, avec leur date." }
    }, MESURES = {
      supabase: { base: ["Base de donn\xE9es", "o", { free: 500 * 1e6, pro: 8 * 1e9, team: 8 * 1e9 }], fichiers: ["Fichiers", "o", { free: 1e9, pro: 100 * 1e9, team: 100 * 1e9 }], sortie: ["Trafic sortant", "o", { free: 5 * 1e9, pro: 250 * 1e9, team: 250 * 1e9 }], cache: ["Trafic sortant en cache", "o", { free: 5 * 1e9, pro: 250 * 1e9, team: 250 * 1e9 }], comptes: ["Utilisateurs actifs du mois", "n", { free: 5e4, pro: 1e5, team: 1e5 }], fonctions: ["Appels de fonctions", "n", { free: 5e5, pro: 2e6, team: 2e6 }], projets: ["Projets actifs", "n", { free: 2 }] },
      neon: { calcul: ["Heures de calcul", "h", { free: 100 }], stockage: ["Stockage", "o", { free: 1073741824 }], sortie: ["Trafic sortant", "o", { free: 5 * 1e9, launch: 500 * 1e9, scale: 500 * 1e9 }], branches: ["Branches", "n", { free: 10, launch: 10, scale: 25 }], total: ["Stockage total du compte", "o", { free: 20 * 1e9 }], projets: ["Projets", "n", { free: 100, launch: 100, scale: 1e3 }] },
      vercel: { deploiements: ["D\xE9ploiements sur 24 h", "n", { hobby: 100, pro: 6e3 }], build: ["Temps de construction ce mois", "h", { hobby: 100 }], projets: ["Projets", "n", { hobby: 200 }], transfert: ["Transfert rapide", "o", { hobby: 100 * 1e9, pro: 1e3 * 1e9 }, 1], requetes: ["Requ\xEAtes", "n", { hobby: 1e6, pro: 1e7 }, 1], appels: ["Appels de fonctions", "n", { hobby: 1e6 }, 1], cpu: ["Processeur actif", "h", { hobby: 4 }, 1], blob: ["Fichiers Blob", "o", { hobby: 1e9 }] },
      github: { actions: ["Minutes d\u2019automatisation", "min", { free: 2e3, pro: 3e3, team: 3e3, enterprise: 5e4 }], api: ["Requ\xEAtes \xE0 l\u2019API sur 1 h", "n", {}], taille: ["Taille du d\xE9p\xF4t", "o", {}], prives: ["D\xE9p\xF4ts priv\xE9s", "n", {}] },
      resend: { jour: ["E-mails du jour", "n", { free: 100 }], mois: ["E-mails du mois", "n", { free: 3e3 }], contacts: ["Contacts", "n", {}], domaines: ["Domaines", "n", {}] },
      blob: { fichiers: ["Stockage", "o", { hobby: 1e9 }], nombre: ["Fichiers", "n", {}], operations: ["Op\xE9rations avanc\xE9es", "n", { hobby: 2e3 }, 1], transfert: ["Transfert", "o", { hobby: 10 * 1e9 }, 1] },
      autre: { conso: ["Consommation", "n", {}, 1] }
    }, pct = (m) => m && m.used != null && m.limit > 0 ? Math.round(m.used / m.limit * 1e3) / 10 : null, SEUILS = { warn: 75, crit: 90 };
    function rythme(m, t = Date.now()) {
      if (!m || !m.start || !m.reset || !(m.limit > 0) || m.used == null) return null;
      let a = Date.parse(m.start), b = Date.parse(m.reset);
      if (!(b > a) || t >= b) return null;
      let p = (t - a) / (b - a);
      if (p < 0.1 || t - a < 864e5) return null;
      let fin = m.used / p, jours = m.used > 0 ? (m.limit - m.used) / (m.used / ((t - a) / 864e5)) : 1 / 0;
      return { pct: Math.round(fin / m.limit * 100), depasse: fin > m.limit, jours: Math.max(0, Math.floor(jours)) };
    }
    function niveau(m, s = SEUILS, t) {
      let p = pct(m);
      if (p == null) return "none";
      if (p >= s.crit) return "crit";
      let r = rythme(m, t);
      return p >= s.warn || r && r.depasse ? "warn" : "ok";
    }
    var RANG = { none: 0, ok: 1, warn: 2, crit: 3 }, pire = (l) => l.reduce((a, b) => RANG[b] > RANG[a] ? b : a, "none");
    function tension(res, s = SEUILS) {
      let x = null;
      for (let r of res) for (let m of r.metrics || []) {
        let p = pct(m);
        p != null && (!x || RANG[niveau(m, s)] > RANG[x.niveau] || niveau(m, s) === x.niveau && p > x.pct) && (x = { pct: p, niveau: niveau(m, s), m, r });
      }
      return x;
    }
    function octets(n) {
      if (n == null) return "\u2014";
      let u = ["o", "Ko", "Mo", "Go", "To"], i = 0;
      for (n = Number(n); n >= 1e3 && i < 4; )
        n /= 1e3, i++;
      return n.toLocaleString("fr-FR", { maximumFractionDigits: n < 10 && i ? 2 : n < 100 && i ? 1 : 0 }) + " " + u[i];
    }
    var valeur = (v, u) => v == null ? "\u2014" : u === "o" ? octets(v) : u === "h" ? Number(v).toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 2 : 1 }) + " h" : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + (u === "min" ? " min" : "");
    function conseil(acc, m, s = SEUILS) {
      let F = FOURNISSEURS[acc.provider], n = niveau(m, s), p = pct(m), r = rythme(m), sup = F.suivant[acc.plan];
      if (!["warn", "crit"].includes(n)) return "";
      let quand = m.reset ? " avant le " + new Date(m.reset).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ") : "", agir = sup ? `Passez \xE0 la formule ${sup}` : "Augmentez la limite", alleger = { base: "supprimez les donn\xE9es inutiles", fichiers: "supprimez les fichiers inutiles", stockage: "supprimez les donn\xE9es inutiles", nombre: "supprimez les fichiers inutiles" }[m.k];
      return p >= 100 ? `Limite atteinte. ${agir}${alleger ? " ou " + alleger : quand ? " ou attendez le renouvellement" : ""}.` : r && r.depasse && p < s.crit ? `\xC0 ce rythme, la limite est atteinte dans ${r.jours} jour${r.jours > 1 ? "s" : ""}. ${agir}${quand}.` : `${agir}${alleger ? " ou " + alleger : ""}${quand}.`;
    }
    module.exports = { FOURNISSEURS, MESURES, SEUILS, pct, rythme, niveau, pire, RANG, tension, octets, valeur, conseil };
  }
});

// vide:@vercel/blob
var require_blob = __commonJS({
  "vide:@vercel/blob"(exports, module) {
    module.exports = {};
  }
});

// lib/store.js
var require_store = __commonJS({
  "lib/store.js"(exports, module) {
    "use strict";
    var fs = __require("node:fs"), path = __require("node:path"), crypto = __require("node:crypto"), Conflict = class extends Error {
      constructor() {
        super("conflict"), this.code = "conflict";
      }
    };
    function localImpl(dir) {
      let file = (p) => path.join(dir, p.replace(/\.\./g, "_")), etagOf = (buf) => '"' + crypto.createHash("sha1").update(buf).digest("hex").slice(0, 20) + '"';
      return {
        kind: "local",
        async get(p) {
          try {
            let b = fs.readFileSync(file(p));
            return { buf: b, etag: etagOf(b), size: b.length, uploadedAt: fs.statSync(file(p)).mtime };
          } catch (e) {
            if (e.code === "ENOENT") return null;
            throw e;
          }
        },
        async put(p, buf, { ifMatch, contentType } = {}) {
          let f = file(p);
          fs.mkdirSync(path.dirname(f), { recursive: !0 });
          let cur = fs.existsSync(f) ? etagOf(fs.readFileSync(f)) : null;
          if (ifMatch != null && ifMatch !== cur) throw new Conflict();
          if (ifMatch === null && cur) throw new Conflict();
          return fs.writeFileSync(f + ".tmp", buf), fs.renameSync(f + ".tmp", f), { etag: etagOf(buf) };
        },
        async del(p) {
          try {
            fs.unlinkSync(file(p));
          } catch {
          }
        },
        async list(prefix) {
          let out = [], root = file(prefix.replace(/\/$/, "")), walk = (d, rel) => {
            if (fs.existsSync(d))
              for (let n of fs.readdirSync(d)) {
                let f = path.join(d, n), st = fs.statSync(f);
                st.isDirectory() ? walk(f, rel + n + "/") : n.endsWith(".tmp") || out.push({ pathname: rel + n, size: st.size, uploadedAt: st.mtime });
              }
          };
          return walk(root, prefix.endsWith("/") ? prefix : prefix + "/"), out;
        }
      };
    }
    var tag = (buf) => '"' + __require("node:crypto").createHash("sha1").update(buf).digest("hex").slice(0, 24) + '"';
    function blobImpl() {
      let blob = require_blob(), streamToBuf = async (s) => {
        let chunks = [];
        for await (let c of s) chunks.push(Buffer.from(c));
        return Buffer.concat(chunks);
      };
      return {
        kind: "blob",
        async get(p) {
          let r = await blob.get(p, { access: "private", useCache: !1 });
          if (!r || r.statusCode !== 200) return null;
          let buf = await streamToBuf(r.stream);
          return { buf, etag: tag(buf), size: r.blob.size, uploadedAt: r.blob.uploadedAt, contentType: r.blob.contentType };
        },
        async put(p, buf, { ifMatch, contentType } = {}) {
          let opt = { access: "private", addRandomSuffix: !1, allowOverwrite: ifMatch !== null, contentType: contentType || "application/octet-stream", cacheControlMaxAge: 60 };
          if (typeof ifMatch == "string") {
            let cur = await this.get(p);
            if (!cur || cur.etag !== ifMatch) throw new Conflict();
          }
          try {
            return await blob.put(p, buf, opt), { etag: tag(buf) };
          } catch (e) {
            throw e && (e.name === "BlobPreconditionFailedError" || /precondition/i.test(e.message || "") || /already exists/i.test(e.message || "")) ? new Conflict() : e;
          }
        },
        async del(p) {
          try {
            await blob.del(p);
          } catch {
          }
        },
        async list(prefix) {
          let out = [], cursor;
          do {
            let r = await blob.list({ prefix, cursor, limit: 1e3 });
            for (let b of r.blobs) out.push({ pathname: b.pathname, size: b.size, uploadedAt: b.uploadedAt });
            cursor = r.hasMore ? r.cursor : null;
          } while (cursor);
          return out;
        }
      };
    }
    var impl = null;
    function store() {
      return impl || (impl = process.env.LOCAL_STORE_DIR ? localImpl(process.env.LOCAL_STORE_DIR) : blobImpl(), impl);
    }
    async function getJSON(p) {
      let r = await store().get(p);
      if (!r) return null;
      try {
        return { data: JSON.parse(r.buf.toString("utf8")), etag: r.etag };
      } catch {
        let err = new Error("JSON illisible : " + p);
        throw err.code = "corrupt", err;
      }
    }
    async function putJSON(p, obj, ifMatch) {
      return store().put(p, Buffer.from(JSON.stringify(obj)), { ifMatch, contentType: "application/json" });
    }
    async function updateJSON(p, fn, fallback, tries = 6) {
      for (let i = 0; i < tries; i++) {
        let cur = await getJSON(p), next = fn(cur ? cur.data : JSON.parse(JSON.stringify(fallback)));
        try {
          return await putJSON(p, next, cur ? cur.etag : null), next;
        } catch (e) {
          if (e.code !== "conflict") throw e;
          await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
        }
      }
      let err = new Error("Trop de modifications simultan\xE9es, r\xE9essayez.");
      throw err.code = "busy", err;
    }
    function apres(p) {
      let c = globalThis[Symbol.for("@vercel/request-context")], x = c && c.get && c.get();
      return x && x.waitUntil ? (x.waitUntil(p), Promise.resolve()) : p;
    }
    module.exports = { apres, store, getJSON, putJSON, updateJSON, Conflict };
  }
});

// lib/centre/quotas.js
var require_quotas = __commonJS({
  "lib/centre/quotas.js"(exports, module) {
    "use strict";
    var D = require_db(), X = require_alerts(), L = require_limites(), { fail } = D, now = () => (/* @__PURE__ */ new Date()).toISOString(), JOUR = 864e5, API = { supabase: "https://api.supabase.com", neon: "https://console.neon.tech/api/v2", vercel: "https://api.vercel.com", github: "https://api.github.com", resend: "https://api.resend.com", blob: "https://blob.vercel-storage.com" }, base = (p) => D.env("CC_API_" + p.toUpperCase()) || API[p], non = (m, code) => Object.assign(new Error(m), { lisible: !0, code });
    async function lire(p, tok, path, { body, texte } = {}) {
      let r;
      try {
        r = await fetch(base(p) + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + tok, Accept: "application/json", "User-Agent": "221-digital-centre", ...body ? { "Content-Type": "application/json" } : {} }, body: body ? JSON.stringify(body) : void 0, redirect: "error", signal: AbortSignal.timeout(12e3) });
      } catch (e) {
        throw non(e.name === "TimeoutError" ? "Le service met trop de temps \xE0 r\xE9pondre" : "Service injoignable", 0);
      }
      if ([400, 403].includes(r.status)) {
        let t = (await r.text().catch(() => "")).slice(0, 500);
        if (/api key is invalid|invalid ?token|invalid api key/i.test(t)) throw non("Cl\xE9 refus\xE9e ou expir\xE9e", 401);
      }
      if (!r.ok) throw non(r.status === 401 ? "Cl\xE9 refus\xE9e ou expir\xE9e" : r.status === 403 ? "Cette cl\xE9 n\u2019a pas le droit de lire cette information" : r.status === 404 ? "Information introuvable" : r.status === 429 ? "Trop de demandes : nouvel essai au prochain passage" : "Le service a r\xE9pondu " + r.status, r.status);
      if (texte) return r.text();
      try {
        return await r.json();
      } catch {
        throw non("R\xE9ponse illisible", r.status);
      }
    }
    var essai = (p) => p.then((v) => ({ v }), (e) => {
      if (e.code === 401) throw e;
      return { e: e.lisible ? e.message : "Lecture impossible" };
    }), debutMois = () => {
      let d = /* @__PURE__ */ new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
    }, finMois = () => {
      let d = /* @__PURE__ */ new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
    }, mes = (prov, plan, k, used, o = {}) => {
      let [l, u, lim] = L.MESURES[prov][k];
      return { k, l, u, used: used == null || !Number.isFinite(Number(used)) ? null : Number(used), limit: o.limit !== void 0 ? o.limit : lim[plan] || null, ...o.start ? { start: o.start } : {}, ...o.reset ? { reset: o.reset } : {}, ...o.note ? { note: o.note } : {}, ...o.src ? { src: o.src } : {} };
    };
    async function parLots(l, n, f) {
      let out = [];
      for (let i = 0; i < l.length; i += n) out.push(...await Promise.all(l.slice(i, i + n).map(f)));
      return out;
    }
    var HORS = "Votre formule ne donne pas ce chiffre par l\u2019API", LIRE = {
      async supabase(tok) {
        let orgs = await lire("supabase", tok, "/v1/organizations"), tous = await lire("supabase", tok, "/v1/projects"), res = [], plan0 = null;
        for (let o of orgs.slice(0, 20)) {
          let slug = o.slug || o.id, E = D.e(slug), [info, abo] = await Promise.all([essai(lire("supabase", tok, "/v1/organizations/" + E)), essai(lire("supabase", tok, `/v2/organizations/${E}/billing/subscription`))]), at = abo.v && abo.v.data && abo.v.data.attributes, plan = String(at && at.plan && at.plan.id || info.v && info.v.plan || "").toLowerCase().replace(/^tier_/, ""), cyc = at && at.billing_cycle;
          plan0 = plan0 || plan;
          let start = cyc && cyc.start ? new Date(cyc.start).toISOString() : new Date(Date.now() - 30 * JOUR).toISOString(), reset = cyc && cyc.end ? new Date(cyc.end).toISOString() : void 0, gl = reset ? void 0 : "Sur les 30 derniers jours : la date du cycle n\u2019est pas lisible avec ce jeton", q = `start_at=${D.e(start)}&end_at=${D.e(now())}`, compteur = async (m) => {
            let r = await essai(lire("supabase", tok, `/v2/organizations/${E}/usage/meters/${m}?${q}`)), s = r.v && r.v.data && r.v.data.attributes && r.v.data.attributes.summary;
            return s && s.quantity != null ? { s } : { e: r.e || "Mesure absente de la r\xE9ponse" };
          }, [eg, mau, fn] = await Promise.all(["egress", "monthly_active_users", "function_invocations"].map(compteur)), P = tous.filter((p) => [p.organization_slug, p.organization_id].includes(slug) || p.organization_id === o.id), per = reset ? { start, reset } : { note: gl }, fichiers = 0, lus = 0, pr = await parLots(P.slice(0, 40), 4, async (p) => {
            let ref = p.ref || p.id, st = String(p.status || ""), actif = /^ACTIVE/.test(st), pause = /INACTIVE|PAUS/.test(st), m = [], x = {};
            if (actif) {
              x = await essai(lire("supabase", tok, `/v1/projects/${D.e(ref)}/database/query/read-only`, { body: { query: "select pg_database_size(current_database())::bigint as base, (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects)::bigint as fichiers" } }));
              let l = x.v && (Array.isArray(x.v) ? x.v[0] : (x.v.result || [])[0]);
              l && l.fichiers != null && (fichiers += Number(l.fichiers), lus++), m = [mes("supabase", plan, "base", l && l.base, l ? {} : { note: x.e || "Mesure absente" }), mes("supabase", plan, "fichiers", l && l.fichiers, { limit: null, ...l ? { note: "Compte dans le total de l\u2019organisation" } : { note: x.e || "Mesure absente" } })];
            }
            return { ext_id: ref, name: p.name || ref, kind: "projet", status: actif ? "actif" : pause ? "inactif" : "indisponible", detail: actif ? p.region || "" : pause ? "En pause" : st.replace(/_/g, " ").toLowerCase(), url: "https://supabase.com/dashboard/project/" + ref, metrics: m };
          }), act = P.filter((p) => /^ACTIVE/.test(String(p.status))).length, v = (x, n) => {
            let y = ((x.s || {}).variants || []).find((z) => z.variant === n);
            return y ? y.quantity : null;
          }, unc = eg.s ? v(eg, "uncached") : null, cac = eg.s ? v(eg, "cached") : null;
          res.push({ ext_id: "org:" + slug, name: o.name || slug, kind: "compte", status: "actif", detail: plan ? "Formule " + (L.FOURNISSEURS.supabase.plans[plan] || plan) : "", url: `https://supabase.com/dashboard/org/${slug}/usage`, plan, metrics: [mes("supabase", plan, "sortie", eg.s ? unc ?? eg.s.quantity : null, eg.s ? per : { note: eg.e }), ...cac != null ? [mes("supabase", plan, "cache", cac, per)] : [], mes("supabase", plan, "fichiers", lus === act && act ? fichiers : null, lus === act && act ? {} : { note: "Un projet au moins n\u2019a pas pu \xEAtre mesur\xE9" }), mes("supabase", plan, "comptes", mau.s && mau.s.quantity, mau.s ? per : { note: mau.e }), mes("supabase", plan, "fonctions", fn.s && fn.s.quantity, fn.s ? per : { note: fn.e }), mes("supabase", plan, "projets", act)] }, ...pr);
        }
        return { plan: plan0, qui: orgs.map((o) => o.name).join(", "), res };
      },
      async neon(tok) {
        let orgs = [], o = await essai(lire("neon", tok, "/users/me/organizations"));
        o.v && Array.isArray(o.v.organizations) && (orgs = o.v.organizations);
        let listes = orgs.length ? orgs : [null], res = [], plan0 = null;
        for (let g of listes.slice(0, 20)) {
          let P = [], cur = "";
          for (let i = 0; i < 4; i++) {
            let r = await lire("neon", tok, `/projects?limit=100${g ? "&org_id=" + D.e(g.id) : ""}${cur ? "&cursor=" + D.e(cur) : ""}`), l = r.projects || [];
            if (P.push(...l), cur = r.pagination && r.pagination.cursor, !cur || l.length < 100) break;
          }
          let total = 0, plan = String(g && g.plan || "").toLowerCase().replace(/_v\d+$/, ""), entier = !0, pr = await parLots(P.slice(0, 60), 4, async (p) => {
            let [d, b] = await Promise.all([essai(lire("neon", tok, "/projects/" + D.e(p.id))), essai(lire("neon", tok, `/projects/${D.e(p.id)}/branches`))]), x = d.v && d.v.project || p, own = x.owner || {};
            plan = plan || String(own.subscription_type || "").toLowerCase().replace(/_v\d+$/, "");
            let per = x.consumption_period_start && x.consumption_period_end ? { start: x.consumption_period_start, reset: x.consumption_period_end } : {}, br = b.v && b.v.branches, taille = br ? br.reduce((a, y) => a + Number(y.logical_size || 0), 0) : null, sto = Number(x.synthetic_storage_size) > 0 ? Number(x.synthetic_storage_size) : taille;
            sto == null ? entier = !1 : total += sto;
            let err = d.e && { note: d.e };
            return { ext_id: p.id, name: x.name || p.id, kind: "projet", status: "actif", detail: String(x.region_id || "").replace(/^aws-/, ""), url: "https://console.neon.tech/app/projects/" + p.id, metrics: [mes("neon", plan, "calcul", x.compute_time_seconds == null ? null : x.compute_time_seconds / 3600, err || per), mes("neon", plan, "stockage", sto, { ...plan === "free" && x.branch_logical_size_limit_bytes ? { limit: x.branch_logical_size_limit_bytes } : {}, ...sto == null ? { note: b.e || "Mesure absente" } : {} }), mes("neon", plan, "sortie", x.data_transfer_bytes, err || per), mes("neon", plan, "branches", br ? br.length : null, { ...own.branches_limit > 0 ? { limit: own.branches_limit } : {}, ...b.e ? { note: b.e } : {} })] };
          });
          plan0 = plan0 || plan, res.push({ ext_id: "org:" + (g && g.id || "compte"), name: g && g.name || "Compte Neon", kind: "compte", status: "actif", detail: plan ? "Formule " + (L.FOURNISSEURS.neon.plans[plan] || plan) : "", url: "https://console.neon.tech/app/billing", plan, metrics: [mes("neon", plan, "total", entier && P.length <= 60 ? total : null, entier ? {} : { note: "Un projet au moins n\u2019a pas pu \xEAtre mesur\xE9" }), mes("neon", plan, "projets", P.length)] }, ...pr);
        }
        return { plan: plan0, qui: listes.map((g) => g && g.name).filter(Boolean).join(", "), res };
      },
      async vercel(tok, acc) {
        let [u, t] = await Promise.all([lire("vercel", tok, "/v2/user").then((x) => x.user || {}), essai(lire("vercel", tok, "/v2/teams?limit=50"))]), eq = (t.v && t.v.teams || []).slice(0, 20), listes = eq.length ? eq : [null], res = [], plan0 = null, M0 = debutMois(), M1 = finMois(), rel = (acc.info || {}).releves || {};
        for (let g of listes) {
          let plan = String(((g || u).billing || {}).plan || "").toLowerCase(), Q = g ? "teamId=" + D.e(g.id) : "", cle = g ? g.id : u.id || "compte";
          plan0 = plan0 || plan;
          let P = [], until = "";
          for (let i = 0; i < 3; i++) {
            let r = await lire("vercel", tok, `/v9/projects?limit=100&${Q}${until ? "&until=" + until : ""}`);
            if (P.push(...r.projects || []), until = r.pagination && r.pagination.next, !until) break;
          }
          let dep = [], complet = !1, err = null;
          until = "";
          try {
            for (let i = 0; i < 6; i++) {
              let r = await lire("vercel", tok, `/v6/deployments?limit=100&since=${Date.parse(M0) - JOUR}&${Q}${until ? "&until=" + until : ""}`);
              if (dep.push(...r.deployments || []), until = r.pagination && r.pagination.next, !until) {
                complet = !0;
                break;
              }
            }
          } catch (e) {
            if (e.code === 401) throw e;
            err = e.lisible ? e.message : "Lecture impossible";
          }
          let h24 = dep.filter((d) => (d.created || d.createdAt) > Date.now() - JOUR).length, build = dep.filter((d) => (d.created || d.createdAt) >= Date.parse(M0) && d.buildingAt && d.ready > d.buildingAt).reduce((a, d) => a + d.ready - d.buildingAt, 0) / 36e5, use = {}, why = HORS;
          if (plan !== "hobby")
            try {
              let x = await lire("vercel", tok, `/v1/billing/charges?from=${D.e(M0)}&to=${D.e(now())}&${Q}`, { texte: !0 });
              for (let l of x.split(`
`)) {
                if (!l.trim()) continue;
                let j;
                try {
                  j = JSON.parse(l);
                } catch {
                  continue;
                }
                let s = String(j.ServiceName || j.serviceName || ""), n = Number(j.ConsumedQuantity ?? j.consumedQuantity) || 0, un = String(j.ConsumedUnit ?? j.consumedUnit ?? ""), fo = /^GB/i.test(un) ? 1e9 : /^MB/i.test(un) ? 1e6 : 1, k = /fast data transfer/i.test(s) ? "transfert" : /(edge|cdn) requests/i.test(s) ? "requetes" : /function invocations/i.test(s) ? "appels" : /active cpu/i.test(s) ? "cpu" : null;
                k && (use[k] = (use[k] || 0) + n * (k === "transfert" ? fo : 1));
              }
              why = "Aucune ligne re\xE7ue pour ce mois";
            } catch (e) {
              why = e.code === 404 ? HORS : e.lisible ? e.message : HORS;
            }
          let conso = ["transfert", "requetes", "appels", "cpu"].map((k) => {
            let r = rel[cle + ":" + k], ok = r && r.at >= M0;
            return use[k] != null ? mes("vercel", plan, k, use[k], { start: M0, reset: M1 }) : mes("vercel", plan, k, ok ? r.v : null, { reset: M1, ...ok ? { src: "manuel", note: "Relev\xE9 saisi le " + X.when(r.at) } : { note: why } });
          }), st = await essai(lire("vercel", tok, "/v1/storage/stores?" + Q)), bl = (st.v && st.v.stores || []).filter((s) => s.type === "blob" && s.size != null);
          res.push({ ext_id: "eq:" + cle, name: g && (g.name || g.slug) || u.name || u.username || "Compte Vercel", kind: "compte", status: g && g.blocked || u.softBlock ? "indisponible" : "actif", detail: plan ? "Formule " + (L.FOURNISSEURS.vercel.plans[plan] || plan) : "", url: g ? `https://vercel.com/${g.slug}/~/usage` : "https://vercel.com/dashboard/usage", plan, metrics: [mes("vercel", plan, "deploiements", err ? null : h24, err ? { note: err } : {}), mes("vercel", plan, "build", err || !complet ? null : build, err || !complet ? { note: err || "Trop de d\xE9ploiements pour un total exact" } : { start: M0, reset: M1 }), ...conso, ...bl.length ? [mes("vercel", plan, "blob", bl.reduce((a, s) => a + Number(s.size), 0))] : [], mes("vercel", plan, "projets", P.length)] });
          for (let p of P.slice(0, 100)) {
            let d = (p.targets || {}).production || (p.latestDeployments || [])[0] || {}, s = d.readyState;
            res.push({ ext_id: p.id, name: p.name, kind: "projet", status: p.paused ? "inactif" : "actif", detail: p.paused ? "En pause" : s === "ERROR" ? "Dernier d\xE9ploiement en \xE9chec" : s === "READY" ? "En ligne" : "Aucun d\xE9ploiement en ligne", url: g ? `https://vercel.com/${g.slug}/${p.name}` : "", metrics: [mes("vercel", plan, "deploiements", err ? null : dep.filter((x) => x.projectId === p.id && (x.created || x.createdAt) > Date.now() - JOUR).length, { limit: null })] });
          }
        }
        return { plan: plan0, qui: u.username || u.email || "", res };
      },
      async github(tok) {
        let u = await lire("github", tok, "/user"), plan = String(u.plan && u.plan.name || "").toLowerCase(), d = /* @__PURE__ */ new Date(), [rl, depots, fac] = await Promise.all([essai(lire("github", tok, "/rate_limit")), essai(lire("github", tok, "/user/repos?per_page=100&sort=pushed&affiliation=owner,organization_member")), essai(lire("github", tok, `/users/${D.e(u.login)}/settings/billing/usage/summary?year=${d.getUTCFullYear()}&month=${d.getUTCMonth() + 1}`))]), c = rl.v && rl.v.resources && rl.v.resources.core, it = fac.v && (fac.v.usageItems || []).filter((x) => /^actions$/i.test(x.product) && /minute/i.test(x.unitType)), min = it ? it.reduce((a, x) => a + (Number(x.grossQuantity ?? x.quantity) || 0), 0) : null, R = depots.v || [], per = { start: debutMois(), reset: finMois() };
        return { plan, qui: u.login, res: [
          { ext_id: "user:" + u.login, name: u.login, kind: "compte", status: u.suspended_at ? "indisponible" : "actif", detail: plan ? "Formule " + (L.FOURNISSEURS.github.plans[plan] || plan) : "Formule non lisible avec ce jeton", url: "https://github.com/settings/billing/usage", plan, metrics: [mes("github", plan || "free", "actions", min, min == null ? { note: "Ajoutez l\u2019autorisation \xAB Plan : lecture \xBB au jeton" } : per), mes("github", plan, "api", c && c.used, c ? { limit: c.limit, reset: new Date(c.reset * 1e3).toISOString() } : { note: rl.e }), mes("github", plan, "prives", R.filter((r) => r.private).length)] },
          ...R.map((r) => ({ ext_id: String(r.id), name: r.full_name, kind: "projet", status: r.disabled ? "indisponible" : r.archived ? "inactif" : "actif", detail: r.disabled ? "D\xE9sactiv\xE9 par GitHub" : (r.private ? "Priv\xE9" : "Public") + (r.archived ? ", archiv\xE9" : ""), url: r.html_url, metrics: [mes("github", plan, "taille", Number(r.size) * 1024)] }))
        ] };
      },
      async resend(tok) {
        let r = await lire("resend", tok, "/usage"), e = r.emails || {}, j = e.daily || {}, m = e.monthly || {}, plan = j.limit != null && Number(m.limit) <= 3e3 ? "free" : Number(m.limit) >= 1e5 ? "scale" : "pro", x = (k, o, y) => mes("resend", plan, k, o && o.used, { limit: o && o.limit != null ? Number(o.limit) : null, ...y || {} });
        return { plan, qui: "", res: [{ ext_id: "compte", name: "Envois", kind: "compte", status: "actif", detail: "Formule " + L.FOURNISSEURS.resend.plans[plan], url: "https://resend.com/settings/usage", plan, metrics: [x("jour", j, j.resets_at ? { reset: new Date(j.resets_at).toISOString() } : {}), x("mois", m, m.resets_at ? { reset: new Date(m.resets_at).toISOString() } : {}), x("contacts", r.contacts), x("domaines", r.domains)] }] };
      },
      async blob(tok, acc) {
        let l;
        if (acc.builtin) l = await require_store().store().list("");
        else {
          l = [];
          let cur = "";
          for (let i = 0; i < 10; i++) {
            let r = await lire("blob", tok, `/?limit=1000${cur ? "&cursor=" + D.e(cur) : ""}`);
            if (l.push(...r.blobs || []), !r.hasMore) break;
            cur = r.cursor;
          }
        }
        let plan = acc.plan || "hobby", rel = (acc.info || {}).releves || {}, man = (k) => {
          let r = rel["compte:" + k], ok = r && r.at >= debutMois();
          return mes("blob", plan, k, ok ? r.v : null, ok ? { src: "manuel", note: "Relev\xE9 saisi le " + X.when(r.at) } : { note: "Visible seulement dans le tableau de bord Vercel" });
        };
        return { plan: null, qui: "", res: [{ ext_id: "compte", name: acc.label, kind: "compte", status: "actif", detail: "", url: "https://vercel.com/dashboard/stores", metrics: [mes("blob", plan, "fichiers", l.reduce((a, b) => a + Number(b.size || 0), 0)), man("operations"), man("transfert"), mes("blob", plan, "nombre", l.length)] }] };
      },
      async autre(_, acc) {
        let i = acc.info || {}, r = (i.releves || {})["compte:conso"];
        return { plan: null, qui: "", res: [{ ext_id: "compte", name: acc.label, kind: "compte", status: "actif", detail: "Suivi manuel", url: "", metrics: [{ ...mes("autre", "", "conso", r ? r.v : null, { limit: Number((acc.limits || {}).conso) || null, src: "manuel", note: r ? "Relev\xE9 saisi le " + X.when(r.at) : "Aucun relev\xE9 saisi" }), u: "n" }] }] };
      }
    };
    async function propre(acc) {
      let u = await D.rpc("cc_own_usage"), plan = acc.plan || "free";
      return { plan: null, qui: "", res: [{ ext_id: "compte", name: acc.label, kind: "compte", status: "actif", detail: "Mesur\xE9e directement dans la base", url: "", metrics: [mes("supabase", plan, "base", u.base), mes("supabase", plan, "fichiers", u.fichiers, u.fichiers == null ? { note: "Mesure absente" } : {})] }] };
    }
    var seuils = async () => {
      let r = await D.one("cc_settings", { key: "quotas" });
      return { ...L.SEUILS, ...r && r.value || {} };
    };
    async function cleDe(a) {
      if (a.builtin === "resend") {
        let M = require_mail();
        return M.key(await M.conf());
      }
      return a.vault_id ? D.rpc("cc_vault_get", { p_id: a.vault_id }) : null;
    }
    var lien = (a, r, shops) => {
      let h = (u) => {
        try {
          return new URL(u).hostname;
        } catch {
          return "";
        }
      }, s = shops.find((s2) => a.provider === "supabase" ? h(s2.db_url).split(".")[0] === r.ext_id : a.provider === "vercel" ? s2.vercel_project && [r.ext_id, r.name].includes(s2.vercel_project) : a.provider === "github" ? s2.github_repo && `${s2.github_owner}/${s2.github_repo}`.toLowerCase() === String(r.name).toLowerCase() : !1);
      return s ? s.id : null;
    };
    async function relever(id2, force) {
      let prendre = (f) => D.upd("cc_accounts", `id=eq.${id2}&active=is.true&tried_at=${f}`, { tried_at: now() }), a = (await prendre("is.null"))[0] || (await prendre("lt." + new Date(Date.now() - (force ? 8e3 : 6e4)).toISOString()))[0];
      if (!a) return null;
      let r;
      try {
        if (a.builtin === "base") r = await propre(a);
        else {
          let k = await cleDe(a);
          if (!k && !a.builtin && a.provider !== "autre") throw non("Aucune cl\xE9 enregistr\xE9e");
          if (a.builtin === "resend" && !k) throw non("Service d\u2019envoi non connect\xE9");
          r = await LIRE[a.provider](k, a);
        }
      } catch (e) {
        let m = e.lisible ? e.message : "Lecture impossible";
        return e.lisible || await D.ins("cc_errors", { source: "quotas " + a.provider, message: String(e.message).replace(/[\w-]{24,}/g, "\u2026").slice(0, 200) }).catch(() => {
        }), await D.upd("cc_accounts", { id: a.id }, { status: "indisponible", error: m }), a.status === "actif" && [401, 403].includes(e.code) && await alerter(a, null, null, "crit", `${L.FOURNISSEURS[a.provider].nom} : la cl\xE9 du compte \xAB ${a.label} \xBB ne fonctionne plus`, `${m}. Les quotas de ce compte ne sont plus surveill\xE9s tant que la cl\xE9 n\u2019est pas remplac\xE9e.`, `cle:${a.id}:${now().slice(0, 10)}`), { id: a.id, ok: !1, error: m };
      }
      let [vieux, shops, S] = await Promise.all([D.q("cc_resources", "account_id=eq." + a.id), D.q("cc_shops", "select=id,db_url,vercel_project,github_owner,github_repo&limit=2000"), seuils()]), par = new Map(vieux.map((x) => [x.ext_id, x])), t = now(), lignes = [], plan = a.plan_auto && r.plan ? r.plan : a.plan, alertes = [];
      for (let x of r.res) {
        let o = par.get(x.ext_id), lim = a.limits || {}, metrics = x.metrics.map((m) => lim[m.k] > 0 && (x.kind === "compte" || !x.metrics.every((y) => y.limit == null)) && (m.limit != null || x.kind === "compte") ? { ...m, limit: Number(lim[m.k]), choisi: !0 } : m), levels = {};
        for (let m of metrics) {
          let n = L.niveau(m, S);
          if (["warn", "crit"].includes(n)) {
            levels[m.k] = n;
            let av = ((o || {}).levels || {})[m.k];
            L.RANG[n] > L.RANG[av || "ok"] && alertes.push([x, m, n]);
          }
        }
        lignes.push({ account_id: a.id, ext_id: String(x.ext_id).slice(0, 200), name: String(x.name || "").slice(0, 200), kind: x.kind, status: x.status, detail: String(x.detail || "").slice(0, 200), url: x.url || "", metrics, levels, project_id: o && (o.link_manual || o.project_id) ? o.project_id : lien(a, x, shops), link_manual: !!(o && o.link_manual), seen_at: t });
      }
      let ecrits = lignes.length ? await D.up("cc_resources", lignes, "account_id,ext_id") : [], ids = new Map(ecrits.map((x) => [x.ext_id, x]));
      par.size && await D.call("/rest/v1/cc_resources?account_id=eq." + a.id + "&seen_at=lt." + D.e(t), { method: "DELETE" });
      let pts = ecrits.flatMap((x) => x.metrics.filter((m) => m.used != null).map((m) => ({ resource_id: x.id, k: m.k, jour: t.slice(0, 10), used: m.used, lim: m.limit })));
      pts.length && await D.up("cc_quota_points", pts, "resource_id,k,jour"), await D.upd("cc_accounts", { id: a.id }, { status: "actif", error: "", plan, info: { ...a.info || {}, qui: r.qui || "" }, synced_at: t });
      for (let [x, m, n] of alertes) {
        let e = ids.get(x.ext_id), p = L.pct(m), F = L.FOURNISSEURS[a.provider];
        await alerter(a, e, m, n, `${F.nom} : ${x.name}, ${m.l.toLowerCase()} \xE0 ${String(p).replace(".", ",")} %`, `Compte : ${a.label}
${m.l} : ${L.valeur(m.used, m.u)} utilis\xE9s sur ${L.valeur(m.limit, m.u)} (reste ${L.valeur(Math.max(0, m.limit - m.used), m.u)})
${m.reset ? "Renouvellement le " + X.when(m.reset) + `
` : ""}
${L.conseil({ ...a, plan }, m, S)}`, `quota:${e.id}:${m.k}:${n}:${(m.reset || t).slice(0, 10)}`);
      }
      return { id: a.id, ok: !0, ressources: lignes.length };
    }
    async function alerter(a, r, m, n, titre, corps, dedupe) {
      let pj = r && r.project_id ? await D.one("cc_projects", { id: r.project_id }, "select=id,name") : null, crit = n === "crit", [f] = await D.ins("cc_notifications", { kind: "quota", severity: crit ? "critical" : "warning", title: titre, body: corps.replace(/\n+/g, " \xB7 ").slice(0, 500), project_id: pj ? pj.id : null, dedupe }, "dedupe");
      f && await X.mail({ kind: "quota", severity: crit ? "critical" : "warning", subject: (crit ? "[Critique] " : "") + titre, body: (pj ? `Projet concern\xE9 : ${pj.name}
` : "") + corps, dedupe });
    }
    async function passer(fin) {
      await integres();
      let l = (await D.q("cc_accounts", "active=is.true&order=tried_at.asc.nullsfirst")).filter((a) => {
        let m = L.FOURNISSEURS[a.provider].minutes;
        return a.provider === "autre" ? !a.synced_at : !a.tried_at || Date.now() - new Date(a.tried_at) > (m - 1) * 6e4;
      }), n = 0;
      for (let i = 0; i < l.length && Date.now() < fin; i += 3) for (let r of await Promise.all(l.slice(i, i + 3).map((a) => relever(a.id).catch(async (e) => (await D.ins("cc_errors", { source: "quotas " + a.provider, message: String(e.message).slice(0, 200) }).catch(() => {
      }), null))))) r && r.ok && n++;
      return (/* @__PURE__ */ new Date()).getUTCMinutes() < 5 && await D.call("/rest/v1/cc_quota_points?jour=lt." + new Date(Date.now() - 400 * JOUR).toISOString().slice(0, 10), { method: "DELETE" }), n;
    }
    async function integres() {
      let M = require_mail(), c = await M.conf(), o = await D.one("cc_accounts", { builtin: "resend" }, "select=id");
      c.vault && !o && await D.ins("cc_accounts", { provider: "resend", label: "Alertes e-mail de 221 Digital", builtin: "resend" }, "builtin"), !c.vault && o && await D.del("cc_accounts", { id: o.id });
    }
    var UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/, id = (v) => {
      if (!UUID.test(String(v || ""))) throw fail(400, "R\xE9f\xE9rence invalide.");
      return String(v);
    }, str = (v, n, l, min = 0) => {
      let s = String(v ?? "").trim();
      if (s.length < min) throw fail(400, l + " : champ obligatoire.");
      if (s.length > n) throw fail(400, `${l} : ${n} caract\xE8res maximum.`);
      return s;
    }, dateDe = (v) => {
      if (!v) return null;
      if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v))) throw fail(400, "Date invalide.");
      return v;
    }, vue = (a) => {
      let { vault_id, ...x } = a;
      return { ...x, cle: !!vault_id || a.builtin === "resend" };
    }, compte = async (v) => {
      let a = await D.one("cc_accounts", { id: id(v) });
      if (!a) throw fail(404, "Compte introuvable.");
      return a;
    }, FORME = { supabase: /^sbp_\w{20,}$/, neon: /^[\w-]{30,200}$/, vercel: /^[\w-]{20,200}$/, github: /^(gh[a-z]_|github_pat_)\w{20,}$/, resend: /^re_\w{10,200}$/, blob: /^vercel_blob_rw_\w{20,}$/ }, routes = (A) => ({
      "GET quotas": async () => {
        await integres();
        let [c, r, s] = await Promise.all([D.q("cc_accounts", "order=created_at"), D.q("cc_resources", "order=kind,name&limit=3000"), seuils()]);
        return { comptes: c.map(vue), ressources: r, seuils: s };
      },
      "GET quotas/histoire": async (c) => ({ points: await D.q("cc_quota_points", `resource_id=eq.${id(c.query.get("id"))}&jour=gte.${new Date(Date.now() - 90 * JOUR).toISOString().slice(0, 10)}&order=jour&limit=2000&select=k,jour,used,lim`) }),
      "POST quotas/compte": async (c) => {
        let b = c.body, cur = b.id ? await compte(b.id) : null;
        A.fresh(c.session);
        let p = cur ? cur.provider : String(b.provider || "");
        if (!L.FOURNISSEURS[p]) throw fail(400, "Service inconnu.");
        let F = L.FOURNISSEURS[p], r = { updated_at: now() }, k = String(b.cle || "").trim();
        if ((!cur || b.label !== void 0) && (r.label = str(b.label, 80, "Nom du compte", 1)), b.active !== void 0 && (r.active = !!b.active), b.note !== void 0 && (r.note = str(b.note, 500, "Note")), b.renew_on !== void 0 && (r.renew_on = dateDe(b.renew_on)), b.amount !== void 0) {
          let n = b.amount === "" || b.amount == null ? null : Number(b.amount);
          if (n !== null && !(n >= 0 && n < 1e9)) throw fail(400, "Montant invalide.");
          r.amount = n;
        }
        if (b.currency) {
          if (!/^(USD|EUR|XOF)$/.test(b.currency)) throw fail(400, "Devise inconnue.");
          r.currency = b.currency;
        }
        if (b.plan !== void 0) {
          let v = String(b.plan || "");
          if (v && !F.plans[v]) throw fail(400, "Formule inconnue.");
          v ? (r.plan = v, r.plan_auto = !1) : cur && cur.builtin && cur.builtin !== "resend" || (r.plan_auto = !0);
        }
        if (b.limits !== void 0) {
          let o = {};
          for (let [x, v] of Object.entries(b.limits || {})) if (Object.hasOwn(L.MESURES[p], x) && v !== "" && v != null) {
            let n = Number(v);
            if (!(n > 0 && n < 1e18)) throw fail(400, "Limite invalide.");
            o[x] = n;
          }
          r.limits = o;
        }
        if (!cur && b.boutique) {
          let kind = { github: "github", vercel: "vercel" }[p];
          if (!kind) throw fail(400, "Aucune cl\xE9 r\xE9utilisable pour ce service.");
          if (k = await D.rpc("cc_secret_get", { p_project: id(b.boutique), p_kind: kind }), !k) throw fail(400, "Ce projet n\u2019a pas de cl\xE9 enregistr\xE9e.");
        }
        if (cur && cur.builtin && k) throw fail(400, "Ce compte est mesur\xE9 sans cl\xE9.");
        if (k) {
          if (/\s/.test(k) || FORME[p] && !FORME[p].test(k)) throw fail(400, `Cette cl\xE9 ne ressemble pas \xE0 une cl\xE9 ${F.nom}. Forme attendue : ${F.forme}`);
        } else if (!cur && p !== "autre") throw fail(400, "Ajoutez la cl\xE9 du compte.");
        if (k && p !== "autre") {
          try {
            await LIRE[p](k, { ...cur || {}, ...r, provider: p, label: r.label || (cur || {}).label, info: {}, limits: {} });
          } catch (e) {
            throw fail(400, e.lisible ? `${F.nom} : ${e.message.toLowerCase()}.` : `${F.nom} n\u2019a pas pu \xEAtre lu. R\xE9essayez.`);
          }
          r.vault_id = await D.rpc("cc_vault_put", { p_old: cur && cur.vault_id || null, p_name: "cc:quota:" + p, p_value: k }), r.hint = k.slice(-4), r.error = "";
        }
        let [a] = cur ? await D.upd("cc_accounts", { id: cur.id }, r) : await D.ins("cc_accounts", { ...r, provider: p });
        await D.upd("cc_accounts", { id: a.id }, { tried_at: null }), await c.audit(cur ? "quota.compte_modifie" : "quota.compte_ajoute", null, { nom: F.nom + " : " + a.label, cle: k ? "remplac\xE9e" : void 0 });
        let s = a.active ? await relever(a.id, !0) : null;
        return { compte: vue(await compte(a.id)), releve: s };
      },
      "POST quotas/retirer": async (c) => {
        A.fresh(c.session);
        let a = await compte(c.body.id);
        if (a.builtin) throw fail(400, "Ce compte fait partie de 221 Digital. Vous pouvez le mettre en pause.");
        return await D.del("cc_accounts", { id: a.id }), await c.audit("quota.compte_retire", null, { nom: a.label }), {};
      },
      "POST quotas/relever": async (c) => {
        let l = c.body.id ? [await compte(c.body.id)] : await D.q("cc_accounts", "active=is.true&provider=not.in.(blob,autre)"), out = [];
        for (let i = 0; i < l.length; i += 4) out.push(...await Promise.all(l.slice(i, i + 4).map((a) => relever(a.id, !0))));
        return { lus: out.filter((x) => x && x.ok).length, echecs: out.filter((x) => x && !x.ok).length };
      },
      "POST quotas/lier": async (c) => {
        let r = await D.one("cc_resources", { id: id(c.body.id) });
        if (!r) throw fail(404, "\xC9l\xE9ment introuvable.");
        let p = c.body.project_id ? id(c.body.project_id) : null;
        if (p && !await D.one("cc_projects", { id: p }, "select=id")) throw fail(404, "Projet introuvable.");
        return await D.upd("cc_resources", { id: r.id }, { project_id: p, link_manual: !0 }), {};
      },
      "POST quotas/saisir": async (c) => {
        let a = await compte(c.body.id), k = String(c.body.k || ""), M = L.MESURES[a.provider][k], v = Number(c.body.valeur), cle = String(c.body.ressource || "compte").replace(/^eq:/, "").slice(0, 100);
        if (!M || !M[3]) throw fail(400, "Cette mesure est lue automatiquement.");
        if (!(v >= 0 && v < 1e18) || c.body.valeur === "") throw fail(400, "Valeur invalide.");
        let i = a.info || {};
        return await D.upd("cc_accounts", { id: a.id }, { info: { ...i, releves: { ...i.releves || {}, [cle + ":" + k]: { v, at: now() } } }, tried_at: null }), await relever(a.id, !0), {};
      },
      "POST quotas/seuils": async (c) => {
        let w = Number(c.body.warn), k = Number(c.body.crit);
        if (!(w >= 30 && w < k && k <= 100)) throw fail(400, "Le premier seuil doit \xEAtre plus bas que le second, entre 30 et 100 %.");
        return await D.up("cc_settings", { key: "quotas", value: { warn: w, crit: k }, updated_at: now() }, "key"), await c.audit("quota.seuils", null, { nom: `${w} % et ${k} %` }), { seuils: { warn: w, crit: k } };
      }
    });
    async function jeton(p) {
      let a = await D.one("cc_accounts", { provider: p, active: !0, status: "actif" });
      return a ? cleDe(a) : null;
    }
    async function commits(n = 15) {
      let e = process.env, depot = (e.VERCEL_GIT_REPO_OWNER || "senluxe") + "/" + (e.VERCEL_GIT_REPO_SLUG || "221.digital-"), k = null;
      try {
        k = await jeton("github");
      } catch {
      }
      if (e.CC_SITE !== "non" || e.CC_API_GITHUB) try {
        let r = await fetch(`${base("github")}/repos/${depot}/commits?per_page=${n}&sha=main`, { headers: { "User-Agent": "221-digital-centre", Accept: "application/vnd.github+json", ...k ? { Authorization: "Bearer " + k } : {} }, signal: AbortSignal.timeout(6e3) });
        if (r.ok) return (await r.json()).map((x) => ({ sha: x.sha.slice(0, 7), text: x.commit.message.split(`
`)[0].slice(0, 160), at: x.commit.committer.date }));
      } catch {
      }
      return e.VERCEL_GIT_COMMIT_SHA ? [{ sha: e.VERCEL_GIT_COMMIT_SHA.slice(0, 7), text: String(e.VERCEL_GIT_COMMIT_MESSAGE || "").split(`
`)[0].slice(0, 160), at: null, seule: !0 }] : [];
    }
    module.exports = { routes, commits, jeton, relever, passer, LIRE, seuils };
  }
});

// lib/centre/rappels.js
var require_rappels = __commonJS({
  "lib/centre/rappels.js"(exports, module) {
    "use strict";
    var D = require_db(), X = require_alerts(), R = require_rythme(), L = require_limites(), { fail } = D, now = () => (/* @__PURE__ */ new Date()).toISOString(), JOUR = 864e5, TZ = "Africa/Dakar", frd = (d) => String(d).slice(0, 10).split("-").reverse().join("/"), fcfa = (n) => Number(n || 0).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ") + " F CFA", PERIODE = { free: "Gratuit", month: "Mensuel", quarter: "Trimestriel", semester: "Semestriel", year: "Annuel" }, DEFAUT = { on: !0, mail: !0, days: [10, 5, 3, 1], heure: 8, objet: "Rappel de renouvellement \u2014 Projet {{projet}}", texte: `Le projet {{projet}} arrive \xE0 \xE9ch\xE9ance {{delai}}.

Date d\u2019\xE9ch\xE9ance : {{echeance}}
Abonnement : {{abonnement}}
Montant : {{montant}}
Client : {{client}}
T\xE9l\xE9phone : {{telephone}}
Site : {{site}}` }, reglage = async () => {
      let r = await D.one("cc_settings", { key: "rappels" });
      return { ...DEFAUT, ...r && r.value || {} };
    }, pour = (g, p) => {
      let r = p.reminders || {}, o = { ...g };
      for (let k of ["on", "mail", "days", "objet", "texte"]) r[k] !== void 0 && r[k] !== null && r[k] !== "" && (o[k] = r[k]);
      return o.emails = r.emails || [], g.on || (o.on = !1), o;
    }, delai = (j) => j < 0 ? `est d\xE9pass\xE9e de ${-j} jour${j < -1 ? "s" : ""}` : j === 0 ? "aujourd\u2019hui" : j === 1 ? "demain" : `dans ${j} jours`;
    function remplir(t, p, date, j) {
      let V = { projet: p.name, echeance: frd(date), delai: delai(j), jours: String(j), abonnement: [p.plan, PERIODE[p.period]].filter(Boolean).join(", "), montant: p.period === "free" ? "Gratuit" : fcfa(p.price_xof), client: p.owner_name || "non renseign\xE9", telephone: p.phone || "non renseign\xE9", site: p.site_url || "non renseign\xE9", debut: p.start_date ? frd(p.start_date) : "non renseign\xE9" };
      return String(t).replace(/\{\{(\w+)\}\}/g, (m, k) => Object.hasOwn(V, k) ? V[k] : m);
    }
    async function envoyer({ kind, severity, subject, body, dedupe, emails }) {
      let n = await X.mail({ kind, severity, subject, body, dedupe }), l = (emails || []).filter(Boolean).map((e) => ({ recipient: e, kind, severity, subject, body, dedupe: dedupe + ":" + e }));
      return l.length && await D.ins("cc_emails", l, "dedupe"), n + l.length;
    }
    var joursAvant = (d, auj) => Math.round((Date.parse(d) - Date.parse(auj)) / JOUR);
    function prevus(g, p, auj) {
      let r = pour(g, p), out = [];
      if (!r.on || p.status !== "active") return out;
      for (let [type, d] of [["renouvellement", p.period === "free" ? null : p.next_due], ["fin", p.end_date]]) {
        if (!d || type === "fin" && d === p.next_due && p.period !== "free") continue;
        let j = joursAvant(d, auj);
        for (let n of r.days) n <= j && out.push({ type, date: d, avant: n, le: new Date(Date.parse(d) - n * JOUR).toISOString().slice(0, 10) });
      }
      return out.sort((a, b) => a.le < b.le ? -1 : 1);
    }
    async function projets() {
      let g = await reglage();
      if (!g.on) return 0;
      let l = R.local(Date.now(), TZ);
      if (l.min < g.heure * 60) return 0;
      let n = 0;
      for (let p of await D.q("cc_shops", "status=eq.active&select=id,name,owner_name,phone,site_url,plan,period,price_xof,start_date,next_due,end_date,reminders,status&limit=2000")) {
        let r = pour(g, p);
        if (r.on)
          for (let [type, d] of [["renouvellement", p.period === "free" ? null : p.next_due], ["fin", p.end_date]]) {
            if (!d || type === "fin" && d === p.next_due && p.period !== "free") continue;
            let j = joursAvant(d, l.date);
            if (j < 0) continue;
            let t = [...r.days].sort((a, b) => a - b).find((x) => x === j || x === j + 1);
            if (t === void 0) continue;
            let fin = type === "fin", key = `${fin ? "fin" : "renouv"}:${p.id}:${d}:${t}`, titre = remplir(fin ? "Fin de projet \u2014 {{projet}}" : r.objet, p, d, j), corps = remplir(fin ? `Le projet {{projet}} se termine {{delai}}.

Date de fin : {{echeance}}
Client : {{client}}
T\xE9l\xE9phone : {{telephone}}
Site : {{site}}` : r.texte, p, d, j), [f] = await D.ins("cc_notifications", { kind: "reminder", severity: j <= 3 ? "warning" : "info", title: `${p.name} : ${fin ? "fin du projet" : "renouvellement"} ${delai(j)}`, body: `${frd(d)}${fin || p.period === "free" ? "" : ", " + fcfa(p.price_xof)}`, project_id: p.id, dedupe: key }, "dedupe");
            f && (n++, r.mail && await envoyer({ kind: "payment", severity: "warning", subject: titre, body: `${corps}

Ouvrir le projet : https://www.221.digital/admin?=1#/boutique/${p.id}/abonnement`, dedupe: key, emails: r.emails }));
          }
      }
      return n;
    }
    async function perso() {
      let n = 0;
      for (let x of await D.q("cc_reminders", `active=is.true&next_at=lte.${now()}&order=next_at&limit=100`)) {
        let nx = R.suivant(x.rule, x.start_at, Date.now());
        nx && x.end_at && nx > new Date(x.end_at).toISOString() && (nx = null);
        let [y] = await D.upd("cc_reminders", `id=eq.${x.id}&next_at=eq.${D.e(x.next_at)}`, { next_at: nx, last_at: now(), sent: x.sent + 1, active: !!nx });
        if (!y) continue;
        n++;
        let [p, a] = await Promise.all([x.project_id ? D.one("cc_projects", { id: x.project_id }, "select=name,next_due,deleted_at") : null, x.account_id ? D.one("cc_accounts", { id: x.account_id }, "select=label,provider") : null]);
        if (p && p.deleted_at) continue;
        let key = `rappel:${x.id}:${x.next_at}`, corps = [x.body, p && "Projet : " + p.name, a && `Service : ${L.FOURNISSEURS[a.provider].nom}, ${a.label}`, x.amount && "Montant : " + x.amount, "Pr\xE9vu le " + X.when(x.next_at) + " (heure de Dakar)", nx && "Prochain rappel le " + X.when(nx)].filter(Boolean).join(`
`);
        await D.ins("cc_notifications", { kind: "reminder", severity: "warning", title: "Rappel : " + x.title, body: corps.replace(/\n/g, " \xB7 ").slice(0, 400), project_id: x.project_id, dedupe: key }, "dedupe"), x.by_mail && await envoyer({ kind: "note", severity: "warning", subject: "Rappel \u2014 " + x.title, body: corps, dedupe: key, emails: x.emails });
      }
      return n;
    }
    async function comptes() {
      let l = R.local(Date.now(), TZ), g = await reglage();
      if (!g.on || l.min < g.heure * 60) return 0;
      let n = 0;
      for (let a of await D.q("cc_accounts", `active=is.true&renew_on=gte.${l.date}&renew_on=lte.${new Date(Date.parse(l.date) + 60 * JOUR).toISOString().slice(0, 10)}`)) {
        let j = joursAvant(a.renew_on, l.date), t = [...g.days].sort((x, y) => x - y).find((x) => x === j || x === j + 1);
        if (t === void 0) continue;
        let F = L.FOURNISSEURS[a.provider], key = `abo:${a.id}:${a.renew_on}:${t}`, titre = `Rappel de renouvellement \u2014 ${F.nom}, ${a.label}`, corps = `L\u2019abonnement ${F.nom} \xAB ${a.label} \xBB se renouvelle ${delai(j)}.

Date : ${frd(a.renew_on)}${a.plan ? `
Formule : ` + (F.plans[a.plan] || a.plan) : ""}${a.amount ? `
Montant : ${Number(a.amount).toLocaleString("fr-FR")} ${a.currency === "XOF" ? "F CFA" : a.currency}` : ""}`, [f] = await D.ins("cc_notifications", { kind: "reminder", severity: "warning", title: titre, body: "Renouvellement " + delai(j) + ", le " + frd(a.renew_on), dedupe: key }, "dedupe");
        f && (n++, g.mail && await envoyer({ kind: "payment", severity: "warning", subject: titre, body: corps, dedupe: key }));
      }
      return n;
    }
    var passer = async () => await projets() + await perso() + await comptes(), UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/, id = (v) => {
      if (!UUID.test(String(v || ""))) throw fail(400, "R\xE9f\xE9rence invalide.");
      return String(v);
    }, str = (v, n, l, min = 0) => {
      let s = String(v ?? "").trim();
      if (s.length < min) throw fail(400, l + " : champ obligatoire.");
      if (s.length > n) throw fail(400, `${l} : ${n} caract\xE8res maximum.`);
      return s;
    }, mails = (v) => {
      let l = [...new Set([].concat(v || []).flatMap((x) => String(x).toLowerCase().split(/[\s,;]+/)).filter(Boolean))], bad = l.find((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      if (bad) throw fail(400, "Adresse e-mail invalide : " + bad.slice(0, 80));
      if (l.length > 10) throw fail(400, "10 adresses maximum.");
      return l;
    }, jours = (v) => {
      let l = [...new Set([].concat(v || []).map(Number))];
      if (!l.length || l.length > 8 || l.some((x) => !Number.isInteger(x) || x < 0 || x > 365)) throw fail(400, "Choisissez entre 1 et 8 d\xE9lais, de 0 \xE0 365 jours.");
      return l.sort((a, b) => b - a);
    }, nettoyer = (b) => {
      b = b || {};
      let o = {};
      return b.on !== void 0 && (o.on = !!b.on), b.mail !== void 0 && (o.mail = !!b.mail), b.days && [].concat(b.days).length && (o.days = jours(b.days)), b.objet && (o.objet = str(b.objet, 180, "Objet")), b.texte && (o.texte = str(b.texte, 3e3, "Texte")), b.emails && [].concat(b.emails).length && (o.emails = mails(b.emails)), o;
    };
    function regle(r) {
      if (!r || !r.unit) return { tz: R.TZ[(r || {}).tz] ? r.tz : TZ };
      if (!["hour", "day", "week", "month", "year"].includes(r.unit)) throw fail(400, "Fr\xE9quence inconnue.");
      let n = Number(r.n || 1);
      if (!Number.isInteger(n) || n < 1 || n > 365) throw fail(400, "Fr\xE9quence : nombre entre 1 et 365.");
      let o = { tz: R.TZ[r.tz] ? r.tz : TZ, unit: r.unit, n }, j = [...new Set([].concat(r.days || []).map(Number).filter((x) => x >= 1 && x <= 7))].sort();
      return r.unit === "week" && j.length && (o.days = j), o;
    }
    var routes = () => ({
      "GET rappels": async () => {
        let [l, g, shops, env, mail, cpt] = await Promise.all([D.q("cc_reminders", "order=active.desc,next_at.asc.nullslast,updated_at.desc&limit=500"), reglage(), D.q("cc_shops", "status=eq.active&select=id,name,period,price_xof,plan,next_due,end_date,start_date,reminders,status&limit=2000"), D.q("cc_emails", "or=(dedupe.like.renouv:*,dedupe.like.fin:*,dedupe.like.rappel:*,dedupe.like.abo:*)&select=id,recipient,subject,status,error,created_at,sent_at,delivered_at&order=created_at.desc&limit=60"), D.one("cc_settings", { key: "mail" }), D.q("cc_recipients", "active=is.true&select=email,kinds")]), auj = R.local(Date.now(), TZ).date;
        return { rappels: l, reglage: g, defaut: DEFAUT, prevus: shops.flatMap((p) => prevus(g, p, auj).map((x) => ({ ...x, id: p.id }))).sort((a, b) => a.le < b.le ? -1 : 1).slice(0, 80), envois: env, mail: { connecte: !!(mail && mail.value.vault), renouvellement: cpt.filter((x) => x.kinds.includes("payment")).map((x) => x.email), perso: cpt.filter((x) => x.kinds.includes("note")).map((x) => x.email) } };
      },
      "POST rappel/reglage": async (c) => {
        let b = c.body, h = Number(b.heure);
        if (!Number.isInteger(h) || h < 0 || h > 23) throw fail(400, "Heure invalide.");
        let v = { on: !!b.on, mail: !!b.mail, days: jours(b.days), heure: h, objet: str(b.objet, 180, "Objet", 3), texte: str(b.texte, 3e3, "Texte", 3) };
        return await D.up("cc_settings", { key: "rappels", value: v, updated_at: now() }, "key"), await c.audit("rappel.reglage"), { reglage: v };
      },
      "POST rappel/projet": async (c) => {
        let [p] = await D.upd("cc_projects", { id: id(c.body.id) }, { reminders: nettoyer(c.body.reminders), updated_at: now() });
        if (!p) throw fail(404, "Projet introuvable.");
        return await c.audit("rappel.projet", p), {};
      },
      "POST rappel/apercu": async (c) => {
        let g = await reglage(), p = c.body.id ? await D.one("cc_shops", { id: id(c.body.id) }) : null;
        if (!p) throw fail(404, "Choisissez un projet.");
        let r = pour(g, { reminders: nettoyer(c.body.reminders) }), d = p.next_due || R.local(Date.now(), TZ).date, j = joursAvant(d, R.local(Date.now(), TZ).date);
        return { objet: remplir(c.body.objet || r.objet, p, d, j), texte: remplir(c.body.texte || r.texte, p, d, j) };
      },
      "POST rappel/dates": async (c) => {
        let t = new Date(c.body.start_at);
        if (isNaN(t)) throw fail(400, "Date invalide.");
        let r = regle(c.body.rule), out = [], x = t.getTime() > Date.now() ? t.toISOString() : R.suivant(r, t.toISOString(), Date.now());
        for (let i = 0; x && i < 5 && !(c.body.end_at && x > new Date(c.body.end_at).toISOString()); i++)
          out.push(x), x = r.unit ? R.suivant(r, t.toISOString(), Date.parse(x)) : null;
        return { dates: out };
      },
      "POST rappel/save": async (c) => {
        let b = c.body, cur = b.id ? await D.one("cc_reminders", { id: id(b.id) }) : null;
        if (b.id && !cur) throw fail(404, "Rappel introuvable.");
        let t = new Date(b.start_at);
        if (!b.start_at || isNaN(t)) throw fail(400, "Choisissez la date et l\u2019heure.");
        let rule = regle(b.rule), end = b.end_at ? new Date(b.end_at) : null;
        if (end && (isNaN(end) || end <= t)) throw fail(400, "La fin doit \xEAtre apr\xE8s le premier rappel.");
        let nx = R.suivant(rule, t.toISOString(), Date.now() - 1e3), actif = b.active !== !1;
        if (actif && (!nx || end && nx > end.toISOString())) throw fail(400, "Cette date est d\xE9j\xE0 pass\xE9e.");
        let kind = ["libre", "renouvellement", "depense"].includes(b.kind) ? b.kind : "libre", r = { title: str(b.title, 160, "Titre", 1), body: str(b.body, 4e3, "Texte"), kind, project_id: b.project_id ? id(b.project_id) : null, account_id: b.account_id ? id(b.account_id) : null, amount: str(b.amount, 60, "Montant"), start_at: t.toISOString(), rule, end_at: end ? end.toISOString() : null, next_at: nx, active: actif, by_mail: b.by_mail !== !1, emails: mails(b.emails), updated_at: now() }, [x] = cur ? await D.upd("cc_reminders", { id: cur.id }, r) : await D.ins("cc_reminders", r);
        return await c.audit(cur ? "rappel.modifie" : "rappel.cree", null, { titre: r.title }), { rappel: x };
      },
      "POST rappel/etat": async (c) => {
        let x = await D.one("cc_reminders", { id: id(c.body.id) });
        if (!x) throw fail(404, "Rappel introuvable.");
        if (c.body.remove)
          return await D.del("cc_reminders", { id: x.id }), await c.audit("rappel.supprime", null, { titre: x.title }), {};
        let on = !!c.body.active, nx = on ? R.suivant(x.rule, x.start_at, Date.now()) : x.next_at;
        if (on && !nx) throw fail(400, "La date de ce rappel est pass\xE9e : modifiez-la.");
        return await D.upd("cc_reminders", { id: x.id }, { active: on, next_at: nx, updated_at: now() }), {};
      }
    });
    module.exports = { passer, projets, perso, routes, nettoyer, prevus, pour, remplir, DEFAUT };
  }
});

// lib/centre/domaines.js
var require_domaines = __commonJS({
  "lib/centre/domaines.js"(exports, module) {
    "use strict";
    var D = require_db(), X = require_alerts(), R = require_rythme(), { fail } = D, now = () => (/* @__PURE__ */ new Date()).toISOString(), JOUR = 864e5, TZ = "Africa/Dakar", auj = () => R.local(Date.now(), TZ).date, UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/, id = (v) => {
      if (!UUID.test(String(v || ""))) throw fail(400, "R\xE9f\xE9rence invalide.");
      return String(v);
    }, str = (v, n, l, min = 0) => {
      let s = String(v ?? "").trim();
      if (s.length < min) throw fail(400, l + " : champ obligatoire.");
      if (s.length > n) throw fail(400, `${l} : ${n} caract\xE8res maximum.`);
      return s;
    }, frd = (d) => String(d).slice(0, 10).split("-").reverse().join("/"), dansJ = (d, a = auj()) => Math.round((Date.parse(d) - Date.parse(a)) / JOUR), delai = (j) => j < 0 ? `a expir\xE9 il y a ${-j} jour${j < -1 ? "s" : ""}` : j === 0 ? "expire aujourd\u2019hui" : j === 1 ? "expire demain" : `expire dans ${j} jours`, DEFAUT = { on: !0, mail: !0, days: [60, 30, 15, 7, 1], heure: 8 }, STATUTS = ["actif", "attente", "suspendu", "transfert", "expire", "a_verifier"], reglage = async () => {
      let r = await D.one("cc_settings", { key: "rappels_domaines" });
      return { ...DEFAUT, ...r && r.value || {} };
    }, jours = (v) => {
      let l = [...new Set([].concat(v || []).map(Number))];
      if (!l.length || l.length > 8 || l.some((x) => !Number.isInteger(x) || x < 0 || x > 365)) throw fail(400, "Choisissez entre 1 et 8 d\xE9lais, de 0 \xE0 365 jours.");
      return l.sort((a, b) => b - a);
    }, mails = (v) => {
      let l = [...new Set([].concat(v || []).flatMap((x) => String(x).toLowerCase().split(/[\s,;]+/)).filter(Boolean))], bad = l.find((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      if (bad) throw fail(400, "Adresse e-mail invalide : " + bad.slice(0, 80));
      if (l.length > 10) throw fail(400, "10 adresses maximum.");
      return l;
    }, alertes = (b) => {
      b = b || {};
      let o = {};
      return b.on !== void 0 && (o.on = !!b.on), b.mail !== void 0 && (o.mail = !!b.mail), b.days && [].concat(b.days).length && (o.days = jours(b.days)), b.emails && [].concat(b.emails).length && (o.emails = mails(b.emails)), o;
    };
    function nom(v) {
      let s = str(v, 260, "Nom du domaine", 3).toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#:]/)[0].replace(/\.$/, "").replace(/^www\./, "");
      try {
        s = new URL("https://" + s).hostname;
      } catch {
        throw fail(400, "Nom de domaine invalide. Exemple : exemple.com");
      }
      if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(s) || s.length > 253 || /^[\d.]+$/.test(s)) throw fail(400, "Nom de domaine invalide. Exemple : exemple.com");
      return s;
    }
    var dateOu = (v, l) => {
      if (!v) return null;
      if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw fail(400, l + " : date invalide.");
      return v;
    }, boot = null, lire = (u) => fetch(u, { headers: { Accept: "application/rdap+json, application/json", "User-Agent": "221-digital-centre" }, redirect: "follow", signal: AbortSignal.timeout(8e3) });
    async function base(tld) {
      if (D.env("CC_RDAP")) return D.env("CC_RDAP") + "/";
      if (!boot || Date.now() - boot.t > JOUR) {
        let r = await lire("https://data.iana.org/rdap/dns.json");
        if (!r.ok) throw new Error("liste");
        boot = { t: Date.now(), s: (await r.json()).services };
      }
      let x = boot.s.find(([l]) => l.includes(tld)), u = x && x[1].find((y) => y.startsWith("https://"));
      return u ? u.replace(/\/?$/, "/") : null;
    }
    async function registre(n) {
      let le = now();
      try {
        let b = await base(n.split(".").pop());
        if (!b) return { etat: "indisponible", raison: "Cette extension n\u2019a pas de registre public consultable.", le };
        let r = await lire(b + "domain/" + encodeURIComponent(n));
        if (r.status === 404) return { etat: "introuvable", raison: "Aucun enregistrement de ce nom au registre.", le };
        if (!r.ok) return { etat: "indisponible", raison: `Le registre a refus\xE9 la lecture (${r.status}).`, le };
        let j = await r.json(), ev = (k) => {
          let e = (j.events || []).find((y) => y.eventAction === k);
          return e && !isNaN(Date.parse(e.eventDate)) ? new Date(e.eventDate).toISOString().slice(0, 10) : null;
        }, en = (j.entities || []).find((y) => (y.roles || []).includes("registrar")), fn = en && ((en.vcardArray || [])[1] || []).find((y) => y[0] === "fn");
        return { etat: "ok", expire: ev("expiration"), cree: ev("registration"), bureau: String(fn && fn[3] || "").slice(0, 120), serveurs: (j.nameservers || []).map((y) => String(y.ldhName || "").toLowerCase()).filter(Boolean).slice(0, 6), le };
      } catch (e) {
        return { etat: "indisponible", raison: e.name === "TimeoutError" ? "Le registre n\u2019a pas r\xE9pondu \xE0 temps." : "Le registre est injoignable pour l\u2019instant.", le };
      }
    }
    async function verifier(d) {
      let r = await registre(d.name), garde = r.etat === "indisponible" && (d.registry || {}).etat === "ok" ? { ...d.registry, echec: r.raison, essai: r.le } : r, [x] = await D.upd("cc_domains", { id: d.id }, { registry: garde, checked_at: now() });
      return r.etat === "ok" && r.expire && d.expires_on && Math.abs(dansJ(r.expire, d.expires_on)) > 1 && await D.ins("cc_notifications", { kind: "domain", severity: "warning", title: `${d.name} : le registre indique une autre date`, body: `Fiche : ${frd(d.expires_on)}. Registre : ${frd(r.expire)}.`, project_id: d.project_id, dedupe: `dreg:${d.id}:${d.expires_on}:${r.expire}` }, "dedupe"), x;
    }
    var montant = (d) => d.price == null ? "non renseign\xE9" : Number(d.price).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ") + " " + (d.currency === "XOF" ? "F CFA" : d.currency);
    async function rappels() {
      let g = await reglage(), l = R.local(Date.now(), TZ);
      if (!g.on || l.min < g.heure * 60) return 0;
      let n = 0, [ds, rs, ps] = await Promise.all([D.q("cc_domains", `archived_at=is.null&expires_on=gte.${new Date(Date.parse(l.date) - 2 * JOUR).toISOString().slice(0, 10)}&expires_on=lte.${new Date(Date.parse(l.date) + 366 * JOUR).toISOString().slice(0, 10)}&limit=1000`), D.q("cc_registrars", "select=id,name,panel"), D.q("cc_projects", "deleted_at=is.null&select=id,name&limit=2000")]);
      for (let d of ds) {
        let a = { ...g, ...d.alerts || {} };
        if (a.on === !1) continue;
        let j = dansJ(d.expires_on, l.date), t = j < 0 ? "x" : [...a.days].sort((x2, y) => x2 - y).find((x2) => x2 === j || x2 === j + 1);
        if (t === void 0) continue;
        let f = rs.find((x2) => x2.id === d.registrar_id), p = ps.find((x2) => x2.id === d.project_id), key = `domaine:${d.id}:${d.expires_on}:${t}`, titre = `${d.name} ${delai(j)}`, [x] = await D.ins("cc_notifications", { kind: "domain", severity: j <= 7 ? "critical" : "warning", title: titre, body: [`Le ${frd(d.expires_on)}`, f && "chez " + f.name, d.price != null && montant(d)].filter(Boolean).join(", "), project_id: d.project_id, dedupe: key }, "dedupe");
        if (!x || (n++, a.mail === !1)) continue;
        let corps = `Le nom de domaine ${d.name} ${delai(j)}.

Date d\u2019expiration : ${frd(d.expires_on)}
Fournisseur : ${f ? f.name : "non renseign\xE9"}
Prix de renouvellement : ${montant(d)}
Projet : ${p ? p.name : "aucun"}
Renouvellement automatique : ${d.auto_renew === !0 ? "oui, d\u2019apr\xE8s votre fiche" : d.auto_renew === !1 ? "non" : "\xE0 v\xE9rifier"}${f && f.panel ? `

Renouveler chez le fournisseur : ` + f.panel : ""}
Ouvrir la fiche : https://www.221.digital/admin?=1#/domaines`, o = { kind: "payment", severity: j <= 7 ? "critical" : "warning", subject: "Domaine \xE0 renouveler \u2014 " + titre, body: corps };
        await X.mail({ ...o, dedupe: key });
        let plus = (a.emails || []).map((e) => ({ recipient: e, ...o, dedupe: key + ":" + e }));
        plus.length && await D.ins("cc_emails", plus, "dedupe");
      }
      return n;
    }
    async function passer(fin) {
      let n = await rappels(), l = await D.q("cc_domains", `archived_at=is.null&or=(checked_at.is.null,checked_at.lt.${new Date(Date.now() - 7 * JOUR).toISOString()})&order=checked_at.asc.nullsfirst&limit=3`);
      for (let d of l) (!fin || Date.now() < fin) && await verifier(d);
      return n;
    }
    var un = async (v) => {
      let d = await D.one("cc_domains", { id: id(v) });
      if (!d) throw fail(404, "Domaine introuvable.");
      return d;
    }, lien = (v, l) => {
      let s = str(v, 300, l);
      if (!s) return "";
      let u;
      try {
        u = new URL(/^https?:/i.test(s) ? s : "https://" + s);
      } catch {
        throw fail(400, l + " : adresse invalide.");
      }
      if (u.protocol !== "https:" || !u.hostname.includes(".")) throw fail(400, l + " : une adresse https est attendue.");
      return u.href;
    }, projet = async (v) => {
      if (!v) return null;
      let p = await D.one("cc_projects", { id: id(v) }, "select=id,name,deleted_at");
      if (!p || p.deleted_at) throw fail(404, "Projet introuvable.");
      return p;
    }, routes = () => ({
      "GET domaines": async () => {
        let [d, f, g, m, c, e] = await Promise.all([D.q("cc_domains", "order=archived_at.asc.nullsfirst,expires_on.asc.nullslast,name&limit=1000"), D.q("cc_registrars", "order=builtin.asc.nullslast,name"), reglage(), D.one("cc_settings", { key: "mail" }), D.q("cc_recipients", "active=is.true&select=email,kinds"), D.q("cc_emails", "dedupe=like.domaine:*&select=id,recipient,subject,status,error,created_at,sent_at,delivered_at&order=created_at.desc&limit=30")]);
        return { domaines: d, fournisseurs: f, reglage: g, aujourdhui: auj(), envois: e, mail: { connecte: !!(m && m.value.vault), adresses: c.filter((x) => x.kinds.includes("payment")).map((x) => x.email) } };
      },
      "POST domaine/save": async (c) => {
        let b = c.body, cur = b.id ? await un(b.id) : null, p = await projet(b.project_id), n = nom(b.name), f = b.registrar_id ? await D.one("cc_registrars", { id: id(b.registrar_id) }) : null;
        if (b.registrar_id && !f) throw fail(404, "Fournisseur introuvable.");
        let same = await D.one("cc_domains", { name: n }, "select=id,archived_at");
        if (same && (!cur || same.id !== cur.id)) throw fail(409, `${n} est d\xE9j\xE0 enregistr\xE9${same.archived_at ? ", dans les archives" : ""}.`);
        let px = b.price === "" || b.price == null ? null : Number(String(b.price).replace(",", ".").replace(/\s/g, ""));
        if (px !== null && (!isFinite(px) || px < 0 || px > 1e9)) throw fail(400, "Prix de renouvellement invalide.");
        let r = { name: n, project_id: p ? p.id : null, registrar_id: f ? f.id : null, status: STATUTS.includes(b.status) ? b.status : "actif", expires_on: dateOu(b.expires_on, "Expiration"), price: px, currency: /^[A-Z]{3}$/.test(b.currency || "") ? b.currency : "XOF", auto_renew: b.auto_renew === !0 ? !0 : b.auto_renew === !1 ? !1 : null, note: str(b.note, 4e3, "Informations"), alerts: alertes(b.alerts), updated_at: now(), ...cur && cur.name !== n ? { registry: {}, checked_at: null } : {} }, [d] = cur ? await D.upd("cc_domains", { id: cur.id }, r) : await D.ins("cc_domains", r);
        return await c.audit(cur ? "domaine.modifie" : "domaine.ajoute", p, { nom: n }), (!cur || cur.name !== n) && (d = await verifier(d).catch(() => d)), { domaine: d };
      },
      "POST domaine/etat": async (c) => {
        let d = await un(c.body.id), a = !!c.body.archiver, [x] = await D.upd("cc_domains", { id: d.id }, { archived_at: a ? d.archived_at || now() : null, updated_at: now() });
        return await c.audit(a ? "domaine.archive" : "domaine.restaure", null, { nom: d.name }), { domaine: x };
      },
      "POST domaine/supprimer": async (c) => {
        let d = await un(c.body.id);
        if (String(c.body.confirm || "").trim().toLowerCase() !== d.name) throw fail(400, "Saisissez exactement : " + d.name);
        return await D.del("cc_domains", { id: d.id }), await c.audit("domaine.supprime", null, { nom: d.name }), { domaine: d };
      },
      "POST domaine/verifier": async (c) => {
        if (c.body.id) return { domaine: await verifier(await un(c.body.id)) };
        let l = await D.q("cc_domains", "archived_at=is.null&order=checked_at.asc.nullsfirst&limit=12");
        return await Promise.all(l.map((d) => verifier(d).catch(() => {
        }))), { nombre: l.length };
      },
      "POST domaine/alertes": async (c) => {
        let b = c.body, v = { on: !!b.on, mail: !!b.mail, days: jours(b.days), heure: (await reglage()).heure };
        return await D.up("cc_settings", { key: "rappels_domaines", value: v, updated_at: now() }, "key"), await c.audit("domaine.alertes"), { reglage: v };
      },
      "POST fournisseur/save": async (c) => {
        let b = c.body, cur = b.id ? await D.one("cc_registrars", { id: id(b.id) }) : null;
        if (b.id && !cur) throw fail(404, "Fournisseur introuvable.");
        let n = str(b.name, 60, "Nom du fournisseur", 2);
        if ((await D.q("cc_registrars", "select=id,name")).some((x) => x.name.toLowerCase() === n.toLowerCase() && (!cur || x.id !== cur.id))) throw fail(409, "Ce fournisseur existe d\xE9j\xE0.");
        let logo = String(b.logo || "");
        if (logo && (!/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 9e4)) throw fail(400, "Logo invalide ou trop lourd.");
        let r = { name: cur && cur.builtin ? cur.name : n, logo: cur && cur.builtin ? "" : logo, site: lien(b.site, "Site"), panel: lien(b.panel, "Page de gestion"), note: str(b.note, 400, "Informations") }, [f] = cur ? await D.upd("cc_registrars", { id: cur.id }, r) : await D.ins("cc_registrars", r);
        return await c.audit(cur ? "domaine.fournisseur_modifie" : "domaine.fournisseur_ajoute", null, { nom: r.name }), { fournisseur: f };
      },
      "POST fournisseur/supprimer": async (c) => {
        let f = await D.one("cc_registrars", { id: id(c.body.id) });
        if (!f) throw fail(404, "Fournisseur introuvable.");
        if (f.builtin) throw fail(400, f.name + " reste toujours disponible.");
        if ((await D.q("cc_domains", `registrar_id=eq.${f.id}&select=id&limit=1`)).length) throw fail(409, "Ce fournisseur est utilis\xE9 par un domaine. Changez d\u2019abord le fournisseur de ce domaine.");
        return await D.del("cc_registrars", { id: f.id }), await c.audit("domaine.fournisseur_retire", null, { nom: f.name }), {};
      }
    });
    module.exports = { routes, passer, rappels, registre, verifier, nom, DEFAUT };
  }
});

// lib/centre/commerce.js
var require_commerce = __commonJS({
  "lib/centre/commerce.js"(exports, module) {
    "use strict";
    var D = require_db(), H = require_health(), R = require_rythme(), { fail } = D, JOUR = 864e5, NOM = /^[a-zA-Z_]\w{0,62}$/, MES = ["commandes", "inscriptions", "visites"], L = { commandes: "Commandes", inscriptions: "Inscriptions", visites: "Visites" };
    function nettoyer(b) {
      let o = {};
      for (let k of MES) {
        let x = (b || {})[k];
        if (!x || !x.table) continue;
        let r = { table: String(x.table), date: String(x.date || "created_at") };
        k === "commandes" && (r.montant = String(x.montant || ""), r.statut = String(x.statut || ""), r.exclus = [].concat(x.exclus || []).map((y) => String(y).trim().slice(0, 40)).filter(Boolean).slice(0, 8));
        for (let y of ["table", "date", "montant", "statut"]) if (r[y] && !NOM.test(r[y])) throw fail(400, `${L[k]} : nom de colonne ou de table invalide.`);
        if (r.exclus && r.exclus.some((y) => /["\\(),]/.test(y))) throw fail(400, "\xC9tats exclus : caract\xE8res invalides.");
        o[k] = r;
      }
      return o;
    }
    function fenetres(from, to) {
      let a = Date.parse(from + "T00:00:00Z"), auj = R.local(Date.now(), "Africa/Dakar").date, b = to >= auj ? Date.now() : Date.parse(to + "T00:00:00Z") + JOUR, n = Math.round((Date.parse(to) - Date.parse(from)) / JOUR) + 1, i = (t) => new Date(t).toISOString();
      return { now: [i(a), i(b)], prev: [i(a - n * JOUR), i(b - n * JOUR)] };
    }
    async function neon(cle, cfg, F) {
      let u = new URL(cle);
      if (!/\.neon\.tech$/.test(u.hostname) && !D.env("CC_BASE_ESSAI")) throw fail(400, "H\xF4te Neon non reconnu.");
      let sql = require_postgres()(cle, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: D.env("CC_BASE_ESSAI") ? !1 : "require", prepare: !1, onnotice() {
      } });
      try {
        return await sql.begin("read only", async (t) => {
          await t`set local statement_timeout = '7s'`;
          let out = {};
          for (let [k, c] of Object.entries(cfg)) {
            out[k] = {};
            for (let [p, [a, b]] of Object.entries(F)) {
              let [r] = await t`select count(*)::int n, ${c.montant ? t`coalesce(sum(${t(c.montant)}), 0)::float8` : t`null::float8`} total from ${t(c.table)} where ${t(c.date)} >= ${a} and ${t(c.date)} < ${b} ${c.statut && c.exclus.length ? t`and ${t(c.statut)}::text not in ${t(c.exclus)}` : t``}`;
              out[k][p] = { n: r.n, ...c.montant ? { total: r.total } : {} };
            }
          }
          return out;
        });
      } finally {
        await sql.end({ timeout: 1 }).catch(() => {
        });
      }
    }
    async function supabase(p, cle, cfg, F) {
      let u = await H.safeUrl(p.db_url), out = {}, h = { apikey: cle, Authorization: "Bearer " + cle, Prefer: "count=exact" };
      return await Promise.all(Object.entries(cfg).flatMap(([k, c]) => (out[k] = {}, Object.entries(F).map(async ([w, [a, b]]) => {
        let f = `${D.e(c.date)}=gte.${D.e(a)}&${D.e(c.date)}=lt.${D.e(b)}${c.statut && c.exclus.length ? `&${D.e(c.statut)}=not.in.(${c.exclus.map((y) => D.e('"' + y + '"')).join(",")})` : ""}`, n = null, total = 0, i = 0;
        do {
          let r = await fetch(`${u.origin}/rest/v1/${D.e(c.table)}?select=${D.e(c.montant || c.date)}&${f}&order=${D.e(c.date)}&offset=${i}&limit=${c.montant ? 1e3 : 1}`, { headers: h, signal: AbortSignal.timeout(7e3) });
          if (!r.ok) throw Object.assign(new Error("lecture"), { code: r.status });
          let l = await r.json();
          n = Number(String(r.headers.get("content-range") || "").split("/")[1]), Number.isFinite(n) || (n = i + l.length), c.montant && (total += l.reduce((x, y) => x + Number(y[c.montant] || 0), 0)), i += 1e3;
        } while (c.montant && i < n && i < 1e4);
        out[k][w] = { n, ...c.montant ? n > 1e4 ? { partiel: !0 } : { total } : {} };
      })))), out;
    }
    var memo = /* @__PURE__ */ new Map();
    async function lireUn(p, from, to) {
      let cfg = nettoyer((p.settings || {}).commerce), base = { id: p.id, name: p.name };
      if (!["neon", "supabase"].includes(p.db_kind)) return { ...base, etat: "base" };
      if (!(p.secrets || {}).database) return { ...base, etat: "cle" };
      if (!Object.keys(cfg).length) return { ...base, etat: "tables" };
      let key = [p.id, from, to, p.updated_at].join(), m = memo.get(key);
      if (m && Date.now() - m.t < 45e3) return m.v;
      let v;
      try {
        let cle = await D.rpc("cc_secret_get", { p_project: p.id, p_kind: "database" }), F = fenetres(from, to);
        v = { ...base, etat: "ok", le: (/* @__PURE__ */ new Date()).toISOString(), ...p.db_kind === "neon" ? await neon(cle, cfg, F) : await supabase(p, cle, cfg, F) };
      } catch (e) {
        v = { ...base, etat: "erreur", raison: e.pub ? e.message : e.code === "42P01" || e.code === 404 ? "Table introuvable" : e.code === "42703" || e.code === 400 ? "Colonne introuvable" : e.code === 401 || e.code === 403 || e.code === "42501" || e.code === "28P01" ? "Acc\xE8s refus\xE9 par la base" : "La base ne r\xE9pond pas" };
      }
      return memo.set(key, { t: Date.now(), v }), memo.size > 200 && memo.delete(memo.keys().next().value), v;
    }
    async function schema(p) {
      if (!(p.secrets || {}).database) throw fail(400, "Enregistrez d\u2019abord la cl\xE9 de la base dans les connexions du projet.");
      let cle = await D.rpc("cc_secret_get", { p_project: p.id, p_kind: "database" }), T = {};
      try {
        if (p.db_kind === "neon") {
          let sql = require_postgres()(cle, { max: 1, connect_timeout: 8, idle_timeout: 1, ssl: D.env("CC_BASE_ESSAI") ? !1 : "require", prepare: !1, onnotice() {
          } });
          try {
            for (let r of await sql`select table_name t, column_name c, data_type y from information_schema.columns where table_schema = 'public' order by 1, ordinal_position limit 5000`) (T[r.t] = T[r.t] || []).push([r.c, /timestamp|date/.test(r.y) ? "date" : /int|numeric|double|real/.test(r.y) ? "nombre" : "texte"]);
          } finally {
            await sql.end({ timeout: 1 }).catch(() => {
            });
          }
        } else {
          let u = await H.safeUrl(p.db_url), r = await fetch(u.origin + "/rest/v1/", { headers: { apikey: cle, Authorization: "Bearer " + cle }, signal: AbortSignal.timeout(8e3) });
          if (!r.ok) throw fail(400, "La cl\xE9 enregistr\xE9e ne permet pas de lire la liste des tables. Il faut la cl\xE9 serveur.");
          for (let [t, d] of Object.entries((await r.json()).definitions || {})) T[t] = Object.entries(d.properties || {}).map(([c, x]) => [c, /timestamp|date/.test(x.format || "") ? "date" : ["integer", "number"].includes(x.type) ? "nombre" : "texte"]);
        }
      } catch (e) {
        throw e.pub ? e : fail(502, "La base ne r\xE9pond pas ou refuse cet acc\xE8s.");
      }
      return Object.entries(T).filter(([t]) => NOM.test(t)).map(([t, c]) => ({ t, c })).slice(0, 300);
    }
    var id = (v) => {
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(String(v || ""))) throw fail(400, "R\xE9f\xE9rence invalide.");
      return v;
    }, dat = (v) => {
      if (!/^\d{4}-\d\d-\d\d$/.test(v || "") || isNaN(Date.parse(v))) throw fail(400, "Date invalide.");
      return v;
    }, shop = async (v) => {
      let s = await D.one("cc_shops", { id: id(v) });
      if (!s) throw fail(404, "Projet introuvable.");
      return s;
    }, routes = () => ({
      "GET commerce": async (c) => {
        let from = dat(c.query.get("from")), to = dat(c.query.get("to"));
        if (from > to || Date.parse(to) - Date.parse(from) > 1100 * JOUR) throw fail(400, "P\xE9riode invalide.");
        let l = c.query.get("project") ? [await shop(c.query.get("project"))] : await D.q("cc_shops", "status=in.(active,suspended)&access_mode=neq.interne&select=id,name,db_kind,db_url,secrets,settings,updated_at&order=name&limit=300"), out = [];
        for (let i = 0; i < l.length; i += 6) out.push(...await Promise.all(l.slice(i, i + 6).map((p) => lireUn(p, from, to))));
        return { boutiques: out, le: (/* @__PURE__ */ new Date()).toISOString() };
      },
      "GET commerce/tables": async (c) => ({ tables: await schema(await shop(c.query.get("id"))) }),
      "POST commerce/save": async (c) => {
        let s = await shop(c.body.id), v = nettoyer(c.body.commerce);
        return await D.upd("cc_projects", { id: s.id }, { settings: { ...s.settings, commerce: v }, updated_at: (/* @__PURE__ */ new Date()).toISOString() }), await c.audit("boutique.statistiques", s), { essai: await lireUn({ ...s, settings: { ...s.settings, commerce: v }, updated_at: Date.now() }, R.local(Date.now(), "Africa/Dakar").date, R.local(Date.now(), "Africa/Dakar").date) };
      }
    });
    module.exports = { routes, nettoyer, fenetres, lireUn };
  }
});

// schema.js
var require_schema = __commonJS({
  "schema.js"(exports, module) {
    (function(root, factory) {
      typeof module == "object" && module.exports ? module.exports = factory() : root.Schema221 = factory();
    })(typeof self < "u" ? self : exports, function() {
      "use strict";
      let FIXED_ANCHORS = ["accueil", "services", "pourquoi", "methode", "temoignages", "chiffres", "references", "footer"], ANCHOR_LABELS = { accueil: "Accueil (pr\xE9sentation principale)", services: "Services", pourquoi: "Pourquoi nous choisir", methode: "Notre m\xE9thode", temoignages: "T\xE9moignages", chiffres: "Chiffres cl\xE9s", references: "Ils nous ont fait confiance (logos)", footer: "Pied de page" }, STATUSES = ["draft", "library", "published", "archived"], COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|var\(--[a-z-]+\)|)$/i;
      function cleanHtml(html) {
        return String(html || "").slice(0, 2e5).replace(/<\s*(script|iframe|object|embed|link|meta|base|form|frame|frameset|applet)\b[\s\S]*?(<\s*\/\s*\1\s*>|$)/gi, "").replace(/<\s*(script|iframe|object|embed|link|meta|base|form|input|frame|applet)\b[^>]*>/gi, "").replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/(href|src|xlink:href|action|formaction|srcdoc)\s*=\s*("|')?\s*(javascript|vbscript|data:text\/html)[^"'>\s]*("|')?/gi, '$1="#"');
      }
      function cleanCss(css) {
        return String(css || "").slice(0, 1e5).replace(/<\/?style[^>]*>/gi, "").replace(/@import[^;]*;?/gi, "").replace(/expression\s*\(|behavior\s*:|-moz-binding\s*:|javascript\s*:/gi, "").replace(/url\(\s*(['"]?)\s*(?!https:|data:image\/(png|jpe?g|webp|gif);|\/api\/media\/)[^)]*\)/gi, "url()");
      }
      let str = (v, n) => String(v ?? "").slice(0, n || 5e3), num = (v, a, b, d) => {
        let n = parseInt(v, 10);
        return Math.min(b, Math.max(a, isNaN(n) ? d : n));
      }, okUrl = (u) => u === "" || /^(https?:\/\/|\/api\/media\/|mailto:|tel:|#|\/[^\/])/i.test(u) || u === "/";
      function bad(msg) {
        let e = new Error(msg);
        return e.status = 422, e.code = "invalid", e;
      }
      function img(v, opts, where) {
        if (v = str(v, 4e6), !v) return "";
        if (v.startsWith("data:image/")) {
          if (opts.strict && v.length > 3e5) throw bad("Image non externalis\xE9e (" + where + ") : envoyez-la d'abord via le service de m\xE9dias.");
          return v;
        }
        if (v.startsWith("@") || v.startsWith("/api/media/") || /^https:\/\//i.test(v)) return v;
        if (opts.strict) throw bad("R\xE9f\xE9rence d'image invalide (" + where + ").");
        return "";
      }
      function url(v, opts, n) {
        let u = str(v, n || 800);
        if (okUrl(u)) return u;
        if (opts.strict) throw bad("Lien invalide.");
        return "";
      }
      function normalizeSection(s, opts) {
        if (opts = opts || {}, !s || typeof s != "object" || !s.id) {
          if (opts.strict) throw bad("Section invalide.");
          return null;
        }
        let c = s.content || {}, st = s.style || {}, v = s.visibility || {}, cd = s.code || {};
        return {
          id: str(s.id, 60),
          name: str(s.name, 120) || "Section",
          kind: s.kind === "code" ? "code" : "blocks",
          variant: str(s.variant, 30) || "text",
          status: STATUSES.includes(s.status) ? s.status : "draft",
          template: str(s.template, 40),
          content: {
            eyebrow: str(c.eyebrow, 200),
            title: str(c.title, 400),
            subtitle: str(c.subtitle, 800),
            text: str(c.text, 8e3),
            image: img(c.image, opts, "section"),
            imageAlt: str(c.imageAlt, 200),
            buttons: (Array.isArray(c.buttons) ? c.buttons : []).slice(0, 4).map((b) => ({ label: str(b && b.label, 80), url: url(b && b.url, opts), style: b && b.style === "ghost" ? "ghost" : "primary" })),
            columns: num(c.columns, 1, 4, 3),
            items: (Array.isArray(c.items) ? c.items : []).slice(0, 40).map((i) => (i = i || {}, { icon: str(i.icon, 8), title: str(i.title, 300), text: str(i.text, 3e3), image: img(i.image, opts, "\xE9l\xE9ment"), value: str(i.value, 40), label: str(i.label, 200), url: url(i.url, opts), sub: str(i.sub, 200), rating: num(i.rating, 0, 5, 0) }))
          },
          style: {
            align: ["left", "center", "right"].includes(st.align) ? st.align : "left",
            bg: COLOR.test(st.bg || "") && st.bg || "",
            color: COLOR.test(st.color || "") && st.color || "",
            accent: COLOR.test(st.accent || "") && st.accent || "",
            bgImage: img(st.bgImage, opts, "arri\xE8re-plan"),
            overlay: num(st.overlay, 0, 90, 0),
            padY: num(st.padY, 0, 240, 72),
            padX: num(st.padX, 0, 200, 0),
            gap: num(st.gap, 0, 80, 24),
            maxWidth: num(st.maxWidth, 320, 2e3, 1180),
            minHeight: num(st.minHeight, 0, 1200, 0),
            radius: num(st.radius, 0, 48, 16),
            imagePos: st.imagePos === "left" ? "left" : "right"
          },
          visibility: { desktop: v.desktop !== !1, mobile: v.mobile !== !1 },
          code: { html: cleanHtml(cd.html), css: cleanCss(cd.css), height: num(cd.height, 0, 3e3, 0) },
          updatedAt: +s.updatedAt || 0,
          publishedAt: +s.publishedAt || 0,
          history: (Array.isArray(s.history) ? s.history : []).slice(0, 15).map((h) => ({ t: +(h && h.t) || 0, label: str(h && h.label, 100), snapshot: h && h.snapshot && typeof h.snapshot == "object" ? h.snapshot : null }))
        };
      }
      function normalizeLayout(layout, sections) {
        let pub = new Set((sections || []).filter((s) => s.status === "published").map((s) => s.id)), seen = /* @__PURE__ */ new Set(), lay = [];
        for (let x0 of Array.isArray(layout) ? layout : []) {
          let x = String(x0);
          seen.has(x) || (FIXED_ANCHORS.includes(x) || pub.has(x)) && (seen.add(x), lay.push(x));
        }
        for (let a of FIXED_ANCHORS) seen.has(a) || (seen.add(a), lay.push(a));
        for (let id of pub) if (!seen.has(id)) {
          let fi = lay.indexOf("footer");
          lay.splice(fi < 0 ? lay.length : fi, 0, id), seen.add(id);
        }
        let pos = lay.map((x, i) => FIXED_ANCHORS.includes(x) ? i : -1).filter((i) => i >= 0);
        return FIXED_ANCHORS.forEach((a, k) => {
          lay[pos[k]] = a;
        }), lay;
      }
      function defaultSettings() {
        return normalizeSettings({});
      }
      let marque = (m) => {
        let v = (x) => /^\/api\/media\/[a-f0-9]{20}\.\w+$/.test(x || "") ? x : "";
        return m && v(m.sombre) ? { orig: v(m.orig), clair: v(m.clair), sombre: v(m.sombre) } : null;
      };
      function normalizeSettings(s) {
        s = s || {};
        let pub = s.public || {}, prv = s.private || {}, idn = pub.identity || {}, seo = pub.seo || {}, pb = pub.publication || {}, fm = pub.forms || {}, sd = prv.sectionDefaults || {};
        return {
          public: {
            identity: { name: str(idn.name, 120), tagline: str(idn.tagline, 200), email: str(idn.email, 160), phone: str(idn.phone, 60), whatsapp: str(idn.whatsapp, 60), address: str(idn.address, 240), themeColor: /^#[0-9a-f]{6}$/i.test(idn.themeColor || "") ? idn.themeColor : "", logo: marque(idn.logo), symbole: marque(idn.symbole) },
            seo: { title: str(seo.title, 160), description: str(seo.description, 400), keywords: str(seo.keywords, 400), ogImage: str(seo.ogImage, 400), canonical: /^(https?:\/\/[^\s]+)?$/.test(seo.canonical || "") ? str(seo.canonical, 300) : "", noindex: !!seo.noindex, jsonLd: !!seo.jsonLd, robotsExtra: str(seo.robotsExtra, 2e3) },
            publication: { pollSeconds: num(pb.pollSeconds, 10, 300, 30), maintenance: !!pb.maintenance, maintenanceTitle: str(pb.maintenanceTitle, 160), maintenanceText: str(pb.maintenanceText, 600) },
            forms: { serviceId: str(fm.serviceId, 80), templateId: str(fm.templateId, 80), publicKey: str(fm.publicKey, 80), toEmail: str(fm.toEmail, 160) }
          },
          private: {
            sectionDefaults: { status: STATUSES.includes(sd.status) ? sd.status : "draft", padY: num(sd.padY, 0, 240, 72), align: ["left", "center", "right"].includes(sd.align) ? sd.align : "left" },
            notes: str(prv.notes, 4e3)
          }
        };
      }
      return { FIXED_ANCHORS, ANCHOR_LABELS, STATUSES, cleanHtml, cleanCss, normalizeSection, normalizeLayout, normalizeSettings, defaultSettings, bad };
    });
  }
});

// lib/content.js
var require_content = __commonJS({
  "lib/content.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), { getJSON, putJSON, store, updateJSON, apres } = require_store(), P_CONTENT = "content/site.json", MAX_VERSIONS = 60, sha1 = (b) => crypto.createHash("sha1").update(b).digest("hex"), S = require_schema(), { cleanHtml, cleanCss, normalizeSettings } = S, bad = S.bad;
    function validateImageRef(v, where) {
      if (v = String(v ?? ""), !v) return "";
      if (v.startsWith("data:image/")) {
        if (v.length > 3e5) throw bad("Image non externalis\xE9e (" + where + ") : envoyez-la d'abord via le service de m\xE9dias.");
        return v;
      }
      if (v.startsWith("@") || v.startsWith("/api/media/") || /^https:\/\//i.test(v)) return v;
      throw bad("R\xE9f\xE9rence d'image invalide (" + where + ").");
    }
    function validateContent(d) {
      if (!d || typeof d != "object" || Array.isArray(d)) throw bad("Les donn\xE9es doivent \xEAtre un objet.");
      for (let k of ["logos", "projects", "clients", "reviews"]) if (d[k] !== void 0 && !Array.isArray(d[k])) throw bad("Le champ \xAB " + k + " \xBB doit \xEAtre une liste.");
      for (let p of d.projects || []) {
        if (!p || typeof p.url != "string" || !/^https?:\/\//i.test(p.url)) throw bad("Un projet a une adresse invalide (http/https obligatoire).");
        validateImageRef(p.img, "projet");
      }
      for (let l of d.logos || []) for (let k of ["src", "orig", "clair", "sombre"]) validateImageRef(l[k], "logo");
      for (let c of d.clients || []) for (let k of ["logo", "orig", "clair", "sombre"]) validateImageRef(c[k], "client");
      if (validateImageRef(d.hero, "hero"), d.sections !== void 0) {
        if (!Array.isArray(d.sections)) throw bad("Le champ \xAB sections \xBB doit \xEAtre une liste.");
        d.sections = d.sections.slice(0, 200).map((s) => S.normalizeSection(s, { strict: !0 }));
      }
      if ((d.sections !== void 0 || d.sectionLayout !== void 0) && (d.sectionLayout = S.normalizeLayout(d.sectionLayout, d.sections || [])), d.settings !== void 0) {
        if (typeof d.settings != "object" || Array.isArray(d.settings)) throw bad("Param\xE8tres invalides.");
        d.settings = normalizeSettings(d.settings);
      }
      return d;
    }
    function publicView(d) {
      if (!d) return null;
      let out = { ...d };
      out.sections = (d.sections || []).filter((s) => s.status === "published").map((s) => {
        let { history, ...rest } = s;
        return rest;
      });
      let ids = new Set(out.sections.map((s) => s.id));
      return out.sectionLayout = (d.sectionLayout || []).filter((x) => S.FIXED_ANCHORS.includes(x) || ids.has(x)), out.settings = d.settings ? { public: d.settings.public || {} } : void 0, out.settings === void 0 && delete out.settings, out;
    }
    async function readContent() {
      let r = await getJSON(P_CONTENT);
      return r ? { data: r.data, rev: r.etag, lu: r } : { data: null, rev: "none" };
    }
    function summarize(prev, next) {
      let cnt = (k) => (Array.isArray(next[k]) ? next[k].length : 0) - (prev && Array.isArray(prev[k]) ? prev[k].length : 0), parts = [], changed = (k) => JSON.stringify((prev || {})[k] || (Array.isArray(next[k]) ? [] : void 0)) !== JSON.stringify(next[k] || (Array.isArray(next[k]) ? [] : void 0)), label = { projects: "projets", logos: "logos", clients: "clients", reviews: "avis", sections: "sections" };
      for (let k of Object.keys(label)) if (changed(k)) {
        let d = cnt(k);
        parts.push(label[k] + (d ? " (" + (d > 0 ? "+" : "") + d + ")" : " modifi\xE9s"));
      }
      for (let k of ["hero", "speed", "sectionLayout", "settings"]) changed(k) && parts.push({ hero: "photo Projets", speed: "vitesse logos", sectionLayout: "positions", settings: "param\xE8tres" }[k]);
      return parts.length ? parts.join(", ") : "aucun changement de contenu";
    }
    var court = (v) => typeof v == "string" ? v.slice(0, 160) : v, LISTES = { projects: ["projets", (x) => x.title || String(x.url || "").replace(/^https?:\/\/(www\.)?|\/$/g, ""), ["title", "url", "desc", "pos", "img"]], logos: ["logos", (x) => x.name, ["name", "src", "wide"]], clients: ["clients", (x) => x.name, ["name", "sub", "logo", "black"]], reviews: ["avis", (x) => String(x.text || "").slice(0, 60), ["text", "rating", "clientId"]], sections: ["sections", (x) => x.name, ["name", "status", "variant", "content", "style", "visibility", "code"]] };
    function changements(prev, next) {
      prev = prev || {};
      let out = [];
      for (let [k, [objet, nom, champs]] of Object.entries(LISTES)) {
        let a = new Map((prev[k] || []).map((x) => [x.id, x])), b = new Map((next[k] || []).map((x) => [x.id, x]));
        for (let [i, x] of b) {
          let o = a.get(i);
          if (!o) {
            out.push({ kind: "ajout", object: objet, item: nom(x) });
            continue;
          }
          let c = champs.filter((f) => JSON.stringify(o[f]) !== JSON.stringify(x[f]));
          if (c.length) {
            let v = (y) => Object.fromEntries(c.map((f) => [f, y[f] !== null && typeof y[f] == "object" ? "modifi\xE9" : court(y[f])]));
            out.push({ kind: "modification", object: objet, item: nom(x), before: v(o), after: v(x) });
          }
        }
        for (let [i, x] of a) b.has(i) || out.push({ kind: "suppression", object: objet, item: nom(x) });
        let ordre = (l) => (l || []).map((x) => x.id).filter((i) => a.has(i) && b.has(i)).join();
        k !== "projects" && ordre(prev[k]) !== ordre(next[k]) && out.push({ kind: "modification", object: objet, item: "Ordre d\u2019affichage" });
      }
      (prev.hero || "") !== (next.hero || "") && out.push({ kind: "modification", object: "images", item: "Photo de la page Projets" }), prev.speed !== void 0 && prev.speed !== next.speed && out.push({ kind: "modification", object: "param\xE8tres", item: "Vitesse des logos", before: { valeur: prev.speed }, after: { valeur: next.speed } }), JSON.stringify(prev.sectionLayout) !== JSON.stringify(next.sectionLayout) && !out.some((x) => x.object === "sections") && out.push({ kind: "modification", object: "sections", item: "Positions sur la page" });
      let N = { identity: "Identit\xE9 du site", seo: "R\xE9f\xE9rencement", publication: "Publication", forms: "Formulaires", sectionDefaults: "R\xE9glages des sections", notes: "Notes internes" }, p = normalizeSettings(prev.settings || {}), n = normalizeSettings(next.settings || {});
      for (let g of ["public", "private"]) for (let k of Object.keys(n[g])) {
        let o = p[g][k], v = n[g][k];
        if (JSON.stringify(o) === JSON.stringify(v)) continue;
        let c = v && typeof v == "object" ? Object.keys(v).filter((f) => JSON.stringify(o[f]) !== JSON.stringify(v[f])) : [];
        out.push({ kind: "modification", object: "param\xE8tres", item: N[k] || k, ...c.length ? { before: Object.fromEntries(c.map((f) => [f, court(o[f])])), after: Object.fromEntries(c.map((f) => [f, court(v[f])])) } : {} });
      }
      return out.slice(0, 60);
    }
    async function writeContent(data, baseRev, who, label, lu) {
      validateContent(data);
      let cur = lu || await getJSON(P_CONTENT), curRev = cur ? cur.etag : "none";
      if (baseRev != null && baseRev !== curRev) {
        let e = new Error("Le site a \xE9t\xE9 modifi\xE9 depuis votre derni\xE8re lecture (autre onglet ou appareil). Rien n'a \xE9t\xE9 \xE9cras\xE9 : rechargez le gestionnaire puis refaites la modification.");
        throw e.status = 409, e.code = "conflict", e;
      }
      let t = Date.now(), copie = cur ? putJSON("history/v-" + String(t).padStart(14, "0") + "-" + sha1(curRev).slice(0, 6) + ".json", { t, label: "Avant " + (label || "modification"), by: who, data: cur.data }).catch(() => {
      }) : null, put;
      try {
        put = await putJSON(P_CONTENT, data, cur ? cur.etag : null), await copie;
      } catch (e) {
        if (e.code === "conflict") {
          let err = new Error("Conflit d'\xE9criture : une autre modification vient d'\xEAtre enregistr\xE9e. Rien n'a \xE9t\xE9 \xE9cras\xE9, rechargez.");
          throw err.status = 409, err.code = "conflict", err;
        }
        throw e;
      }
      let back = await getJSON(P_CONTENT);
      if (!back || JSON.stringify(back.data) !== JSON.stringify(data)) {
        let e = new Error("Relecture apr\xE8s \xE9criture non conforme.");
        throw e.status = 500, e.code = "verify", e;
      }
      let summary = summarize(cur && cur.data, data), journal = updateJSON("history/log.json", (d) => (d.entries = [{ t, by: who, label: label || "", summary, rev: back.etag }, ...d.entries || []].slice(0, 300), d), { entries: [] }).catch(() => {
      }), menage = store().list("history/").then((l) => {
        let list = l.filter((b) => /history\/v-/.test(b.pathname)).sort((x, y) => x.pathname.localeCompare(y.pathname));
        return Promise.all(list.slice(0, Math.max(0, list.length - MAX_VERSIONS)).map((x) => store().del(x.pathname)));
      }).catch(() => {
      });
      return await apres(Promise.all([journal, menage])), { rev: back.etag, savedAt: t, summary, changes: changements(cur && cur.data, data) };
    }
    var vues = /* @__PURE__ */ new Map(), lireVersion = async (p) => {
      if (!vues.has(p)) {
        let j = await getJSON(p).catch(() => null);
        if (!j) return null;
        vues.set(p, { t: j.data.t, label: j.data.label, by: j.data.by, counts: counts(j.data.data) }), vues.size > 200 && vues.delete(vues.keys().next().value);
      }
      return vues.get(p);
    };
    async function listVersions(n = 30) {
      let list = (await store().list("history/")).filter((b) => /history\/v-/.test(b.pathname)).sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(0, MAX_VERSIONS), lus = await Promise.all(list.slice(0, n).map((b) => lireVersion(b.pathname))), out = [];
      for (let [i, b] of list.slice(0, n).entries()) lus[i] && out.push({ id: b.pathname.replace("history/", "").replace(".json", ""), size: b.size, ...lus[i] });
      return out.total = list.length, out;
    }
    function counts(d) {
      return d = d || {}, { projects: (d.projects || []).length, logos: (d.logos || []).length, clients: (d.clients || []).length, reviews: (d.reviews || []).length, sections: (d.sections || []).length };
    }
    async function restoreVersion(id, who) {
      if (!/^v-\d+-[a-f0-9]{6}$/.test(id)) throw bad("Version inconnue.");
      let v = await getJSON("history/" + id + ".json");
      if (!v) throw bad("Version introuvable.");
      return await writeContent(v.data.data, void 0, who, "restauration " + id);
    }
    async function createBackup(label, who) {
      let cur = await getJSON(P_CONTENT);
      if (!cur) throw bad("Rien \xE0 sauvegarder : aucune donn\xE9e enregistr\xE9e.");
      let t = Date.now();
      return await putJSON("history/v-" + String(t).padStart(14, "0") + "-" + sha1(cur.etag).slice(0, 6) + ".json", { t, label: label || "Sauvegarde manuelle", by: who, data: cur.data }), { t };
    }
    async function autotest() {
      let id = "selftest/" + crypto.randomBytes(6).toString("hex"), payload = Buffer.from("221-" + Date.now()), t0 = Date.now(), w1 = await store().put(id, payload, { contentType: "text/plain" }), back = await store().get(id), seq = !!back && back.etag === w1.etag, stale = !1, tag = back && back.etag;
      for (let i = 0; i < 3 && seq; i++) {
        let w = await store().put(id, Buffer.from("221-v" + i + Date.now()), { ifMatch: tag, contentType: "text/plain" }), g = await store().get(id);
        seq = !!g && g.etag === w.etag, tag = g && g.etag;
      }
      try {
        await store().put(id, Buffer.from("x"), { ifMatch: '"vieux"', contentType: "text/plain" });
      } catch (e) {
        stale = e.code === "conflict";
      }
      return await store().del(id), { written: !0, readBack: !!back && back.buf.equals(payload), sequentialWrites: seq, staleRefused: stale, ms: Date.now() - t0 };
    }
    var MEDIA_TYPES = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" };
    function sniff(buf) {
      return buf.length > 12 && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP" ? "image/webp" : buf.length > 8 && buf[0] === 137 && buf.slice(1, 4).toString() === "PNG" ? "image/png" : buf.length > 3 && buf[0] === 255 && buf[1] === 216 ? "image/jpeg" : buf.length > 6 && /^GIF8[79]a/.test(buf.slice(0, 6).toString()) ? "image/gif" : null;
    }
    async function saveMedia(buf) {
      let type = sniff(buf);
      if (!type) throw bad("Format d'image non accept\xE9 (WebP, PNG, JPEG ou GIF).");
      let id = sha1(buf).slice(0, 20) + "." + MEDIA_TYPES[type];
      return await store().get("media/" + id) || await store().put("media/" + id, buf, { contentType: type }), { id, url: "/api/media/" + id, type, size: buf.length };
    }
    async function getMedia(id) {
      return /^[a-f0-9]{20}\.(webp|png|jpg|gif)$/.test(id) ? store().get("media/" + id) : null;
    }
    function mediaRefs(d) {
      let refs = /* @__PURE__ */ new Set(), add = (v) => {
        let m = /\/api\/media\/([a-f0-9]{20}\.\w+)/.exec(v || "");
        m && refs.add(m[1]);
      }, walk = (o) => {
        if (o) {
          if (typeof o == "string") return add(o);
          if (Array.isArray(o)) return o.forEach(walk);
          typeof o == "object" && Object.values(o).forEach(walk);
        }
      };
      return walk(d), refs;
    }
    module.exports = { P_CONTENT, FIXED_ANCHORS: S.FIXED_ANCHORS, STATUSES: S.STATUSES, cleanHtml, cleanCss, validateContent, normalizeSettings, publicView, readContent, writeContent, listVersions, restoreVersion, createBackup, saveMedia, getMedia, mediaRefs, counts, summarize, sniff, changements, autotest };
  }
});

// lib/auth.js
var require_auth2 = __commonJS({
  "lib/auth.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), { getJSON, updateJSON } = require_store(), P_CONF = "auth/config.json", P_SESS = "auth/sessions.json", P_LOG = "auth/log.json", P_ATT = "auth/attempts.json", COOKIE = "s221";
    function hashCode(code) {
      let salt = crypto.randomBytes(16), h = crypto.scryptSync(String(code), salt, 32, { N: 16384, r: 8, p: 1 });
      return "scrypt$16384$8$1$" + salt.toString("base64") + "$" + h.toString("base64");
    }
    function verifyCode(code, stored) {
      try {
        let [alg, N, r, p, salt, hash] = String(stored).split("$");
        if (alg !== "scrypt") return !1;
        let want = Buffer.from(hash, "base64"), got = crypto.scryptSync(String(code), Buffer.from(salt, "base64"), want.length, { N: +N, r: +r, p: +p });
        return crypto.timingSafeEqual(got, want);
      } catch {
        return !1;
      }
    }
    var sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
    async function getConfig() {
      let c = await getJSON(P_CONF);
      return c ? { ...c.data, _source: "blob" } : { hash: process.env.ADMIN_INITIAL_CODE_HASH || "", viewerHash: "", sessionDays: 7, maxFails: 5, lockMinutes: 15, initial: !0, _source: "env" };
    }
    async function saveConfig(patch) {
      let cur = await getConfig(), next = { hash: cur.hash, viewerHash: cur.viewerHash || "", sessionDays: cur.sessionDays || 7, maxFails: cur.maxFails || 5, lockMinutes: cur.lockMinutes || 15, ...patch, initial: !1, updatedAt: Date.now() };
      return await updateJSON(P_CONF, () => next, next), next;
    }
    function clientIp(req) {
      return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || String(req.headers["x-real-ip"] || "") || req.socket && req.socket.remoteAddress || "?";
    }
    function cookies(req) {
      let o = {};
      return String(req.headers.cookie || "").split(";").forEach((p) => {
        let i = p.indexOf("=");
        i > 0 && (o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()));
      }), o;
    }
    function isSecure(req) {
      return String(req.headers["x-forwarded-proto"] || "").includes("https") || !!process.env.VERCEL;
    }
    function setCookie(req, res, token, maxAgeSec) {
      let parts = [`${COOKIE}=${token}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${maxAgeSec}`];
      isSecure(req) && parts.push("Secure"), res.setHeader("Set-Cookie", parts.join("; "));
    }
    async function checkLock(req, cfg) {
      let key = sha(clientIp(req)).slice(0, 24), att = await getJSON(P_ATT), now = Date.now(), win = (cfg.lockMinutes || 15) * 6e4, list = (att && att.data.byIp && att.data.byIp[key] || []).filter((t) => t > now - win);
      return { key, locked: list.length >= (cfg.maxFails || 5), count: list.length, retryMs: list.length ? Math.max(0, list[0] + win - now) : 0 };
    }
    async function addFail(key, cfg) {
      let win = (cfg.lockMinutes || 15) * 6e4, now = Date.now();
      await updateJSON(P_ATT, (d) => {
        d.byIp = d.byIp || {};
        for (let k of Object.keys(d.byIp))
          d.byIp[k] = d.byIp[k].filter((t) => t > now - win), d.byIp[k].length || delete d.byIp[k];
        return (d.byIp[key] = d.byIp[key] || []).push(now), d;
      }, { byIp: {} });
    }
    async function clearFails(key) {
      await updateJSON(P_ATT, (d) => (d.byIp && delete d.byIp[key], d), { byIp: {} });
    }
    async function logEvent(req, ok, role, note) {
      let ev = { t: Date.now(), ok: !!ok, ip: clientIp(req), ua: String(req.headers["user-agent"] || "").slice(0, 160), role: role || "", note: note || "" };
      await updateJSON(P_LOG, (d) => (d.events = [ev, ...d.events || []].slice(0, 200), d), { events: [] }).catch(() => {
      });
    }
    async function login(req, res, code) {
      let cfg = await getConfig(), lock = await checkLock(req, cfg);
      if (lock.locked)
        return await logEvent(req, !1, "", "bloqu\xE9"), { error: "Trop de tentatives. R\xE9essayez dans " + Math.ceil(lock.retryMs / 6e4) + " min.", status: 429, code: "locked" };
      let role = "";
      return code && cfg.hash && verifyCode(code, cfg.hash) ? role = "admin" : code && cfg.viewerHash && verifyCode(code, cfg.viewerHash) && (role = "viewer"), role ? (await clearFails(lock.key), await openSession(req, res, role, cfg, "connexion"), { ok: !0, role, initial: !!cfg.initial }) : (await addFail(lock.key, cfg), await logEvent(req, !1, "", "code incorrect"), await new Promise((r) => setTimeout(r, 500)), { error: "Code incorrect.", status: 401, code: "auth" });
    }
    async function openSession(req, res, role, cfg, note) {
      cfg = cfg || await getConfig();
      let token = crypto.randomBytes(32).toString("hex"), days = cfg.sessionDays || 7, now = Date.now();
      await updateJSON(P_SESS, (d) => {
        d.sessions = d.sessions || {};
        for (let k of Object.keys(d.sessions)) d.sessions[k].exp <= now && delete d.sessions[k];
        return d.sessions[sha(token)] = { id: sha(token).slice(0, 10), created: now, last: now, exp: now + days * 864e5, ip: clientIp(req), ua: String(req.headers["user-agent"] || "").slice(0, 160), role }, d;
      }, { sessions: {} }), await logEvent(req, !0, role, note), setCookie(req, res, token, days * 86400);
    }
    async function getSession(req) {
      let t = cookies(req)[COOKIE];
      if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
      let s = await getJSON(P_SESS);
      if (!s) return null;
      let sess = s.data.sessions && s.data.sessions[sha(t)];
      return !sess || sess.exp <= Date.now() ? null : { ...sess, key: sha(t) };
    }
    async function logout(req, res) {
      let t = cookies(req)[COOKIE];
      t && await updateJSON(P_SESS, (d) => (d.sessions && delete d.sessions[sha(t)], d), { sessions: {} }), setCookie(req, res, "", 0);
    }
    async function listSessions(cur) {
      let s = await getJSON(P_SESS), now = Date.now();
      return Object.entries(s && s.data.sessions || {}).filter(([, v]) => v.exp > now).map(([k, v]) => ({ id: v.id, created: v.created, exp: v.exp, ip: v.ip, ua: v.ua, role: v.role, current: k === cur.key })).sort((a, b) => b.created - a.created);
    }
    async function revokeSession(id, cur) {
      await updateJSON(P_SESS, (d) => {
        for (let k of Object.keys(d.sessions || {})) d.sessions[k].id === id && k !== cur.key && delete d.sessions[k];
        return d;
      }, { sessions: {} });
    }
    async function revokeOthers(cur) {
      await updateJSON(P_SESS, (d) => {
        for (let k of Object.keys(d.sessions || {})) k !== cur.key && delete d.sessions[k];
        return d;
      }, { sessions: {} });
    }
    async function revokeAll(req, res) {
      await updateJSON(P_SESS, () => ({ sessions: {} }), { sessions: {} }), setCookie(req, res, "", 0);
    }
    async function history() {
      let l = await getJSON(P_LOG), a = await getJSON(P_ATT);
      return { events: l && l.data.events || [], lockedIps: Object.keys(a && a.data.byIp || {}).length };
    }
    function codeProblem(code) {
      return code = String(code || ""), code.length < 10 ? "Le nouveau code doit contenir au moins 10 caract\xE8res." : /^(.)\1+$/.test(code) ? "Code trop simple." : "";
    }
    module.exports = { hashCode, verifyCode, getConfig, saveConfig, login, openSession, logout, getSession, listSessions, revokeSession, revokeOthers, revokeAll, history, codeProblem, clientIp, sha };
  }
});

// lib/centre/page.js
var require_page = __commonJS({
  "lib/centre/page.js"(exports, module) {
    "use strict";
    module.exports.HTML = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#070B18"><title>Administration centrale \u2014 221 Digital</title><link rel="icon" href="/favicon.ico"><link rel="preload" as="font" type="font/woff2" href="/centre/police/inter.woff2" crossorigin><link rel="preload" as="font" type="font/woff2" href="/centre/police/space-grotesk.woff2" crossorigin><link rel="stylesheet" href="/centre/assets/centre-10dc5e91.css"><link rel="modulepreload" href="/centre/assets/c-ISAK7SA3.js"><link rel="modulepreload" href="/centre/assets/c-TOEDRH5U.js"><link rel="modulepreload" href="/centre/assets/c-6ZDK5XPD.js"></head><body><div id="app"></div><script type="module" src="/centre/assets/app-NGPCB6RJ.js"></script></body></html>
`;
    module.exports.CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https:; connect-src 'self' https://*.supabase.co; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
  }
});

// api/centre.js
var require_centre = __commonJS({
  "api/centre.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), D = require_db(), A = require_auth(), H = require_health(), M = require_messages(), X = require_alerts(), Mail = require_mail(), Bk = require_backup(), R = require_rythme(), Act = require_activite(), Q = require_quotas(), Ra = require_rappels(), Dom = require_domaines(), Com = require_commerce(), { fail } = D, now = () => (/* @__PURE__ */ new Date()).toISOString(), today = () => now().slice(0, 10), UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/, id = (v) => {
      if (!UUID.test(String(v || ""))) throw fail(400, "R\xE9f\xE9rence invalide.");
      return String(v);
    }, str = (v, max, name, min = 0) => {
      let s = String(v ?? "").trim();
      if (s.length < min) throw fail(400, `${name} : champ obligatoire.`);
      if (s.length > max) throw fail(400, `${name} : ${max} caract\xE8res maximum.`);
      return s;
    }, pick = (v, list, name) => {
      if (!list.includes(v)) throw fail(400, `${name} : valeur inconnue.`);
      return v;
    }, int = (v, a, b, name) => {
      let n = Number(v);
      if (!Number.isInteger(n) || n < a || n > b) throw fail(400, `${name} : nombre entre ${a} et ${b}.`);
      return n;
    }, date = (v, name, req) => {
      if (!v) {
        if (req) throw fail(400, `${name} : date obligatoire.`);
        return null;
      }
      if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw fail(400, `${name} : date invalide.`);
      return v;
    }, url = (v, name) => {
      let s = str(v, 400, name);
      if (!s) return "";
      let u;
      try {
        u = new URL(/^https?:/i.test(s) ? s : "https://" + s);
      } catch {
        throw fail(400, `${name} : adresse invalide.`);
      }
      if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username) throw fail(400, `${name} : une adresse https est attendue.`);
      return u.href;
    }, slugify = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60), DEFAULTS = { general: { platform_name: "221 Digital", support_email: "", support_phone: "" }, maintenance: { client_closed: !1, message: "" }, notifications: { late: !0, incidents: !0, signups: !0 }, tasks: { health_minutes: 15 }, sessions: { client_days: 30 }, domains: { alert_ssl_days: 14 } };
    async function settings() {
      let rows = await D.q("cc_settings", "select=key,value"), s = JSON.parse(JSON.stringify(DEFAULTS));
      for (let r of rows) s[r.key] && Object.assign(s[r.key], r.value);
      return s;
    }
    var OFFRES = ["Classique", "Pro", "Business"], HEX = /^#[0-9a-f]{6}$/i, IMG = /^\/api\/centre\?c=image&id=[0-9a-f]{8}-[0-9a-f-]{27}$/, img = (v, l) => v ? IMG.test(v) ? v : url(v, l) : "", opt = (v, l, d) => l.includes(v) ? v : d, ARTS = ["megaphone", "calendrier", "sablier", "outils", "cadeau", "fusee", "etoile", "alerte", "bouclier", "graphique", "carte", "coupe", "livraison", "idee", "coeur", "boutique"];
    function design(d) {
      d = d || {};
      let o = { v: 6, format: pick(d.format || "standard", ["bandeau", "compact", "standard", "grand"], "Format"), position: pick(d.position || "centre", ["haut", "bas", "centre", "gauche", "droite", "plein"], "Position"), radius: int(d.radius ?? 16, 0, 32, "Arrondi"), align: pick(d.align || "left", ["left", "center"], "Alignement") };
      for (let [k, v] of [["bg", "#FFFFFF"], ["fg", "#0E1526"], ["accent", "#2F6BFF"]])
        if (o[k] = d[k] || v, !HEX.test(o[k])) throw fail(400, "Couleur invalide : format #RRGGBB attendu.");
      o.bg2 = HEX.test(d.bg2 || "") ? d.bg2 : "", o.logo = !d.logo || d.logo === "221" ? d.logo || "" : img(d.logo, "Logo"), o.logoPos = opt(d.logoPos, ["gauche", "centre", "droite"], ""), o.image = img(d.image, "Image"), o.art = opt(d.art, ARTS, ""), o.place = opt(d.place, ["haut", "cote", "cote-droit", "fond", "icone"], "haut"), o.voile = int(d.voile ?? 55, 0, 95, "Voile"), o.police = opt(d.police, ["moderne", "titre", "classique"], "moderne"), o.titre = opt(d.titre, ["grand"], ""), o.bord = opt(d.bord, ["fil", "cadre", "double"], ""), o.ruban = str(d.ruban, 30, "\xC9tiquette"), o.cd = opt(d.cd, ["blocs", "pleins", "ligne", "cercles"], "blocs"), o.cdfin = opt(d.cdfin, ["masquer"], ""), o.cdsrc = opt(d.cdsrc, ["echeance"], ""), o.compte = !!d.compte;
      let b = d.bouton || {};
      if (o.bouton = null, b.label || b.url) {
        let u = String(b.url || "").trim();
        if (o.bouton = { label: str(b.label, 40, "Texte du bouton", 1), url: /^(mailto:[^\s@]+@[^\s@]+|tel:\+?[\d ().-]{4,30})$/.test(u) ? u : url(u, "Lien du bouton") }, !o.bouton.url) throw fail(400, "Ajoutez le lien du bouton.");
      }
      return o.format === "bandeau" && !["haut", "bas"].includes(o.position) && (o.position = "haut"), o;
    }
    var TPLC = ["Annonces", "Tarifs", "Maintenance", "Nouveaut\xE9s", "Alertes", "F\xE9licitations", "Commercial", "Compte \xE0 rebours", "Minimaliste", "\xC9l\xE9gant"];
    function regle(r) {
      r = r || {};
      let o = { tz: R.TZ[r.tz] ? r.tz : "Africa/Dakar" }, j = [...new Set([].concat(r.days || []).map(Number).filter((x) => x >= 1 && x <= 7))].sort();
      j.length && j.length < 7 && (o.days = j);
      let h = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (r.from || r.to) {
        if (!h.test(r.from || "") || !h.test(r.to || "")) throw fail(400, "Indiquez l\u2019heure de d\xE9but et l\u2019heure de fin d\u2019affichage.");
        r.from !== r.to && (o.from = r.from, o.to = r.to);
      }
      return r.unit && (o.unit = pick(r.unit, ["hour", "day", "week", "month"], "Fr\xE9quence"), o.n = int(r.n || 1, 1, 90, "Fr\xE9quence")), o;
    }
    var cleanHtml = (h) => str(h, 2e4, "HTML").replace(/<\s*(script|iframe|object)\b[\s\S]*?<\/\s*\1\s*>/gi, "").replace(/<\/?\s*(script|iframe|object|embed|form|meta|link|base)\b[^>]*>/gi, "").replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/javascript\s*:/gi, ""), cleanCss = (c) => str(c, 2e4, "CSS").replace(/<\/?style[^>]*>/gi, "").replace(/@import[^;]*;?/gi, ""), mailNow = () => Mail.process(10).catch(() => {
    }), shopById = async (v) => {
      let s = await D.one("cc_shops", { id: id(v) });
      if (!s) throw fail(404, "Boutique introuvable.");
      return s;
    }, frd = (d) => d.split("-").reverse().join("/");
    async function tick() {
      let [s, shops] = await Promise.all([settings(), D.q("cc_shops", "status=eq.active&select=id,name,next_due,days_left,sub_status,price_xof,health")]), out = [];
      for (let p of shops) {
        s.notifications.late && p.sub_status === "retard" && out.push({ kind: "payment", severity: "critical", title: `Paiement en retard : ${p.name}`, body: `\xC9ch\xE9ance du ${frd(p.next_due)}`, project_id: p.id, dedupe: `late:${p.id}:${p.next_due}` });
        let ssl = ((p.health || {}).domain || {}).data;
        ssl && ssl.ssl_days != null && ssl.ssl_days <= s.domains.alert_ssl_days && out.push({ kind: "domain", severity: "warning", title: `Certificat SSL \xE0 surveiller : ${p.name}`, body: `Expire dans ${ssl.ssl_days} jours`, project_id: p.id, dedupe: `ssl:${p.id}:${ssl.ssl_until}` });
      }
      if (!out.length) return 0;
      let fresh = await D.ins("cc_notifications", out, "dedupe");
      for (let n of fresh) await X.mail({ kind: n.kind === "domain" ? "incident" : "payment", severity: "warning", subject: n.title, body: n.body, dedupe: n.dedupe });
      return fresh.length;
    }
    async function rappels() {
      let l = await D.q("cc_notes", `remind_at=lte.${now()}&reminded_at=is.null&deleted_at=is.null&done=is.false&select=id,title,body,remind_at,due_at,project_id&limit=50`), k = 0;
      for (let n of l) {
        let [x] = await D.upd("cc_notes", `id=eq.${n.id}&reminded_at=is.null`, { reminded_at: now() });
        if (!x) continue;
        k++;
        let t = n.title || "Note sans titre", d = `note:${n.id}:${n.remind_at}`;
        await D.ins("cc_notifications", { kind: "note", severity: "warning", title: "Rappel : " + t, body: (n.due_at ? "\xC9ch\xE9ance : " + X.when(n.due_at) + ". " : "") + n.body.slice(0, 200), project_id: n.project_id, dedupe: d }, "dedupe"), await X.mail({ kind: "note", severity: "warning", subject: "Rappel : " + t, body: n.body.slice(0, 3e3) || t, dedupe: d });
      }
      return k;
    }
    var SITE_IMG = { "@projet-jawliner": "jawliner", "@projet-senluxe": "senluxe", "@projet-galeriedor": "galeriedor", "@projet-macstore": "macstore" }, siteCache = null;
    async function siteProjects() {
      if (siteCache && Date.now() - siteCache.t < 6e4) return siteCache.v;
      let { data } = await require_content().readContent(), v = (data && data.projects || []).map((p) => ({ title: p.title, url: p.url, desc: p.desc, img: SITE_IMG[p.img] ? "/centre/projets/" + SITE_IMG[p.img] + ".webp" : /^\/api\/media\/[\w.-]+$/.test(p.img || "") ? p.img : "" }));
      return siteCache = { t: Date.now(), v }, v;
    }
    var DAYMS = 864e5, dayOf = (d) => new Date(d).toISOString().slice(0, 10);
    async function legacy() {
      let { getJSON } = require_store(), [hits, ses, lg] = await Promise.all(["stats/hits.json", "auth/sessions.json", "auth/log.json"].map((p) => getJSON(p).catch(() => null)));
      if (!hits && !ses && !lg) return { available: !1 };
      let t = Date.now(), s = Object.values(ses && ses.data.sessions || {}).filter((x) => x.exp > t);
      return { available: !0, days: hits && hits.data.days || {}, sessions: s.map((x) => ({ created: x.created, last: x.last, exp: x.exp, ua: x.ua, role: x.role })), events: (lg && lg.data.events || []).slice(0, 30).map((x) => ({ t: x.t, ok: x.ok, ua: x.ua, note: x.note })) };
    }
    var SHOP_LIST = "select=id,slug,name,owner_name,email,phone,username,has_code,access_set_at,access_status,site_url,manager_url,status,plan,price_xof,period,start_date,next_due,days_left,created_on,created_at,sub_status,last_paid,paid_total,paid_count,late_amount,online,last_login,last_seen,health,secrets,widget_seen,open_incidents,active_now,left_at,settings,notes,github_owner,github_repo,db_kind,vercel_project,end_date,reminders,code_visible,hosting,access_mode,login_name,access_locked,access_temp,domains&order=created_at.desc&limit=2000", leger = (l) => l.map((s) => {
      let h = {};
      for (let [k, c] of Object.entries(s.health || {})) {
        let d = c.data || {};
        h[k] = { status: c.status, pct: c.pct, at: c.at, detail: c.detail, parts: (c.parts || []).map((p) => p.s === "ok" ? { k: p.k, s: "ok" } : { k: p.k, s: p.s, l: p.l, d: p.d }), data: k === "domain" ? d : { engine: d.engine } };
      }
      return { ...s, health: h };
    }), admin = {
      "GET boot": async (c) => {
        let [shops, st, plans, dash, pl, lock, site, bin, mas, doms] = await Promise.all([D.q("cc_shops", SHOP_LIST), settings(), D.q("plans", "select=id,name,price_month_xof,price_year_xof&active=is.true&order=sort").catch(() => []), D.rpc("cc_dashboard"), D.q("cc_checks", "project_id=is.null&order=created_at.desc&limit=1"), M.globalLock(), siteProjects().catch(() => []), D.q("cc_projects", "deleted_at=not.is.null&select=id").catch(() => []), D.one("cc_settings", { key: "masques" }), D.q("cc_domains", "archived_at=is.null&select=id,name,project_id,expires_on,status&order=expires_on.asc.nullslast&limit=1000")]), o = {}, cache = new Set(mas && mas.value.urls || []);
        Object.assign(o, { shops: leger(shops), site: site.map((x) => cache.has(x.url) ? { ...x, masque: !0 } : x), corbeille: bin.length, domaines: doms, settings: st, plans, dash, platform: pl[0] || null, lock, production: process.env.VERCEL_ENV === "production" });
        let h = A.sha(JSON.stringify(o)).slice(0, 20);
        return c.query.get("h") === h ? { same: !0 } : { ...o, h };
      },
      "GET dashboard": async () => {
        await tick().catch((e) => D.ins("cc_errors", { source: "t\xE2ches", message: String(e.message).slice(0, 300) }));
        let [dash, lg, st] = await Promise.all([D.rpc("cc_dashboard"), legacy().catch(() => ({ available: !1 })), D.rpc("cc_stats", { p_from: new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10), p_to: today(), p_grain: "day", p_project: null })]);
        return { dash, legacy: lg, week: st };
      },
      "GET overview": async (c) => {
        let from = date(c.query.get("from"), "D\xE9but", 1), to = date(c.query.get("to"), "Fin", 1), n = Math.round((Date.parse(to) - Date.parse(from)) / DAYMS) + 1;
        if (n < 1 || n > 1100) throw fail(400, "P\xE9riode invalide.");
        let p0 = dayOf(Date.parse(from) - n * DAYMS), p1 = dayOf(Date.parse(from) - DAYMS), grain = n <= 45 ? "day" : n <= 200 ? "week" : "month", proj = c.query.get("project") ? id(c.query.get("project")) : null, w = proj ? "&project_id=eq." + proj : "", [pay, shops, a, b, inc, lg] = await Promise.all([D.q("cc_payments", `status=eq.paid&paid_on=gte.${p0}&paid_on=lte.${to}&select=id,project_id,amount_xof,paid_on,method&limit=10000` + w), D.q("cc_projects", "select=id,created_on,status&limit=5000"), D.rpc("cc_stats", { p_from: from, p_to: to, p_grain: grain, p_project: proj }), D.rpc("cc_stats", { p_from: p0, p_to: p1, p_grain: grain, p_project: proj }), D.q("cc_incidents", `opened_at=gte.${p0}&select=id,project_id,opened_at,closed_at,severity&limit=5000` + w), proj ? { available: !1 } : legacy().catch(() => ({ available: !1 }))]), key = (d) => {
          let x = /* @__PURE__ */ new Date(String(d).slice(0, 10) + "T00:00:00Z");
          return grain === "week" && x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7), grain === "month" && x.setUTCDate(1), dayOf(x);
        }, make = (st, f, t) => {
          let m = Object.fromEntries(st.series.map((x) => [x.d, { d: x.d, visits: x.visits, visitors: x.visitors, logins: x.logins, revenue: 0, payments: 0, signups: 0, incidents: 0, site: 0 }])), add = (d, k, v) => {
            let q = String(d).slice(0, 10);
            q >= f && q <= t && m[key(q)] && (m[key(q)][k] += v);
          };
          for (let x of pay)
            add(x.paid_on, "revenue", x.amount_xof), add(x.paid_on, "payments", 1);
          if (!proj) for (let x of shops) add(x.created_on, "signups", 1);
          for (let x of inc) add(x.opened_at, "incidents", 1);
          if (lg.available) for (let [d, v] of Object.entries(lg.days)) add(d, "site", v);
          let series = Object.values(m).sort((x, y) => x.d.localeCompare(y.d)), tot = {};
          for (let k of ["revenue", "payments", "signups", "incidents", "site", "visits", "logins"]) tot[k] = series.reduce((q, x) => q + Number(x[k]), 0);
          return tot.visitors = st.visitors, tot.avg_minutes = Number(st.avg_minutes), { series, total: tot };
        }, cur = pay.filter((x) => x.paid_on >= from), by = (f) => Object.entries(cur.reduce((m, x) => {
          let k = f(x);
          return m[k] = (m[k] || 0) + x.amount_xof, m;
        }, {})).map(([k, v]) => ({ k, v })).sort((x, y) => y.v - x.v);
        return { from, to, grain, prev: { from: p0, to: p1, ...make(b, p0, p1) }, now: make(a, from, to), methods: by((x) => x.method || "Non pr\xE9cis\xE9"), revenue_by: by((x) => x.project_id), shops: a.shops, pages: a.pages, site: lg.available };
      },
      /* Une journée, heure par heure, comparée à la veille à la même heure et à la moyenne des 7 jours précédents */
      "GET jour": async (c) => {
        let p = c.query.get("project") ? id(c.query.get("project")) : null, j = c.query.get("jour") ? date(c.query.get("jour"), "Jour") : R.local(Date.now(), "Africa/Dakar").date, [d, lg] = await Promise.all([D.rpc("cc_jour", { p_jour: j, p_project: p }), p ? null : legacy().catch(() => null)]);
        if (lg && lg.available) {
          let v = (n) => lg.days[dayOf(Date.parse(j) - n * DAYMS)] || 0;
          d.site = { n: v(0), hier: v(1), moyenne: Math.round([1, 2, 3, 4, 5, 6, 7].reduce((a, n) => a + v(n), 0) / 0.7) / 10 };
        }
        return d;
      },
      "GET stats": async (c) => {
        let p = c.query;
        return D.rpc("cc_stats", { p_from: date(p.get("from"), "D\xE9but", 1), p_to: date(p.get("to"), "Fin", 1), p_grain: pick(p.get("grain"), ["day", "week", "month", "year"], "Pas"), p_project: p.get("project") ? id(p.get("project")) : null });
      },
      "GET activity": async (c) => {
        let w = c.query.get("project") ? "&project_id=eq." + id(c.query.get("project")) : "", [sessions, logins] = await Promise.all([D.q("cc_client_sessions", "select=id,project_id,source,ip,ua,created_at,last_seen,last_page,expires_at,ended_at,revoked_at,parent&order=last_seen.desc&limit=150" + w), D.q("cc_logins", "scope=eq.client&order=created_at.desc&limit=150" + w)]);
        return { sessions, logins };
      },
      "GET shop": async (c) => {
        let s = await shopById(c.query.get("id")), w = "project_id=eq." + s.id, [payments, sessions, logins, checks, incidents, files, comments, messages, deliveries, requests, notes, audit] = await Promise.all([
          D.q("cc_payments", w + "&order=paid_on.desc,created_at.desc&limit=200"),
          D.q("cc_client_sessions", w + "&parent=is.null&select=id,source,ip,ua,created_at,last_seen,ended_at,revoked_at,expires_at&order=created_at.desc&limit=30"),
          D.q("cc_logins", w + "&order=created_at.desc&limit=40"),
          D.q("cc_checks", w + "&order=created_at.desc&limit=60"),
          D.q("cc_incidents", w + "&order=opened_at.desc&limit=50"),
          D.q("cc_files", w + "&ready=is.true&order=created_at.desc"),
          D.q("cc_comments", w + "&order=created_at.desc&limit=100"),
          D.q("cc_messages", "deleted_at=is.null&order=created_at.desc&limit=100"),
          D.q("cc_deliveries", w + "&order=created_at.desc&limit=100"),
          D.q("cc_requests", w + "&order=created_at.desc&limit=50"),
          D.q("cc_notes", w + "&deleted_at=is.null&order=pinned.desc,updated_at.desc"),
          D.q("cc_audit", w + "&order=created_at.desc&limit=60")
        ]);
        return { shop: s, payments, sessions, logins, checks, incidents, files, comments, messages: messages.filter((m) => deliveries.some((d) => d.message_id === m.id) || M.matches(m, s)).slice(0, 50), deliveries, requests, notes, audit };
      },
      "POST shop/save": async (c) => {
        let b = c.body, cur = b.id ? await shopById(b.id) : null, has = (k) => b[k] !== void 0, p = {};
        (!cur || has("name")) && (p.name = str(b.name, 120, "Nom de la boutique", 2));
        for (let [k, l, m] of [["owner_name", "Propri\xE9taire", 120], ["phone", "T\xE9l\xE9phone", 40], ["plan", "Formule", 80], ["github_owner", "Propri\xE9taire du d\xE9p\xF4t", 100], ["github_repo", "D\xE9p\xF4t", 100], ["db_public_key", "Cl\xE9 publique", 2e3], ["vercel_project", "Projet Vercel", 120], ["vercel_team", "\xC9quipe Vercel", 120], ["notes", "Notes", 8e3]]) has(k) && (p[k] = str(b[k], m, l));
        if (has("github_repo") && /github\.com/i.test(p.github_repo)) {
          let m = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(p.github_repo);
          if (!m) throw fail(400, "D\xE9p\xF4t GitHub : adresse invalide.");
          p.github_owner = m[1], p.github_repo = m[2];
        }
        for (let k of ["github_owner", "github_repo"]) if (p[k] && !/^[\w.-]+$/.test(p[k])) throw fail(400, "D\xE9p\xF4t GitHub : caract\xE8res invalides.");
        if (p.db_public_key && /^sb_secret_/.test(p.db_public_key)) throw fail(400, "C\u2019est une cl\xE9 secr\xE8te : placez-la dans \xAB Cl\xE9 serveur \xBB, pas dans \xAB Cl\xE9 publique \xBB.");
        if (p.db_public_key && p.db_public_key.split(".").length === 3)
          try {
            if (JSON.parse(Buffer.from(p.db_public_key.split(".")[1], "base64url")).role === "service_role") throw fail(400, "C\u2019est une cl\xE9 serveur (service_role) : placez-la dans \xAB Cl\xE9 serveur \xBB.");
          } catch (e) {
            if (e.pub) throw e;
          }
        if (has("email") && (p.email = str(b.email, 200, "E-mail").toLowerCase(), p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)))
          throw fail(400, "E-mail invalide.");
        for (let [k, l] of [["site_url", "Adresse du site"], ["manager_url", "Adresse du gestionnaire"], ["db_url", "URL de la base"], ["vercel_url", "URL Vercel"]]) has(k) && (p[k] = url(b[k], l));
        if (p.plan && !OFFRES.includes(p.plan) && !(cur && cur.plan === p.plan)) throw fail(400, "Offre : Classique, Pro ou Business.");
        has("reminders") && (p.reminders = Ra.nettoyer(b.reminders)), has("db_kind") && (p.db_kind = pick(b.db_kind, ["none", "supabase", "neon", "blob", "shopify", "autre", "inconnu"], "Base")), has("hosting") && (p.hosting = pick(b.hosting, ["", "vercel", "hostinger", "shopify", "netlify", "autre"], "H\xE9bergement")), has("period") && (p.period = pick(b.period, ["free", "month", "quarter", "semester", "year"], "P\xE9riodicit\xE9")), has("price_xof") && (p.price_xof = int(b.price_xof || 0, 0, 1e8, "Prix"));
        for (let [k, l] of [["start_date", "Date de d\xE9but"], ["next_due", "Prochain paiement"], ["end_date", "Date de fin"]]) has(k) && (p[k] = date(b[k], l));
        if (b.created_on && (p.created_on = date(b.created_on, "Date de cr\xE9ation")), (has("username") || !cur) && (p.username = String(b.username || "").trim().toLowerCase() || slugify(p.name), !/^[a-z0-9._-]{2,60}$/.test(p.username)))
          throw fail(400, "Nom d\u2019utilisateur : lettres, chiffres, point, tiret (2 \xE0 60).");
        if (has("login_name")) {
          if (p.login_name = str(b.login_name, 80, "Nom d\u2019utilisateur").replace(/\s+/g, " "), p.login_key = p.login_name ? slugify(p.login_name) : null, p.login_name && p.login_key.length < 2) throw fail(400, "Nom d\u2019utilisateur : au moins 2 lettres ou chiffres.");
          if (p.login_key && await prise(p.login_key, cur && cur.id)) throw fail(409, "Ce nom d\u2019utilisateur est d\xE9j\xE0 utilis\xE9 par un autre projet.");
        }
        if (p.name && (!cur || p.name !== cur.name)) {
          let base = slugify(p.name);
          if (base.length < 2) throw fail(400, "Nom de la boutique : lettres ou chiffres attendus.");
          let s = base, n = 2;
          for (; await prise(s, cur && cur.id); )
            s = base.slice(0, 55) + "-" + n++;
          p.slug = s;
        }
        let code;
        if (!cur) {
          if (code = String(b.code || "").trim(), code) {
            let w = A.weakNum(code);
            if (w) throw fail(400, w);
          } else
            code = A.genNum(), p.access_temp = !0;
          p.access_hash = A.hashCode(code), p.access_set_at = now();
        }
        {
          let fin = has("end_date") ? p.end_date : cur && cur.end_date, deb = has("start_date") ? p.start_date : cur && cur.start_date;
          if (fin && deb && fin < deb) throw fail(400, "La date de fin doit \xEAtre apr\xE8s la date de d\xE9but.");
        }
        p.updated_at = now();
        let [row] = cur ? await D.upd("cc_projects", { id: cur.id }, p) : await D.ins("cc_projects", p);
        code && await D.rpc("cc_code_set", { p_project: row.id, p_value: code });
        let secrets = b.secrets || {};
        for (let k of ["github", "database", "vercel"]) secrets[k] && await setSecret(row.id, k, secrets[k]);
        let changed = cur ? Object.keys(p).filter((k) => k !== "updated_at" && String(cur[k] ?? "") !== String(p[k] ?? "")) : [];
        return await c.audit(cur ? "boutique.modifiee" : "boutique.creee", row, cur ? { champs: changed, avant: Object.fromEntries(changed.filter((k) => ["price_xof", "plan", "next_due", "period", "status"].includes(k)).map((k) => [k, cur[k]])), apres: Object.fromEntries(changed.filter((k) => ["price_xof", "plan", "next_due", "period", "status"].includes(k)).map((k) => [k, row[k]])) } : {}), cur || (await settings()).notifications.signups && await D.ins("cc_notifications", { kind: "signup", severity: "success", title: `Nouvelle boutique : ${row.name}`, project_id: row.id }), { shop: await shopById(row.id), code };
      },
      "POST shop/status": async (c) => {
        let s = await shopById(c.body.id), st = pick(c.body.status, ["active", "suspended", "closed", "archived"], "Statut"), reason = str(c.body.reason, 400, "Motif");
        return (st === "closed" || st === "archived") && A.fresh(c.session), await D.upd("cc_projects", { id: s.id }, { status: st, status_reason: reason, closed_at: ["closed", "archived"].includes(st) ? s.closed_at || now() : null, updated_at: now() }), st !== "active" && await D.upd("cc_client_sessions", `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() }), await c.audit("boutique." + { active: "reactivee", suspended: "suspendue", closed: "cloturee", archived: "archivee" }[st], s, { motif: reason, avant: s.status }), { shop: await shopById(s.id) };
      },
      /* Code client : uniquement des chiffres. Seule exception : un code qui existe déjà dans la boutique, enregistré tel quel. Un code protégé ne change jamais par erreur. */
      "POST shop/code": async (c) => {
        A.fresh(c.session);
        let s = await shopById(c.body.id), b = c.body;
        if (b.username !== void 0 && b.username !== s.username) throw fail(409, "Ce compte ne correspond pas \xE0 la boutique choisie. Rouvrez la fen\xEAtre.");
        if (s.access_locked && s.has_code && String(b.confirm || "").trim() !== s.name) throw fail(409, `Le code de ${s.name} est prot\xE9g\xE9 : il est conserv\xE9 tel quel. Saisissez le nom du projet pour le changer.`, "protege");
        let code = String(b.code || "").trim(), tel = b.existant === !0;
        if (tel) {
          if (code.length < 4 || code.length > 200) throw fail(400, "Saisissez le code actuel de la boutique, 4 caract\xE8res au minimum.");
        } else if (code) {
          let w = A.weakNum(code);
          if (w) throw fail(400, w);
        }
        let temp = !code;
        temp && (code = A.genNum()), await D.upd("cc_projects", { id: s.id }, { access_hash: A.hashCode(code), access_set_at: now(), access_temp: temp, access_mode: tel ? "existant" : "centre", updated_at: now() }), await D.rpc("cc_code_set", { p_project: s.id, p_value: code });
        let closed = (await D.upd("cc_client_sessions", `project_id=eq.${s.id}&revoked_at=is.null&ended_at=is.null`, { revoked_at: now() })).length;
        return await c.audit(tel ? "acces.code_enregistre" : "acces.code_reinitialise", s, { gestionnaire: s.username, sessions_fermees: closed }), { code, closed };
      },
      "POST shop/protection": async (c) => {
        A.fresh(c.session);
        let s = await shopById(c.body.id), v = !!c.body.proteger;
        if (!v && String(c.body.confirm || "").trim() !== s.name) throw fail(400, "Saisissez exactement : " + s.name);
        return await D.upd("cc_projects", { id: s.id }, { access_locked: v, updated_at: now() }), await c.audit(v ? "acces.code_protege" : "acces.code_deprotege", s), { shop: await shopById(s.id) };
      },
      /* Le code est relu dans le coffre après confirmation du code administrateur ; chaque consultation est inscrite au journal */
      "POST shop/code/voir": async (c) => {
        A.fresh(c.session);
        let s = await shopById(c.body.id), code = await D.rpc("cc_code_get", { p_project: s.id });
        if (!code) throw fail(404, "Ce code a \xE9t\xE9 cr\xE9\xE9 avant le coffre : il ne peut pas \xEAtre relu. Choisissez-en un nouveau.");
        return await c.audit("acces.code_consulte", s), { code };
      },
      "POST shop/access": async (c) => {
        let s = await shopById(c.body.id), st = pick(c.body.status, ["active", "blocked"], "Acc\xE8s");
        return await D.upd("cc_projects", { id: s.id }, { access_status: st, updated_at: now() }), st === "blocked" && await D.upd("cc_client_sessions", `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() }), await c.audit(st === "blocked" ? "acces.bloque" : "acces.reactive", s), { shop: await shopById(s.id) };
      },
      "POST shop/secret": async (c) => {
        A.fresh(c.session);
        let s = await shopById(c.body.id), k = pick(c.body.kind, ["github", "database", "vercel"], "Cl\xE9");
        return c.body.remove ? await D.del("cc_secrets", { project_id: s.id, kind: k }) : await setSecret(s.id, k, c.body.value), await c.audit(c.body.remove ? "connexion.cle_retiree" : "connexion.cle_enregistree", s, { type: k }), { shop: await shopById(s.id) };
      },
      "POST shop/profile": async (c) => {
        let s = await shopById(c.body.id), b = c.body, st = { ...s.settings };
        if (b.description !== void 0 && (st.description = str(b.description, 400, "Pr\xE9sentation")), b.cover !== void 0) {
          let v = str(b.cover, 600, "Image");
          st.cover = !v || v === "image" || /^\/(centre\/projets|api\/media)\/[\w.-]+$/.test(v) ? v : url(v, "Image");
        }
        return b.rights && (st.rights = { abonnement: b.rights.abonnement !== !1, demandes: b.rights.demandes !== !1 }), b.session_days !== void 0 && (st.session_days = b.session_days ? int(b.session_days, 1, 90, "Dur\xE9e de session") : null), b.redirect !== void 0 && (st.redirect = pick(b.redirect, ["auto", "direct", "espace"], "Ouverture")), b.activite !== void 0 && (st.activite = pick(b.activite, ["detail", "simple"], "Suivi")), await D.upd("cc_projects", { id: s.id }, { settings: st, updated_at: now() }), await c.audit(b.rights || b.session_days !== void 0 || b.redirect !== void 0 ? "gestionnaire.parametres" : "boutique.presentation", s), { shop: await shopById(s.id) };
      },
      "POST shop/cover": async (c) => {
        let s = await shopById(c.body.id), m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ""));
        if (!m) throw fail(400, "Image invalide.");
        if (m[2].length > 19e4) throw fail(400, "Image trop lourde apr\xE8s r\xE9duction.");
        let h = Buffer.from(m[2].slice(0, 24), "base64");
        if (!(h.toString("latin1", 0, 4) === "RIFF" || h[0] === 255 && h[1] === 216 || h[0] === 137 && h[1] === 80)) throw fail(400, "Ce fichier n\u2019est pas une image.");
        return await D.up("cc_covers", { project_id: s.id, mime: m[1], data: m[2], updated_at: now() }, "project_id"), await D.upd("cc_projects", { id: s.id }, { settings: { ...s.settings, cover: "image", cover_at: Date.now() }, updated_at: now() }), await c.audit("boutique.presentation", s, { nom: "image" }), {};
      },
      "POST shop/embed": async (c) => {
        let s = await shopById(c.body.id);
        if (!s.manager_url) throw fail(400, "Renseignez d\u2019abord l\u2019adresse du gestionnaire.");
        return { embed: await H.canEmbed(s.manager_url) };
      },
      "POST shop/revoke": async (c) => {
        let s = await shopById(c.body.id), l = await D.upd("cc_client_sessions", `project_id=eq.${s.id}&revoked_at=is.null&ended_at=is.null`, { revoked_at: now() });
        return await c.audit("session.revoquee", s, { type: "toutes", nombre: l.length }), { closed: l.length };
      },
      /* Un projet présenté sur le site public n'est jamais ajouté d'office : on peut le retirer des propositions, sans toucher au site */
      "POST site/masquer": async (c) => {
        let u = str(c.body.url, 500, "Adresse", 3), cur = await D.one("cc_settings", { key: "masques" }), l = new Set(cur && cur.value.urls || []);
        return c.body.montrer ? l.delete(u) : l.add(u), await D.up("cc_settings", { key: "masques", value: { urls: [...l].slice(-200) }, updated_at: now() }, "key"), {};
      },
      "GET site/projects": async () => ({ projects: await siteProjects().catch(() => []) }),
      "POST shop/settings": async (c) => {
        let s = await shopById(c.body.id), pr = [].concat(c.body.probes || []).filter((x) => x && (x.url || x.label)).slice(0, 8).map((x) => ({ id: /^[\w-]{4,40}$/.test(x.id || "") ? x.id : crypto.randomUUID().slice(0, 8), label: str(x.label, 80, "Nom du contr\xF4le", 2), url: url(x.url, "Adresse du contr\xF4le"), expect: str(x.expect, 200, "Texte attendu") })), tb = [].concat(c.body.tables || []).filter((x) => x && x.table).slice(0, 8).map((x) => {
          if (!/^[a-zA-Z_][\w]{0,62}$/.test(x.table)) throw fail(400, "Nom de table invalide : " + String(x.table).slice(0, 40));
          return { table: x.table, label: str(x.label || x.table, 80, "Nom") };
        }), list = [].concat(c.body.origins || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 10).map((o) => new URL(url(o, "Origine autoris\xE9e")).origin), st = { ...s.settings, origins: list, probes: pr, tables: tb, redirect: pick(c.body.redirect || "auto", ["auto", "espace", "direct"], "Redirection") };
        return await D.upd("cc_projects", { id: s.id }, { settings: st, updated_at: now() }), await c.audit("boutique.configuration", s, { origines: list, redirection: st.redirect }), { shop: await shopById(s.id) };
      },
      "GET payments": async (c) => {
        let p = c.query, w = "order=paid_on.desc,created_at.desc&limit=1000";
        return p.get("from") && (w += "&paid_on=gte." + date(p.get("from"), "D\xE9but")), p.get("to") && (w += "&paid_on=lte." + date(p.get("to"), "Fin")), p.get("project") && (w += "&project_id=eq." + id(p.get("project"))), { payments: await D.q("cc_payments", w) };
      },
      "POST pay": async (c) => {
        let b = c.body, s = await shopById(b.id);
        if (["closed", "archived"].includes(s.status)) throw fail(400, "Cette boutique est cl\xF4tur\xE9e.");
        let on = date(b.paid_on, "Date", 1);
        if (on > today()) throw fail(400, "La date du paiement ne peut pas \xEAtre dans le futur.");
        let r = await D.rpc("cc_pay", { p_project: s.id, p_amount: int(b.amount, 1, 1e8, "Montant"), p_on: on, p_method: str(b.method, 60, "Moyen"), p_ref: str(b.reference, 120, "R\xE9f\xE9rence"), p_note: str(b.note, 500, "Note"), p_periods: int(b.periods ?? 1, 0, 24, "P\xE9riodes"), p_idem: str(b.idem, 60, "Cl\xE9", 8) });
        return await c.audit("paiement.enregistre", s, { montant: r.amount_xof, echeance: r.new_due }), { payment: r, shop: await shopById(s.id) };
      },
      "POST pay/cancel": async (c) => {
        A.fresh(c.session);
        let r = await D.rpc("cc_pay_cancel", { p_id: id(c.body.id), p_reason: str(c.body.reason, 300, "Motif", 3) }), s = await shopById(r.project_id);
        return await c.audit("paiement.annule", s, { montant: r.amount, motif: c.body.reason, echeance_retablie: r.due_restored }), { shop: s, due_restored: r.due_restored };
      },
      "GET messages": async () => {
        let [messages, camp, templates, lock] = await Promise.all([D.q("cc_messages", "deleted_at=is.null&order=created_at.desc&limit=300"), D.rpc("cc_campaigns"), D.q("cc_templates", "deleted_at=is.null&order=favorite.desc,category,name"), M.globalLock()]);
        return { messages, chiffres: camp.messages, jours: camp.jours, templates, lock, phrase: M.PH };
      },
      "GET deliveries": async (c) => {
        let o = Math.max(0, Number(c.query.get("offset")) || 0), w = (c.query.get("message") ? "&message_id=eq." + id(c.query.get("message")) : "") + (c.query.get("project") ? "&project_id=eq." + id(c.query.get("project")) : "") + ({ vu: "&shown_at=not.is.null", attente: "&shown_at=is.null" }[c.query.get("etat")] || ""), rows = await D.q("cc_deliveries", `select=id,message_id,project_id,occurrence,created_at,shown_at,dismissed_at,cc_messages(title)&order=created_at.desc&offset=${o}&limit=51` + w);
        return { deliveries: rows.slice(0, 50), suite: rows.length > 50 };
      },
      "POST message/preview": async (c) => {
        let b = c.body, m = { mode: b.mode, start_at: b.start_at || now(), end_at: b.end_at, rule: regle(b.rule), days_before: b.days_before };
        return { prochains: R.prochains(m, 8), phrase: R.dire(m) };
      },
      "POST message/recipients": async (c) => ({ recipients: (await audience(c.body)).map((s) => ({ id: s.id, name: s.name, email: s.email, sub_status: s.sub_status, status: s.status })) }),
      "POST message/save": async (c) => {
        let b = c.body, cur = b.id ? await D.one("cc_messages", { id: id(b.id) }) : null;
        if (b.id && !cur) throw fail(404, "Message introuvable.");
        let mode = pick(b.mode, ["now", "scheduled", "recurring", "daily", "every_10_days", "each_login", "on_signup", "before_due", "overdue", "inactive", "incident"], "Fr\xE9quence"), rule = regle(b.rule);
        if (mode === "recurring" && !rule.unit) throw fail(400, "Choisissez la fr\xE9quence.");
        let dt = (v, n) => {
          if (!v) return null;
          let t = new Date(v);
          if (isNaN(t)) throw fail(400, n + " : date invalide.");
          return t.toISOString();
        }, start = mode === "now" ? cur ? cur.start_at : now() : dt(b.start_at, "D\xE9but") || (cur ? cur.start_at : now());
        if (mode === "scheduled" && !b.start_at) throw fail(400, "Choisissez la date d\u2019envoi.");
        if (mode === "scheduled" && !cur && new Date(start) < Date.now() - 6e4) throw fail(400, "La date d\u2019envoi est d\xE9j\xE0 pass\xE9e.");
        let end = dt(b.end_at, "Fin");
        if (end && end <= start) throw fail(400, "La fin doit \xEAtre apr\xE8s le d\xE9but.");
        if (mode === "on_signup" && (b.targets || b.filters)) throw fail(400, "Le message d\u2019inscription s\u2019adresse \xE0 toutes les nouvelles boutiques.");
        let once = mode === "now" || mode === "scheduled", targets = null, filters = null;
        if (mode !== "on_signup") {
          let l = await audience(b);
          if (once || b.targets) {
            if (!l.length) throw fail(400, "Aucune boutique ne correspond : v\xE9rifiez les destinataires.");
            targets = l.map((s) => s.id);
          } else filters = b.filters ? filt(b.filters) : null;
        }
        let lock = pick(b.lock || "none", ["none", "ack", "paid", "manual"], "Verrouillage");
        lock !== "none" && A.fresh(c.session);
        let row = { project_id: null, targets, filters, title: str(b.title, 160, "Titre", 1), body: str(b.body, 4e3, "Message", b.html ? 0 : 1) || " ", kind: pick(b.kind || "info", ["info", "payment", "alert", "maintenance", "news"], "Type"), mode, start_at: start, end_at: end, days_before: int(b.days_before || 7, 1, 365, "Nombre de jours"), rule, category: opt(b.category, TPLC, ""), stop_when_paid: !!b.stop_when_paid, design: design(b.design), html: cleanHtml(b.html), css: cleanCss(b.css), template_id: b.template_id ? id(b.template_id) : null, lock, countdown_to: dt(b.countdown_to, "Compte \xE0 rebours"), updated_at: now() };
        if (row.design.compte && !row.design.cdsrc && !row.countdown_to) throw fail(400, "Ce mod\xE8le affiche un compteur : choisissez sa date et son heure de fin.");
        if (row.design.cdsrc && (row.countdown_to = null), row.countdown_to && !cur && new Date(row.countdown_to) <= /* @__PURE__ */ new Date()) throw fail(400, "La fin du compteur est d\xE9j\xE0 pass\xE9e.");
        cur && cur.start_at !== row.start_at && mode === "recurring" && await D.upd("cc_deliveries", `message_id=eq.${cur.id}&shown_at=is.null`, { dismissed_at: now() });
        let m;
        if (cur) [m] = await D.upd("cc_messages", { id: cur.id }, row);
        else {
          let idem = str(b.idem, 60, "Cl\xE9", 8);
          if ([m] = await D.ins("cc_messages", { ...row, idem }, "idem"), !m) return { message: await D.one("cc_messages", { idem }), duplicate: !0 };
        }
        let remis = await M.dispatch();
        return await c.audit(cur ? "message.modifie" : "message.cree", null, { titre: row.title, frequence: mode, boutiques: targets ? targets.length : void 0, verrouille: lock !== "none" || void 0 }), { message: m, delivered: remis };
      },
      "POST message/state": async (c) => {
        let m = await D.one("cc_messages", { id: id(c.body.id) });
        if (!m) throw fail(404, "Message introuvable.");
        let del = !!c.body.remove;
        return await D.upd("cc_messages", { id: m.id }, del ? { deleted_at: now(), active: !1 } : { active: !!c.body.active, updated_at: now() }), await c.audit(del ? "message.supprime" : c.body.active ? "message.relance" : "message.arrete", null, { titre: m.title }), {};
      },
      "POST lock": async (c) => {
        A.fresh(c.session);
        let b = c.body, cur = await M.globalLock();
        if (!b.active) {
          if (b.phrase !== M.PH) throw fail(400, `Saisissez exactement : ${M.PH}`, "phrase");
          return await D.up("cc_settings", { key: "lock", value: { active: !1 }, updated_at: now() }, "key"), await c.audit("verrouillage.desactive"), { lock: null };
        }
        let until = b.until ? new Date(b.until) : null;
        if (until && (isNaN(until) || until <= /* @__PURE__ */ new Date())) throw fail(400, "La fin du compte \xE0 rebours doit \xEAtre dans le futur.");
        let v = { active: !0, title: str(b.title, 160, "Titre", 1), body: str(b.body, 2e3, "Message", 1), design: design(b.design), until: until ? until.toISOString() : null, since: cur ? cur.since : now() };
        return await D.up("cc_settings", { key: "lock", value: v, updated_at: now() }, "key"), await c.audit("verrouillage.active", null, { titre: v.title }), { lock: v };
      },
      "POST image": async (c) => {
        let m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ""));
        if (!m) throw fail(400, "Image invalide.");
        if (m[2].length > 19e4) throw fail(400, "Image trop lourde apr\xE8s r\xE9duction.");
        let h = Buffer.from(m[2].slice(0, 24), "base64");
        if (!(h.toString("latin1", 0, 4) === "RIFF" || h[0] === 255 && h[1] === 216 || h[0] === 137 && h[1] === 80)) throw fail(400, "Ce fichier n\u2019est pas une image.");
        let [r] = await D.ins("cc_images", { mime: m[1], data: m[2] });
        return { url: "/api/centre?c=image&id=" + r.id };
      },
      "POST template/save": async (c) => {
        let b = c.body, r = { name: str(b.name, 80, "Nom du mod\xE8le", 1), category: pick(b.category, TPLC, "Cat\xE9gorie"), title: str(b.title, 160, "Titre"), body: str(b.body, 4e3, "Message"), design: design(b.design), html: cleanHtml(b.html), css: cleanCss(b.css), favorite: !!b.favorite, updated_at: now() }, [t] = b.id ? await D.upd("cc_templates", { id: id(b.id) }, r) : await D.ins("cc_templates", r);
        if (!t) throw fail(404, "Mod\xE8le introuvable.");
        return await c.audit(b.id ? "modele.modifie" : "modele.cree", null, { nom: t.name }), { template: t };
      },
      "POST template/state": async (c) => {
        let t = await D.one("cc_templates", { id: id(c.body.id) });
        if (!t) throw fail(404, "Mod\xE8le introuvable.");
        return c.body.remove ? (await D.upd("cc_templates", { id: t.id }, { deleted_at: now() }), await c.audit("modele.supprime", null, { nom: t.name })) : await D.upd("cc_templates", { id: t.id }, { favorite: !!c.body.favorite }), {};
      },
      "GET mail": async () => {
        let [m, r, e] = await Promise.all([Mail.conf(), D.q("cc_recipients", "order=created_at"), D.q("cc_emails", "select=id,recipient,kind,severity,subject,body,status,attempts,next_try,error,created_at,sent_at,delivered_at,checked_at,incident_id&order=created_at.desc&limit=200")]);
        return { connected: !!m.vault, from: m.from || "", hint: m.hint || "", recipients: r, emails: e, kinds: X.KINDS };
      },
      "POST mail/config": async (c) => {
        A.fresh(c.session);
        let cur = await Mail.conf();
        if (c.body.remove)
          return cur.vault && await D.rpc("cc_vault_del", { p_id: cur.vault }), await D.del("cc_settings", { key: "mail" }), await c.audit("email.service_retire"), {};
        let from = str(c.body.from, 200, "Adresse d\u2019envoi", 5);
        if (!/^([^<>\r\n]{1,100}<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.test(from)) throw fail(400, "Adresse d\u2019envoi invalide. Exemple : 221 Digital <alertes@221.digital>");
        let v = cur.vault, hint = cur.hint, k = String(c.body.key || "").trim();
        if (k) {
          if (!/^re_[\w]{10,200}$/.test(k)) throw fail(400, "Cl\xE9 Resend invalide : elle commence par re_.");
          v = await D.rpc("cc_vault_put", { p_old: cur.vault || null, p_name: "cc:mail", p_value: k }), hint = k.slice(-4);
        }
        if (!v) throw fail(400, "Ajoutez la cl\xE9 du service d\u2019envoi.");
        return await D.up("cc_settings", { key: "mail", value: { vault: v, hint, from }, updated_at: now() }, "key"), await c.audit("email.service_configure", null, { adresse: from }), {};
      },
      "POST mail/recipient": async (c) => {
        let b = c.body;
        if (b.remove) {
          let [r2] = await D.del("cc_recipients", { id: id(b.remove) });
          return await c.audit("email.destinataire_retire", null, { nom: r2 && r2.email }), {};
        }
        let email = str(b.email, 200, "Adresse e-mail", 5).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, "Adresse e-mail invalide.");
        let r = { email, name: str(b.name, 80, "Nom"), critical: b.critical !== !1, active: b.active !== !1, kinds: [].concat(b.kinds || []).filter((k) => X.KINDS[k]) };
        if (b.id) await D.upd("cc_recipients", { id: id(b.id) }, r);
        else {
          if ((await D.q("cc_recipients", "select=id")).length >= 50) throw fail(400, "50 adresses maximum.");
          await D.ins("cc_recipients", r);
        }
        return await c.audit(b.id ? "email.destinataire_modifie" : "email.destinataire_ajoute", null, { nom: email }), {};
      },
      "POST mail/toggle": async (c) => {
        let [r] = await D.upd("cc_recipients", { id: id(c.body.id) }, { active: !!c.body.active });
        if (!r) throw fail(404, "Adresse introuvable.");
        return await c.audit("email.destinataire_modifie", null, { nom: r.email, type: r.active ? "activ\xE9e" : "d\xE9sactiv\xE9e" }), {};
      },
      "POST mail/recipients": async (c) => {
        let l = [...new Set(String(c.body.emails || "").toLowerCase().split(/[\s,;]+/).filter(Boolean))], bad = l.filter((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
        if (!l.length) throw fail(400, "Indiquez au moins une adresse.");
        if (bad.length) throw fail(400, "Adresse invalide : " + bad[0].slice(0, 80));
        if ((await D.q("cc_recipients", "select=id")).length + l.length > 50) throw fail(400, "50 adresses maximum.");
        let kinds = [].concat(c.body.kinds || []).filter((k) => X.KINDS[k]), r = await D.ins("cc_recipients", l.map((email) => ({ email, kinds, critical: c.body.critical !== !1 })), "email");
        return r.length && await c.audit("email.destinataire_ajoute", null, { nom: r.map((x) => x.email).join(", ").slice(0, 300) }), { ajoutees: r.length, deja: l.length - r.length };
      },
      "POST mail/test": async (c) => {
        if (!(await Mail.conf()).vault) throw fail(400, "Connectez d\u2019abord le service d\u2019envoi.");
        let r = await D.one("cc_recipients", { id: id(c.body.id) });
        if (!r) throw fail(404, "Adresse introuvable.");
        let [e] = await D.ins("cc_emails", { recipient: r.email, kind: "test", severity: "info", subject: "[Test] Alertes 221 Digital", body: `Ceci est un e-mail de test envoy\xE9 depuis votre administration le ${X.when()} (heure de Dakar).

S\u2019il vous parvient, les alertes sont pr\xEAtes.` });
        return await Mail.process(10), await c.audit("email.test", null, { nom: r.email }), { email: await D.one("cc_emails", { id: e.id }, "select=status,error") };
      },
      "POST mail/retry": async (c) => (await D.upd("cc_emails", `id=eq.${id(c.body.id)}&status=in.(failed,bounced,queued)`, { status: "queued", attempts: 0, next_try: now(), error: "", provider_id: null }), await Mail.process(10), {}),
      "POST mail/refresh": async () => Mail.process(20),
      /* Notes : la liste donne un extrait, la page donne la note entière. « rev » empêche deux fenêtres de s'écraser. */
      "GET notes": async (c) => {
        let [n, f] = await Promise.all([D.q("cc_notes", (c.query.get("corbeille") ? "deleted_at=not.is.null" : "deleted_at=is.null") + "&order=pinned.desc,updated_at.desc&limit=3000"), D.q("cc_files", "note_id=not.is.null&ready=is.true&select=note_id&limit=5000")]), k = {};
        for (let x of f) k[x.note_id] = (k[x.note_id] || 0) + 1;
        return { notes: n.map((x) => ({ ...x, files: k[x.id] || 0 })) };
      },
      "GET note": async (c) => {
        let i = id(c.query.get("id")), [n, files] = await Promise.all([D.one("cc_notes", { id: i }), D.q("cc_files", `note_id=eq.${i}&ready=is.true&order=created_at`)]);
        if (!n || n.deleted_at) throw fail(404, "Cette note n\u2019existe plus.");
        return { note: n, files };
      },
      "POST note/save": async (c) => {
        let b = c.body, has = (k) => b[k] !== void 0, r = { updated_at: now() }, quand = (v, l) => {
          if (!v) return null;
          let t = new Date(v);
          if (isNaN(t)) throw fail(400, l + " : date invalide.");
          return t.toISOString();
        };
        if (has("project_id") && (r.project_id = b.project_id ? (await shopById(b.project_id)).id : null), has("title") && (r.title = str(b.title, 200, "Titre")), has("body") && (r.body = String(b.body || ""), r.body.length > 1e5))
          throw fail(400, "Note : 100 000 caract\xE8res maximum.");
        if (has("category") && (r.category = str(b.category, 60, "Cat\xE9gorie") || "G\xE9n\xE9ral"), has("priority") && (r.priority = pick(b.priority, ["low", "normal", "high", "urgent"], "Priorit\xE9")), has("color") && (r.color = pick(b.color || "", ["", "c1", "c2", "c3", "c4", "c5", "c6"], "Couleur")), has("note_date") && (r.note_date = date(b.note_date, "Date") || today()), has("pinned") && (r.pinned = !!b.pinned), has("done") && (r.done = !!b.done), has("due_at") && (r.due_at = quand(b.due_at, "\xC9ch\xE9ance")), has("remind_at") && (r.remind_at = quand(b.remind_at, "Rappel"), r.reminded_at = null), !b.id) {
          let idem = b.nouvel_id && UUID.test(b.nouvel_id) ? { id: b.nouvel_id } : {}, [n2] = await D.ins("cc_notes", { ...r, ...idem }, "id");
          if (n2) return { note: n2 };
          let o = await D.one("cc_notes", { id: b.nouvel_id }), [m] = await D.upd("cc_notes", { id: o.id }, { ...r, rev: o.rev + 1 });
          return { note: m };
        }
        let i = id(b.id), rev = b.rev === void 0 ? null : int(b.rev, 1, 2e9, "Version"), cur = rev === null ? (await D.one("cc_notes", { id: i }) || {}).rev : rev, [n] = await D.upd("cc_notes", `id=eq.${i}&deleted_at=is.null&rev=eq.${cur || 0}`, { ...r, rev: (cur || 0) + 1 });
        if (n) return { note: n };
        let x = await D.one("cc_notes", { id: i });
        if (!x || x.deleted_at) throw fail(404, "Cette note a \xE9t\xE9 supprim\xE9e.");
        return { conflit: !0, note: x };
      },
      "POST note/etat": async (c) => {
        let b = c.body, i = [].concat(b.ids || b.id || []).map(id).slice(0, 200), w = `id=in.(${i.join(",")})`, P2 = { archiver: { archived_at: now(), pinned: !1 }, sortir: { archived_at: null }, supprimer: { deleted_at: now() }, restaurer: { deleted_at: null, archived_at: null } }[b.etat];
        if (!P2 || !i.length) throw fail(400, "Action inconnue.");
        return await D.upd("cc_notes", w, P2), {};
      },
      "POST note/copie": async (c) => {
        let n = await D.one("cc_notes", { id: id(c.body.id) });
        if (!n) throw fail(404, "Note introuvable.");
        let { id: _i, created_at: _c, updated_at: _u, deleted_at: _d, archived_at: _a, reminded_at: _r, rev: _v, ...r } = n, [x] = await D.ins("cc_notes", { ...r, title: ((n.title || "Sans titre") + " (copie)").slice(0, 200), pinned: !1, remind_at: null });
        return { note: x };
      },
      "POST note/effacer": async (c) => {
        let n = await D.one("cc_notes", { id: id(c.body.id) });
        if (!n || !n.deleted_at) throw fail(400, "Placez d\u2019abord cette note dans la corbeille.");
        for (let f of await D.q("cc_files", "note_id=eq." + n.id))
          await D.removeFile(f.path).catch(() => {
          }), await D.del("cc_files", { id: f.id });
        return await D.del("cc_notes", { id: n.id }), {};
      },
      /* Corbeille des projets : un seul à la fois, rétablissable avec tout son historique */
      "POST shop/delete": async (c) => {
        A.fresh(c.session);
        let s = await shopById(c.body.id);
        if (String(c.body.confirm || "").trim().toLowerCase() !== s.name.trim().toLowerCase()) throw fail(400, "Le nom saisi ne correspond pas \xE0 ce projet.");
        let x = s.id.slice(0, 8);
        if (!(await D.upd("cc_projects", `id=eq.${s.id}&deleted_at=is.null`, { deleted_at: now(), trash: { slug: s.slug, username: s.username, status: s.status, access_status: s.access_status, reason: s.status_reason }, slug: s.slug.slice(0, 48) + "-" + x, username: s.username.slice(0, 48) + "-" + x, status: "archived", access_status: "blocked", status_reason: "Supprim\xE9", updated_at: now() })).length) throw fail(404, "Projet d\xE9j\xE0 supprim\xE9.");
        return await D.upd("cc_client_sessions", `project_id=eq.${s.id}&revoked_at=is.null`, { revoked_at: now() }), await D.upd("cc_incidents", `project_id=eq.${s.id}&closed_at=is.null`, { closed_at: now(), status: "resolved", note: "Projet supprim\xE9" }), await c.audit("boutique.supprimee", s), { id: s.id };
      },
      "GET corbeille": async () => ({ projets: (await D.q("cc_projects", "deleted_at=not.is.null&select=id,name,owner_name,site_url,deleted_at,trash,settings&order=deleted_at.desc")).map((p) => ({ ...p, trash: { status: (p.trash || {}).status } })) }),
      "POST shop/undelete": async (c) => {
        let p = await D.one("cc_projects", { id: id(c.body.id) });
        if (!p || !p.deleted_at) throw fail(404, "Ce projet n\u2019est pas dans la corbeille.");
        let t = p.trash || {}, libre = async (k, v) => v && !await D.one("cc_projects", { [k]: v }, "select=id") ? v : p[k];
        await D.upd("cc_projects", { id: p.id }, { deleted_at: null, trash: {}, slug: await libre("slug", t.slug), username: await libre("username", t.username), status: t.status || "active", access_status: t.access_status || "active", status_reason: t.reason || "", updated_at: now() });
        let s = await shopById(p.id);
        return await c.audit("boutique.restauree", s), { shop: s };
      },
      "POST shop/purge": async (c) => {
        A.fresh(c.session);
        let p = await D.one("cc_projects", { id: id(c.body.id) });
        if (!p || !p.deleted_at) throw fail(400, "Placez d\u2019abord ce projet dans la corbeille.");
        if (String(c.body.confirm || "").trim().toLowerCase() !== p.name.trim().toLowerCase()) throw fail(400, "Le nom saisi ne correspond pas \xE0 ce projet.");
        await Bk.make("manuelle");
        for (let f of await D.q("cc_files", "project_id=eq." + p.id)) await D.removeFile(f.path).catch(() => {
        });
        return await D.rpc("cc_project_purge", { p_id: p.id }), await c.audit("boutique.effacee", { id: null, name: p.name }), {};
      },
      /* Activité des gestionnaires : présence, modifications, temps passé */
      "GET activite": async (c) => {
        let p = c.query, from = date(p.get("from"), "D\xE9but", 1), to = date(p.get("to"), "Fin", 1);
        if (Date.parse(to) - Date.parse(from) > 400 * DAYMS || to < from) throw fail(400, "P\xE9riode invalide.");
        let proj = p.get("project") ? id(p.get("project")) : null, kind = p.get("kind") ? pick(p.get("kind"), Act.KINDS, "Type") : null, [st, live] = await Promise.all([D.rpc("cc_activity", { p_from: from, p_to: to, p_project: proj, p_kind: kind }), D.q("cc_client_sessions", `last_seen=gte.${new Date(Date.now() - 864e5).toISOString()}&select=id,parent,project_id,source,ua,created_at,last_seen,last_active,last_page,active_seconds,left_at,ended_at,revoked_at,expires_at&order=last_seen.desc&limit=400` + (proj ? "&project_id=eq." + proj : ""))]);
        return { ...st, live };
      },
      "GET actions": async (c) => {
        let p = c.query, w = `order=created_at.desc,id.desc&offset=${Math.max(0, Number(p.get("offset")) || 0)}&limit=61`;
        if (p.get("from") && (w += "&created_at=gte." + date(p.get("from"), "D\xE9but")), p.get("to") && (w += "&created_at=lt." + dayOf(Date.parse(date(p.get("to"), "Fin")) + DAYMS)), p.get("project") && (w += p.get("project") === "221" ? "&project_id=is.null" : "&project_id=eq." + id(p.get("project"))), p.get("kind") && (w += "&kind=eq." + pick(p.get("kind"), Act.KINDS, "Type")), p.get("q")) {
          let q = String(p.get("q")).replace(/[^\p{L}\p{N} .-]/gu, "").slice(0, 60);
          q && (w += `&or=(item.ilike.*${D.e(q)}*,object.ilike.*${D.e(q)}*)`);
        }
        let l = await D.q("cc_actions", w);
        return { actions: l.slice(0, 60), suite: l.length > 60 };
      },
      "GET presence": async (c) => {
        let p = c.query, o = Math.max(0, Number(p.get("offset")) || 0), l = await D.q("cc_client_sessions", `parent=is.null&select=id,project_id,source,ip,ua,created_at,last_seen,last_active,active_seconds,left_at,ended_at,revoked_at,expires_at&order=created_at.desc&offset=${o}&limit=41` + (p.get("project") ? "&project_id=eq." + id(p.get("project")) : "") + (p.get("from") ? "&created_at=gte." + date(p.get("from"), "D\xE9but") : "")), kids = l.length ? await D.q("cc_client_sessions", `parent=in.(${l.slice(0, 40).map((x) => x.id).join(",")})&select=parent,last_seen,active_seconds,left_at,ended_at&limit=400`) : [];
        return { sessions: l.slice(0, 40).map((s) => {
          let k = kids.filter((x) => x.parent === s.id);
          return { ...s, active_seconds: Math.max(s.active_seconds, k.reduce((a, x) => a + x.active_seconds, 0)), left_at: s.left_at || (k.length && k.every((x) => x.left_at || x.ended_at) ? k.map((x) => x.left_at || x.ended_at).sort().pop() : null) };
        }), suite: l.length > 40 };
      },
      "POST health/run": async (c) => {
        let only = c.body.id && c.body.id !== "plateforme", list = only ? [await shopById(c.body.id)] : c.body.id ? [] : await D.q("cc_shops", "status=in.(active,suspended)&limit=200");
        return only || await H.checkPlatform(), await runShops(list, Date.now() + 5e4), await mailNow(), c.body.id && await c.audit("sante.controle", list[0]), { count: list.length };
      },
      "GET incidents": async () => {
        let [incidents, platform] = await Promise.all([D.q("cc_incidents", "order=closed_at.desc.nullsfirst,opened_at.desc&limit=300"), D.q("cc_checks", "project_id=is.null&order=created_at.desc&limit=30")]);
        return { incidents, platform, comp: X.COMP };
      },
      "POST incident/save": async (c) => {
        let i = await D.one("cc_incidents", { id: id(c.body.id) });
        if (!i) throw fail(404, "Incident introuvable.");
        let st = pick(c.body.status, ["detected", "progress", "resolved", "unresolved"], "Statut"), note = str(c.body.note, 2e3, "Note");
        await D.upd("cc_incidents", { id: i.id }, { note, ...st === "resolved" ? {} : { status: st } });
        let shop = i.project_id ? await shopById(i.project_id) : null;
        return st === "resolved" && !i.closed_at && (i.part.startsWith("f:") && await D.upd("cc_signals", { project_id: i.project_id, key: i.part.slice(2) }, { ok: !0, detail: "", updated_at: now() }), await X.close(i, shop, "Marqu\xE9 comme r\xE9solu dans l\u2019administration."), await mailNow()), await c.audit("incident." + st, shop, { nom: i.feature }), {};
      },
      "GET files": async () => ({ files: await D.q("cc_files", "ready=is.true&order=created_at.desc&limit=500") }),
      "POST file/sign": async (c) => {
        let b = c.body, s = b.project_id ? await shopById(b.project_id) : null, mime = pick(b.mime, ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain", "text/csv", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], "Type de fichier"), size = int(b.size, 1, 10485760, "Taille du fichier"), name = str(b.name, 160, "Nom", 1).replace(/[\\/\0-\x1f"<>]/g, "_"), path = (s ? s.id : "general") + "/" + crypto.randomUUID(), up = await D.signUpload(path), [f] = await D.ins("cc_files", { project_id: s ? s.id : null, name, mime, size, path, caption: str(b.caption, 300, "L\xE9gende"), note_id: b.note_id ? id(b.note_id) : null });
        return { file: f, upload: up };
      },
      "POST file/done": async (c) => {
        let f = await D.one("cc_files", { id: id(c.body.id) });
        if (!f) throw fail(404, "Fichier introuvable.");
        return await D.objectInfo(f.path), await D.upd("cc_files", { id: f.id }, { ready: !0 }), await c.audit("document.ajoute", f.project_id ? await shopById(f.project_id) : null, { nom: f.name }), {};
      },
      "GET file/url": async (c) => {
        let f = await D.one("cc_files", { id: id(c.query.get("id")) });
        if (!f) throw fail(404, "Fichier introuvable.");
        return { url: await D.signRead(f.path, f.mime.startsWith("image/") ? "" : f.name) };
      },
      "POST file/delete": async (c) => {
        A.fresh(c.session);
        let f = await D.one("cc_files", { id: id(c.body.id) });
        if (!f) throw fail(404, "Fichier introuvable.");
        return await D.removeFile(f.path), await D.del("cc_files", { id: f.id }), await c.audit("document.supprime", null, { nom: f.name }), {};
      },
      "GET sante": async (c) => ({ health: (await shopById(c.query.get("id"))).health }),
      "POST comment": async (c) => {
        if (c.body.remove)
          return await D.del("cc_comments", { id: id(c.body.remove) }), {};
        let s = await shopById(c.body.id), [r] = await D.ins("cc_comments", { project_id: s.id, body: str(c.body.body, 4e3, "Commentaire", 1) });
        return { comment: r };
      },
      "GET requests": async () => ({ requests: await D.q("cc_requests", "order=created_at.desc&limit=500") }),
      "POST request/save": async (c) => {
        let r = await D.one("cc_requests", { id: id(c.body.id) });
        if (!r) throw fail(404, "Demande introuvable.");
        let reply = str(c.body.reply, 4e3, "R\xE9ponse");
        return await D.upd("cc_requests", { id: r.id }, { status: pick(c.body.status, ["new", "progress", "done"], "Statut"), reply, replied_at: reply && reply !== r.reply ? now() : r.replied_at, updated_at: now() }), await c.audit("demande.traitee", await shopById(r.project_id), { objet: r.subject, statut: c.body.status }), {};
      },
      "GET notifications": async () => {
        let notifications = await D.q("cc_notifications", "order=created_at.desc&limit=200"), ids = [...new Set(notifications.map((n) => n.incident_id).filter(Boolean))].slice(0, 100);
        return { notifications, incidents: ids.length ? await D.q("cc_incidents", `id=in.(${ids.join(",")})`) : [] };
      },
      "POST notifications/read": async (c) => (await D.upd("cc_notifications", c.body.id ? { id: id(c.body.id) } : "read_at=is.null", { read_at: now() }), {}),
      /* Fil unique des événements : actions, connexions, incidents, envois. Aucune valeur sensible. */
      "GET events": async (c) => {
        let w = c.query.get("project") ? "&project_id=eq." + id(c.query.get("project")) : "", since = c.query.get("from") ? date(c.query.get("from"), "D\xE9but") : null, S = (k) => since ? `&${k}=gte.${since}` : "", [au, lo, inc, de, em, ms] = await Promise.all([D.q("cc_audit", "order=created_at.desc&limit=600" + w + S("created_at")), D.q("cc_logins", "order=created_at.desc&limit=600" + w + S("created_at")), D.q("cc_incidents", "order=opened_at.desc&limit=600" + w + S("opened_at")), D.q("cc_deliveries", "shown_at=not.is.null&order=shown_at.desc&limit=300" + w), w ? [] : D.q("cc_emails", "select=id,recipient,subject,status,error,created_at,delivered_at&order=created_at.desc&limit=200" + S("created_at")), D.q("cc_messages", "select=id,title&limit=1000")]), T = Object.fromEntries(ms.map((m) => [m.id, m.title])), ev = [];
        for (let a of au) ev.push({ id: "a" + a.id, at: a.created_at, type: "action", key: a.action, project_id: a.project_id, project_name: a.project_name, who: a.actor, ip: a.ip, detail: a.detail });
        for (let l of lo) ev.push({ id: "l" + l.id, at: l.created_at, type: "login", key: (l.scope === "admin" ? "admin" : "gestionnaire") + (l.ok ? ".ok" : ".refus"), project_id: l.project_id, who: l.scope === "admin" ? "administrateur" : l.identifier, ip: l.ip, ua: l.ua, detail: { motif: l.reason } });
        for (let i of inc) {
          let d = { fonction: i.feature, erreur: i.error, composant: X.COMP[i.target], gravite: i.severity, constats: i.hits, note: i.note };
          ev.push({ id: "i" + i.id, at: i.opened_at, type: "incident", key: "incident.ouvert", project_id: i.project_id, incident: i, detail: d }), i.closed_at && ev.push({ id: "r" + i.id, at: i.closed_at, type: "incident", key: "incident.resolu", project_id: i.project_id, incident: i, detail: d });
        }
        for (let d of de) ev.push({ id: "d" + d.id, at: d.shown_at, type: "message", key: "message.affiche", project_id: d.project_id, detail: { titre: T[d.message_id] || "Message supprim\xE9" } });
        for (let e of em) ev.push({ id: "e" + e.id, at: e.created_at, type: "email", key: "email." + e.status, detail: { objet: e.subject, destinataire: e.recipient, erreur: e.error } });
        return { events: ev.sort((x, y) => x.at < y.at ? 1 : -1).slice(0, 1200) };
      },
      "GET maintenance": async () => {
        let [ops, incidents, runs] = await Promise.all([D.q("cc_maintenance", "order=starts_at.desc&limit=300"), D.q("cc_incidents", "closed_at=is.null&order=opened_at.desc&limit=100"), D.q("cc_runs", "order=started_at.desc&limit=24")]);
        return { ops, incidents, runs };
      },
      "POST maintenance/save": async (c) => {
        let b = c.body, st = pick(b.status || "planned", ["planned", "progress", "done", "cancelled"], "Statut"), sh = b.project_id ? await shopById(b.project_id) : null, at = b.starts_at ? new Date(b.starts_at) : /* @__PURE__ */ new Date();
        if (isNaN(at)) throw fail(400, "Date invalide.");
        let cur = b.id ? await D.one("cc_maintenance", { id: id(b.id) }) : null, r = { title: str(b.title, 160, "Titre", 1), kind: pick(b.kind || "intervention", ["intervention", "mise_a_jour", "correction", "controle", "migration"], "Type"), status: st, detail: str(b.detail, 4e3, "D\xE9tail"), project_id: sh ? sh.id : null, starts_at: at.toISOString(), ended_at: ["done", "cancelled"].includes(st) ? cur && cur.ended_at || now() : null, updated_at: now() }, [o] = cur ? await D.upd("cc_maintenance", { id: cur.id }, r) : await D.ins("cc_maintenance", r);
        return await c.audit("maintenance." + st, sh, { titre: r.title }), { op: o };
      },
      "GET details": async () => {
        let [diag, st, runs, bk, checks, sec, em, a, shops, errors] = await Promise.all([D.rpc("cc_diag"), settings(), D.q("cc_runs", "order=started_at.desc&limit=40"), D.q("cc_backups", "select=id,kind,counts,size,sha,created_at&order=created_at.desc&limit=30"), D.q("cc_checks", "target=in.(vercel,github)&order=created_at.desc&limit=1500&select=project_id,target,data,created_at,status"), D.q("cc_secrets", "select=project_id,kind,updated_at"), D.q("cc_emails", `created_at=gte.${new Date(Date.now() - 31 * DAYMS).toISOString()}&select=created_at,status&limit=5000`), A.admin(), D.q("cc_shops", "select=id,name,has_code,status,manager_url,widget_seen,health&limit=1000"), D.q("cc_errors", "order=created_at.desc&limit=60")]), seen = {}, deploys = [];
        for (let c of checks) {
          let d = c.data || {}, k = c.target === "vercel" ? d.at && "v" + d.at : d.commit && "g" + d.commit.sha;
          !k || seen[c.project_id + k] || (seen[c.project_id + k] = 1, deploys.push({ project_id: c.project_id, kind: c.target, at: c.target === "vercel" ? d.at : d.commit.at, state: d.state || null, text: c.target === "vercel" ? d.commit : d.commit.message, sha: d.commit && d.commit.sha }));
        }
        let own = await Q.commits(), day = now().slice(0, 10), mail = await Mail.conf(), act = shops.filter((x) => x.status === "active"), V = (ok, l, d) => ({ ok, l, d }), checksSec = [V(diag.tables.every((t) => t.rls && !t.ouverte), "Donn\xE9es ferm\xE9es \xE0 l\u2019acc\xE8s public", `${diag.tables.length} tables prot\xE9g\xE9es`), V(!!a, "Code administrateur hach\xE9", "Chang\xE9 le " + X.when(a.updated_at)), V(!!process.env.VERCEL || null, "Connexion chiffr\xE9e et cookies prot\xE9g\xE9s", process.env.VERCEL ? "HTTPS, cookies inaccessibles aux scripts" : "V\xE9rifiable en ligne seulement"), V(sec.length ? !0 : null, "Cl\xE9s des boutiques chiffr\xE9es", `${sec.length} cl\xE9${sec.length > 1 ? "s" : ""} dans le coffre`), V(act.length ? act.every((x) => x.has_code) : null, "Chaque gestionnaire a son code", act.filter((x) => !x.has_code).length + " sans code"), V(!!mail.vault, "Alertes e-mail connect\xE9es", mail.vault ? "Service connect\xE9" : "Cl\xE9 Resend \xE0 ajouter"), V(bk[0] ? Date.now() - new Date(bk[0].created_at) < 2 * DAYMS : !1, "Sauvegarde r\xE9cente", bk[0] ? X.when(bk[0].created_at) : "Aucune sauvegarde")];
        return { diag, runs, backups: bk, deploys: deploys.sort((x, y) => x.at < y.at ? 1 : -1).slice(0, 60), own, checks: checksSec, errors, config: { env: process.env.VERCEL_ENV || "local", region: process.env.VERCEL_REGION || "", commit: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7), branch: process.env.VERCEL_GIT_COMMIT_REF || "", node: process.version, tasks: st.tasks, ref: D.env("SUPABASE_URL").replace(/^https:\/\/|\.supabase\.co.*$/g, "") }, mail: { connected: !!mail.vault, from: mail.from || "", today: em.filter((x) => x.created_at.slice(0, 10) === day && x.status !== "queued").length, month: em.filter((x) => x.status !== "queued").length, failed: em.filter((x) => ["failed", "bounced"].includes(x.status)).length } };
      },
      "POST backup/make": async (c) => {
        let b = await Bk.make("manuelle");
        return await c.audit("sauvegarde.creee"), { backup: b };
      },
      "GET backup/get": async (c) => {
        A.fresh(c.session);
        let b = await D.one("cc_backups", { id: id(c.query.get("id")) });
        if (!b) throw fail(404, "Sauvegarde introuvable.");
        return await c.audit("sauvegarde.telechargee"), { backup: b };
      },
      "POST backup/restore": async (c) => {
        if (A.fresh(c.session), c.body.confirm !== "RESTAURER") throw fail(400, "Saisissez exactement : RESTAURER");
        let b = await D.one("cc_backups", { id: id(c.body.id) });
        if (!b) throw fail(404, "Sauvegarde introuvable.");
        await Bk.make("manuelle");
        let r = await Bk.restore(b);
        return await c.audit("sauvegarde.restauree", null, { nombre: Object.values(r).reduce((x, y) => x + y, 0) }), { restored: r };
      },
      "POST manager/open": async (c) => {
        let L = require_auth2(), cfg = await L.getConfig();
        if (!cfg.hash) throw fail(409, "Le gestionnaire n\u2019a pas encore de code. Cr\xE9ez-le d\u2019abord sur sa page.");
        let cur = await L.getSession(c.req).catch(() => null);
        return (!cur || cur.role !== "admin") && (await L.openSession(c.req, c.res, "admin", cfg, "administration centrale"), await c.audit("gestionnaire221.ouvert")), { ok: !0 };
      },
      "GET audit": async () => {
        let [audit, errors] = await Promise.all([D.q("cc_audit", "order=created_at.desc&limit=500"), D.q("cc_errors", "order=created_at.desc&limit=100")]);
        return { audit, errors };
      },
      "POST settings": async (c) => {
        A.fresh(c.session);
        let k = pick(c.body.key, Object.keys(DEFAULTS), "Rubrique"), v = {};
        for (let [f, d] of Object.entries(DEFAULTS[k])) {
          let x = (c.body.value || {})[f];
          v[f] = typeof d == "boolean" ? !!x : typeof d == "number" ? int(x, 1, 1440, f) : str(x, 1e3, f);
        }
        return await D.up("cc_settings", { key: k, value: v, updated_at: now() }, "key"), await c.audit("parametres.modifies", null, { rubrique: k }), { settings: await settings() };
      },
      "GET system": async (c) => {
        let t = Date.now();
        return await D.q("cc_settings", "limit=1&select=key"), { env: process.env.VERCEL_ENV || "local", region: process.env.VERCEL_REGION || "", commit: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7), branch: process.env.VERCEL_GIT_COMMIT_REF || "", db_ms: Date.now() - t, runs: await D.q("cc_runs", "order=started_at.desc&limit=12"), host: c.req.headers.host };
      },
      "GET manager221": async () => ({ legacy: await legacy().catch(() => ({ available: !1 })) }),
      "GET security": async (c) => {
        let [sessions, logins, client2, a] = await Promise.all([D.q("cc_admin_sessions", "select=id,ip,ua,created_at,last_seen,expires_at,revoked_at&order=last_seen.desc&limit=30"), D.q("cc_logins", "order=created_at.desc&limit=300"), D.q("cc_client_sessions", `parent=is.null&revoked_at=is.null&ended_at=is.null&expires_at=gt.${now()}&select=id,project_id,ip,ua,created_at,last_seen&order=last_seen.desc&limit=200`), A.admin()]);
        return { sessions, current: c.session.id, logins, client: client2, me: { identifier: a.identifier, hours: a.session_hours, updated_at: a.updated_at } };
      },
      "POST session/revoke": async (c) => {
        let t = pick(c.body.scope, ["admin", "client"], "Type");
        if (c.body.others) await D.upd("cc_admin_sessions", `id=neq.${c.session.id}&revoked_at=is.null`, { revoked_at: now() });
        else {
          let [r] = await D.upd(t === "admin" ? "cc_admin_sessions" : "cc_client_sessions", { id: id(c.body.id) }, { revoked_at: now() });
          t === "client" && await D.upd("cc_client_sessions", { parent: r.id }, { revoked_at: now() });
        }
        return await c.audit("session.revoquee", null, { type: t }), {};
      },
      "POST me/code": async (c) => {
        let a = await A.admin(), b = c.body;
        if (await A.guard("admin", A.ME, c.req), !A.verifyCode(b.old || "", a.code_hash))
          throw await A.log("admin", c.req, !1, A.ME, null, "changement de code"), fail(401, "Code actuel incorrect.");
        if (b.confirm !== b.code) throw fail(400, "Les deux nouveaux codes ne sont pas identiques.");
        let w = A.weakAdmin(b.code);
        if (w) throw fail(400, w);
        if (b.code === b.old) throw fail(400, "Choisissez un code diff\xE9rent de l\u2019actuel.");
        await D.upd("cc_admins", { id: a.id }, { code_hash: A.hashCode(b.code), updated_at: now() });
        let closed = 0;
        return b.others !== !1 && (closed = (await D.upd("cc_admin_sessions", `id=neq.${c.session.id}&revoked_at=is.null`, { revoked_at: now() })).length), await c.audit("admin.code_modifie", null, { sessions_fermees: closed }), { closed };
      },
      "POST me/session": async (c) => {
        let a = await A.admin(), days = int(c.body.days, 1, 90, "Dur\xE9e de session"), exp = new Date(Date.now() + days * 864e5);
        return await D.upd("cc_admins", { id: a.id }, { session_hours: days * 24, updated_at: now() }), await D.upd("cc_admin_sessions", { id: c.session.id }, { expires_at: exp.toISOString() }), A.setCookie(c.res, A.C_ADMIN, A.cookies(c.req)[A.C_ADMIN], days * 86400, "Strict"), await c.audit("admin.duree_session", null, { nom: days + " jours" }), { days };
      }
    };
    Object.assign(admin, Q.routes(A), Ra.routes(), Dom.routes(), Com.routes());
    async function prise(k, moi) {
      return (await D.q("cc_projects", `or=(slug.eq.${D.e(k)},username.eq.${D.e(k)},login_key.eq.${D.e(k)})&select=id`)).some((x) => x.id !== moi);
    }
    async function codesProvisoires() {
      let n = 0;
      for (let p of await D.q("cc_projects", "access_hash=is.null&access_mode=eq.centre&access_locked=is.false&deleted_at=is.null&status=eq.active&select=id,name&limit=10")) {
        let code = A.genNum(), [x] = await D.upd("cc_projects", `id=eq.${p.id}&access_hash=is.null&access_mode=eq.centre`, { access_hash: A.hashCode(code), access_set_at: now(), access_temp: !0 });
        x && (await D.rpc("cc_code_set", { p_project: p.id, p_value: code }), await D.ins("cc_audit", { action: "acces.code_provisoire", project_id: p.id, project_name: p.name, actor: "serveur", detail: {} }), await D.ins("cc_notifications", { kind: "access", severity: "info", title: `Code provisoire cr\xE9\xE9 : ${p.name}`, body: "Il est dans la fiche du projet, rubrique Gestionnaire. Vous pouvez le changer.", project_id: p.id, dedupe: "code:" + p.id }, "dedupe"), n++);
      }
      return n;
    }
    async function runShops(list, until) {
      for (let i = 0; i < list.length && Date.now() < until; i += 5) await Promise.all(list.slice(i, i + 5).map((s) => H.checkShop(s).catch((e) => D.ins("cc_errors", { source: "sant\xE9", message: String(e.message).slice(0, 200) }))));
    }
    var filt = (f) => {
      let o = {}, L = (v, l) => [].concat(v || []).filter((x) => l.includes(x));
      return o.status = L(f.status, ["active", "suspended"]), o.sub_status = L(f.sub_status, ["paye", "attente", "retard", "gratuit", "suspendu"]), f.plan && (o.plan = str(f.plan, 80, "Formule")), f.period && (o.period = pick(f.period, ["free", "month", "quarter", "semester", "year"], "P\xE9riodicit\xE9")), f.health && (o.health = !0), o;
    };
    async function audience(b) {
      let all = await D.q("cc_shops", "status=in.(active,suspended)&select=id,name,email,status,sub_status,plan,period,health&order=name&limit=1000");
      if (b.targets) {
        let t = [].concat(b.targets).map(id);
        return all.filter((s) => t.includes(s.id));
      }
      return all.filter((s) => M.matches({ filters: b.filters ? filt(b.filters) : null }, s));
    }
    async function setSecret(pid, kind, value) {
      let v = str(value, 4e3, "Cl\xE9", 8);
      if (/\s/.test(v)) throw fail(400, "La cl\xE9 ne doit pas contenir d\u2019espace.");
      if (kind === "database" && /^postgres/.test(v)) {
        let h = "";
        try {
          h = new URL(v).hostname;
        } catch {
          throw fail(400, "Cha\xEEne de connexion invalide.");
        }
        if (!/\.neon\.tech$/.test(h)) throw fail(400, "Seules les cha\xEEnes de connexion Neon sont accept\xE9es.");
      }
      await D.rpc("cc_secret_set", { p_project: pid, p_kind: kind, p_value: v, p_hint: /^postgres/.test(v) ? "" : v.slice(-4) });
    }
    async function surveiller(pid, req) {
      if ((await D.q("cc_logins", `scope=eq.client&ok=eq.false&project_id=eq.${pid}&created_at=gte.${new Date(Date.now() - 36e5).toISOString()}&select=id&limit=50`)).length < 50) return;
      if (!(await D.q("cc_logins", `scope=eq.client&ok=eq.true&project_id=eq.${pid}&ip=eq.${D.e(A.ipOf(req))}&created_at=gte.${new Date(Date.now() - 90 * 864e5).toISOString()}&select=id&limit=1`)).length) throw fail(429, "Trop de tentatives sur ce compte. R\xE9essayez dans une heure ou contactez 221 Digital.", "locked");
    }
    async function clientLogin(req, ref, code, byKey) {
      let raw = String(ref || "").trim().slice(0, 120), norm = byKey ? raw : slugify(raw), ident = norm || "?";
      await A.guard("client", ident, req);
      let st = await settings(), p = null;
      if (byKey ? p = await D.one("cc_projects", { public_key: norm }) : norm && (p = await D.one("cc_projects", { slug: norm }) || await D.one("cc_projects", { login_key: norm }) || await D.one("cc_projects", { username: norm }) || (/^[a-z0-9._-]{2,60}$/.test(raw.toLowerCase()) ? await D.one("cc_projects", { username: raw.toLowerCase() }) : null)), p && await surveiller(p.id, req), !A.verifyCode(String(code || "").trim(), p && p.access_hash || A.DUMMY) || !p || !p.access_hash)
        throw await A.log("client", req, !1, ident, p && p.id, "code"), fail(401, "Nom d\u2019utilisateur ou code incorrect.", "bad");
      if (st.maintenance.client_closed) throw fail(503, st.maintenance.message || "Acc\xE8s momentan\xE9ment ferm\xE9 pour maintenance.", "maintenance");
      if (p.access_status !== "active" || p.status !== "active")
        throw await A.log("client", req, !1, ident, p.id, "acc\xE8s ferm\xE9"), fail(403, "Cet acc\xE8s est suspendu. Contactez 221 Digital.", "closed");
      return await A.log("client", req, !0, ident, p.id, "connexion"), { p, days: (p.settings || {}).session_days || st.sessions.client_days };
    }
    async function openShop(req, p, days, source, parent) {
      let t = A.token(), [s] = await D.ins("cc_client_sessions", { project_id: p.id, token_hash: A.sha(t), source, ip: A.ipOf(req), ua: A.uaOf(req), parent: parent || null, expires_at: new Date(Date.now() + days * 864e5).toISOString() });
      return { t, s };
    }
    async function shopSession(tok, pid) {
      if (!tok || String(tok).length !== 43) throw fail(401, "Session expir\xE9e.", "auth");
      let s = await D.one("cc_client_sessions", { token_hash: A.sha(tok) });
      if (!s || s.revoked_at || s.ended_at || new Date(s.expires_at) <= /* @__PURE__ */ new Date() || pid && s.project_id !== pid) throw fail(401, "Session expir\xE9e.", "auth");
      let p = await D.one("cc_shops", { id: s.project_id });
      if (!p || p.status !== "active" || p.access_status !== "active") throw fail(403, "Acc\xE8s suspendu.", "closed");
      return { s, p };
    }
    var pub = (p) => ({ name: p.name, plan: p.plan, price_xof: p.price_xof, period: p.period, next_due: p.next_due, days_left: p.days_left, sub_status: p.sub_status, site_url: p.site_url, has_manager: !!p.manager_url }), originsOf = (p) => [p.site_url, p.manager_url, ...(p.settings || {}).origins || []].filter(Boolean).map((u) => {
      try {
        return new URL(u).origin;
      } catch {
        return "";
      }
    }), root = (s) => s.parent || s.id;
    async function newRequest(p, b) {
      if ((await D.q("cc_requests", `project_id=eq.${p.id}&created_at=gte.${new Date(Date.now() - 36e5).toISOString()}&select=id`)).length >= 5) throw fail(429, "Vous avez d\xE9j\xE0 envoy\xE9 plusieurs demandes. R\xE9essayez plus tard.");
      let [r] = await D.ins("cc_requests", { project_id: p.id, subject: str(b.subject, 160, "Objet", 1), body: str(b.body, 4e3, "Message", 1) });
      return await D.ins("cc_notifications", { kind: "request", severity: "info", title: `Demande de ${p.name}`, body: r.subject, project_id: p.id }), await X.mail({ kind: "request", severity: "info", subject: `Demande de ${p.name} : ${r.subject}`, body: r.body, dedupe: "req:" + r.id }), await mailNow(), {};
    }
    async function handoff(req, s, p) {
      let t = A.token();
      await openHand(req, s, p, t);
      let u = new URL(p.manager_url);
      return u.hash = "acces221=" + t, u.href;
    }
    var openHand = (req, s, p, t) => D.ins("cc_client_sessions", { project_id: p.id, parent: root(s), token_hash: A.sha(A.token()), handoff_hash: A.sha(t), handoff_exp: new Date(Date.now() + 9e4).toISOString(), source: "gestionnaire", ip: A.ipOf(req), ua: A.uaOf(req), expires_at: s.expires_at }), rightsOf = (p) => ({ abonnement: ((p.settings || {}).rights || {}).abonnement !== !1, demandes: ((p.settings || {}).rights || {}).demandes !== !1 }), client = {
      "POST login": async (c) => {
        let { p, days } = await clientLogin(c.req, c.body.shop, c.body.code), { t, s } = await openShop(c.req, p, days, "espace");
        A.setCookie(c.res, A.C_SHOP, t, days * 86400, "Lax");
        let shop = await D.one("cc_shops", { id: p.id }), msgs = await M.sync(shop, s.id), mode = (p.settings || {}).redirect || "auto", live = p.widget_seen && Date.now() - new Date(p.widget_seen) < 30 * 864e5, direct = p.manager_url && mode !== "espace";
        return { shop: p.name, space: !direct };
      },
      "GET me": async (c) => {
        let { s, p } = await shopSession(c.cookie);
        await D.rpc("cc_beat", { p_session: s.id, p_page: "/connexion", p_active: !1 });
        let g = rightsOf(p), [messages, payments, requests] = await Promise.all([M.sync(p, root(s)), g.abonnement ? D.q("cc_payments", `project_id=eq.${p.id}&status=eq.paid&select=amount_xof,paid_on,method&order=paid_on.desc&limit=12`) : [], g.demandes ? D.q("cc_requests", `project_id=eq.${p.id}&select=subject,body,status,reply,created_at&order=created_at.desc&limit=20`) : []]), shop = pub(p);
        if (!g.abonnement) for (let k of ["plan", "price_xof", "period", "next_due", "sub_status"]) delete shop[k];
        return { shop, messages, payments, requests, rights: g, space: ((p.settings || {}).redirect || "auto") === "espace" || !p.manager_url };
      },
      "POST open": async (c) => {
        let { s, p } = await shopSession(c.cookie);
        if (!p.manager_url) throw fail(400, "L\u2019adresse de votre gestionnaire n\u2019est pas encore renseign\xE9e.");
        let h = (p.health || {}).domain || {}, known = (h.data || {}).embed, embed = known === !0 || known === void 0 || Date.now() - new Date(h.at || 0) > 12e5 ? await H.canEmbed(p.manager_url) : known;
        return { next: await handoff(c.req, s, p), embed: embed !== !1, origin: new URL(p.manager_url).origin };
      },
      "POST beat": async (c) => {
        let { s } = await shopSession(c.cookie);
        return await D.rpc("cc_beat", { p_session: s.id, p_page: "/connexion", p_active: c.body.active === !0 }), {};
      },
      "POST ack": async (c) => {
        let { p } = await shopSession(c.cookie);
        return await M.ack(p.id, c.body.ids, c.body.dismiss, c.body.read), {};
      },
      "POST request": async (c) => {
        let { p } = await shopSession(c.cookie);
        if (!rightsOf(p).demandes) throw fail(403, "Les demandes sont ferm\xE9es pour ce compte.");
        return newRequest(p, c.body);
      },
      "POST logout": async (c) => {
        try {
          let { s } = await shopSession(c.cookie);
          await D.upd("cc_client_sessions", `or=(id.eq.${s.id},parent.eq.${s.id})`, { ended_at: now() });
        } catch (e) {
          if (!e.pub) throw e;
        }
        return A.setCookie(c.res, A.C_SHOP, "", 0, "Lax"), {};
      }
    }, widget = {
      exchange: async (c, p) => {
        let [s] = await D.q("cc_client_sessions", `handoff_hash=eq.${A.sha(c.body.token)}&project_id=eq.${p.id}&handoff_exp=gt.${now()}`);
        if (!s) throw fail(401, "Lien expir\xE9.", "auth");
        let t = A.token();
        if (!(await D.upd("cc_client_sessions", `id=eq.${s.id}&handoff_hash=not.is.null`, { token_hash: A.sha(t), handoff_hash: null, handoff_exp: null, last_seen: now() })).length) throw fail(401, "Lien d\xE9j\xE0 utilis\xE9.", "auth");
        return await shopSession(t, p.id), { session: t };
      },
      login: async (c, p) => {
        let r = await clientLogin(c.req, p.public_key, c.body.code, !0), { t } = await openShop(c.req, p, r.days, "gestionnaire");
        return { session: t };
      },
      beat: async (c, p0) => {
        let { s, p } = await shopSession(c.body.session, p0.id);
        return await D.rpc("cc_beat", { p_session: s.id, p_page: String(c.body.page || "/").split(/[?#]/)[0].slice(0, 200), p_active: c.body.active !== !1 }), (!p0.widget_seen || Date.now() - new Date(p0.widget_seen) > 6e5) && await D.upd("cc_projects", { id: p.id }, { widget_seen: now() }), { shop: { name: p.name, sub_status: p.sub_status, days_left: p.days_left }, detail: (p.settings || {}).activite !== "simple", messages: await M.sync(p, root(s)) };
      },
      leave: async (c, p) => {
        let { s } = await shopSession(c.body.session, p.id);
        return await D.upd("cc_client_sessions", `id=in.(${[s.id, s.parent].filter(Boolean).join(",")})`, { left_at: now() }), {};
      },
      actions: async (c, p0) => {
        let { s, p } = await shopSession(c.body.session, p0.id), l = [].concat(c.body.list || []).slice(0, 30), d = (p.settings || {}).activite !== "simple";
        if ((await D.q("cc_actions", `session_id=eq.${s.id}&created_at=gte.${new Date(Date.now() - 6e4).toISOString()}&select=id&limit=200`)).length >= 200) throw fail(429, "Trop d\u2019actions en une minute.");
        return { gardees: await Act.noter({ project_id: p.id, session_id: s.id, source: c.body.declare ? "declare" : "module", account: p.username }, l.map((x) => Act.propre(x || {}, d))) };
      },
      ack: async (c, p) => (await shopSession(c.body.session, p.id), await M.ack(p.id, c.body.ids, c.body.dismiss, c.body.read), {}),
      signal: async (c, p) => {
        await shopSession(c.body.session, p.id);
        let label = str(c.body.label, 80, "Fonction", 2), key = slugify(label), ok = c.body.ok === !0, code = Number.isInteger(c.body.code) ? Math.max(0, Math.min(599, c.body.code)) : null;
        if (!key) throw fail(400, "Fonction invalide.");
        let cur = await D.one("cc_signals", { project_id: p.id, key });
        if (!cur && (await D.q("cc_signals", `project_id=eq.${p.id}&select=key`)).length >= 30) throw fail(429, "Trop de fonctions suivies.");
        let detail = ok ? "" : code >= 500 ? `Erreur du serveur (${code})` : code ? `Demande refus\xE9e (erreur ${code})` : "Le serveur ne r\xE9pond pas";
        if (await D.up("cc_signals", { project_id: p.id, key, label, ok, code, detail, updated_at: now() }, "project_id,key"), !ok) await X.open(p, "server", "f:" + key, label, detail, "critical");
        else if (cur && !cur.ok) {
          let [i] = await D.q("cc_incidents", `project_id=eq.${p.id}&target=eq.server&part=eq.${D.e("f:" + key)}&closed_at=is.null`);
          i && await X.close(i, p, "La fonction a de nouveau \xE9t\xE9 utilis\xE9e avec succ\xE8s.");
        }
        return (!ok || cur && !cur.ok) && await mailNow(), {};
      },
      request: async (c, p) => (await shopSession(c.body.session, p.id), newRequest(p, c.body)),
      logout: async (c, p) => {
        let { s } = await shopSession(c.body.session, p.id);
        return await D.upd("cc_client_sessions", { id: s.id }, { ended_at: now() }), {};
      },
      visit: async (c, p) => {
        let ua = A.uaOf(c.req);
        if (/bot|crawl|spider|preview|lighthouse|headless/i.test(ua) || p.status !== "active") return {};
        let v = crypto.createHmac("sha256", D.cfg().key).update([today(), p.id, A.ipOf(c.req), ua].join("|")).digest("hex").slice(0, 24);
        return (await D.q("cc_visits", `project_id=eq.${p.id}&visitor=eq.${v}&created_at=gte.${new Date(Date.now() - 6e4).toISOString()}&select=id&limit=30`)).length < 30 && await D.ins("cc_visits", { project_id: p.id, visitor: v, path: String(c.body.path || "/").split(/[?#]/)[0].slice(0, 200) }), {};
      }
    };
    function send(res, status, obj) {
      res.statusCode = status, res.setHeader("Content-Type", "application/json; charset=utf-8"), res.setHeader("Cache-Control", "no-store"), res.setHeader("X-Content-Type-Options", "nosniff"), res.setHeader("X-Robots-Tag", "noindex, nofollow"), res.end(JSON.stringify(obj));
    }
    async function body(req) {
      if (req.method !== "POST") return {};
      let t;
      if (req.body !== void 0) t = Buffer.isBuffer(req.body) ? req.body.toString() : typeof req.body == "string" ? req.body : JSON.stringify(req.body);
      else {
        let b = [], n = 0;
        for await (let x of req) {
          if (n += x.length, n > 2e5) throw fail(413, "Contenu trop volumineux.");
          b.push(x);
        }
        t = Buffer.concat(b).toString();
      }
      if (t.length > 2e5) throw fail(413, "Contenu trop volumineux.");
      try {
        let j = JSON.parse(t || "{}");
        if (j && typeof j == "object" && !Array.isArray(j)) return j;
      } catch {
      }
      throw fail(400, "Requ\xEAte invalide.");
    }
    async function work() {
      let run = await D.rpc("cc_run_begin");
      if (!run) return { deja: !0 };
      let out = {}, end = Date.now() + 45e3, ok = !0, step = async (k, f) => {
        try {
          out[k] = await f();
        } catch (e) {
          ok = !1, out[k] = "erreur", await D.ins("cc_errors", { source: "t\xE2che " + k, message: String(e.message).slice(0, 300) }).catch(() => {
          });
        }
      };
      return await step("messages", () => M.dispatch()), await step("echeances", tick), await step("rappels", async () => await rappels() + await Ra.passer()), await step("plateforme", async () => (await H.checkPlatform())[0].pct), await step("domaines", () => Dom.passer(Date.now() + 9e3)), await step("codes", codesProvisoires), await step("quotas", () => Q.passer(Date.now() + 14e3)), await step("boutiques", async () => {
        let st = await settings(), lim = Date.now() - st.tasks.health_minutes * 6e4 + 6e4, l = (await D.q("cc_shops", "status=in.(active,suspended)&limit=1000")).filter((s) => !Object.values(s.health || {}).some((c) => new Date(c.at) > lim)).sort((x, y) => String((x.health.server || {}).at || "").localeCompare(String((y.health.server || {}).at || "")));
        return await runShops(l, end), l.length;
      }), await step("sauvegarde", () => Bk.daily()), await step("emails", async () => (await Mail.process(20)).sent || 0), await D.upd("cc_runs", { id: run }, { ended_at: now(), ok, detail: out }), out;
    }
    var P = require_page();
    module.exports = async (req, res) => {
      let u = new URL(req.url, "http://x"), route = (u.searchParams.get("c") || u.pathname.replace(/^\/api\/centre\/?/, "")).replace(/^\/+|\/+$/g, "");
      try {
        if (route.startsWith("w/")) {
          let o = String(req.headers.origin || "");
          if (res.setHeader("Vary", "Origin"), req.method === "OPTIONS")
            return res.setHeader("Access-Control-Allow-Origin", o || "null"), res.setHeader("Access-Control-Allow-Methods", "POST"), res.setHeader("Access-Control-Allow-Headers", "Content-Type"), res.setHeader("Access-Control-Max-Age", "600"), res.statusCode = 204, res.end();
          if (req.method !== "POST") throw fail(405, "M\xE9thode refus\xE9e.");
          let b2 = await body(req), name = route.slice(2);
          if (!/^b_[0-9a-f]{24}$/.test(b2.key || "")) throw fail(400, "Cl\xE9 de boutique invalide.");
          let p = await D.one("cc_projects", { public_key: b2.key });
          if (!p) throw fail(404, "Boutique inconnue.");
          if (name === "verify") {
            let { p: s } = await shopSession(b2.session, p.id);
            return send(res, 200, { ok: !0, valid: !0, shop: s.slug, username: s.username });
          }
          if (!Object.hasOwn(widget, name)) throw fail(404, "Route inconnue.");
          if (!o || !originsOf(p).includes(o)) throw fail(403, "Ce site n\u2019est pas autoris\xE9 pour cette boutique.", "origin");
          return res.setHeader("Access-Control-Allow-Origin", o), send(res, 200, { ok: !0, ...await widget[name]({ req, res, body: b2 }, p) });
        }
        if (route === "page")
          return res.statusCode = 200, res.setHeader("Content-Type", "text/html; charset=utf-8"), res.setHeader("Cache-Control", "no-store"), res.setHeader("X-Robots-Tag", "noindex, nofollow"), res.setHeader("Content-Security-Policy", P.CSP), res.setHeader("X-Frame-Options", "DENY"), res.setHeader("Referrer-Policy", "no-referrer"), res.setHeader("X-Content-Type-Options", "nosniff"), res.end(P.HTML);
        if (route === "cover") {
          if (!await A.adminSession(req)) throw fail(401, "Session expir\xE9e.", "auth");
          let v = await D.one("cc_covers", { project_id: id(u.searchParams.get("id")) });
          if (!v) throw fail(404, "Aucune image.");
          return res.statusCode = 200, res.setHeader("Content-Type", v.mime), res.setHeader("Cache-Control", "private, max-age=86400"), res.setHeader("X-Content-Type-Options", "nosniff"), res.setHeader("Content-Security-Policy", "default-src 'none'"), res.end(Buffer.from(v.data, "base64"));
        }
        if (route === "image" && req.method === "GET") {
          let v = await D.one("cc_images", { id: id(u.searchParams.get("id")) });
          if (!v) throw fail(404, "Image introuvable.");
          return res.statusCode = 200, res.setHeader("Content-Type", v.mime), res.setHeader("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable"), res.setHeader("Access-Control-Allow-Origin", "*"), res.setHeader("Cross-Origin-Resource-Policy", "cross-origin"), res.setHeader("X-Content-Type-Options", "nosniff"), res.setHeader("Content-Security-Policy", "default-src 'none'"), res.end(Buffer.from(v.data, "base64"));
        }
        if (route === "cron") {
          if (req.method !== "POST" || !await D.rpc("cc_cron_ok", { p_key: String(req.headers["x-tache"] || "") })) throw fail(401, "Non autoris\xE9.");
          return send(res, 200, { ok: !0, ...await work() });
        }
        if (req.method !== "GET") A.sameOrigin(req);
        else if (req.headers["x-centre"] !== "1") throw fail(403, "Requ\xEAte refus\xE9e.", "csrf");
        let b = await body(req);
        if (route.startsWith("c/")) {
          let k2 = req.method + " " + route.slice(2);
          if (!Object.hasOwn(client, k2)) throw fail(404, "Route inconnue.");
          return send(res, 200, { ok: !0, ...await client[k2]({ req, res, body: b, cookie: A.cookies(req)[A.C_SHOP] }) });
        }
        if (route === "state") {
          let a = await A.admin(), s = await A.adminSession(req);
          return send(res, 200, { ok: !0, setup: !a, ready: !!a, logged: !!s, identifier: s && a ? a.identifier : null });
        }
        if (route === "setup" && req.method === "POST") {
          if (await A.admin()) throw fail(403, "Votre acc\xE8s existe d\xE9j\xE0.", "exists");
          await A.guard("admin", A.ME, req), await A.slow();
          let f = await D.one("cc_settings", { key: "first" }), h = Buffer.from(A.sha(String(b.first || "").trim().toUpperCase())), w0 = Buffer.from(f && f.value.hash || "".padEnd(64, "0"));
          if (!f || h.length !== w0.length || !crypto.timingSafeEqual(h, w0) || new Date(f.value.until) < /* @__PURE__ */ new Date())
            throw await A.log("admin", req, !1, A.ME, null, "code temporaire"), fail(401, "Code incorrect ou expir\xE9.", "bad");
          if (!b.code) return send(res, 200, { ok: !0, choose: !0 });
          if (b.confirm !== b.code) throw fail(400, "Les deux codes ne sont pas identiques.");
          let w = A.weakAdmin(b.code);
          if (w) throw fail(400, w);
          if (A.sha(String(b.code).trim().toUpperCase()) === f.value.hash) throw fail(400, "Choisissez un code diff\xE9rent du code temporaire.");
          let [a] = await D.ins("cc_admins", { identifier: A.ME, code_hash: A.hashCode(b.code) });
          return await D.del("cc_settings", { key: "first" }), await A.openAdmin(req, res, a), await A.log("admin", req, !0, A.ME, null, "premi\xE8re connexion"), await D.ins("cc_audit", { actor: A.ME, action: "admin.cree", ip: A.ipOf(req) }), send(res, 200, { ok: !0 });
        }
        if (route === "login" && req.method === "POST") {
          try {
            await A.loginAdmin(req, res, b);
          } catch (e) {
            if (e.code === "locked") {
              let k2 = "lock:" + now().slice(0, 13), [n] = await D.ins("cc_notifications", { kind: "security", severity: "critical", title: "Acc\xE8s administrateur bloqu\xE9 apr\xE8s plusieurs \xE9checs", body: "Adresse IP : " + A.ipOf(req), dedupe: k2 }, "dedupe");
              n && (await X.mail({ kind: "security", severity: "critical", subject: "[S\xE9curit\xE9] Tentatives refus\xE9es sur votre administration", body: `Plusieurs codes incorrects ont \xE9t\xE9 saisis le ${X.when()} (heure de Dakar).
Adresse IP : ${A.ipOf(req)}

L\u2019acc\xE8s est bloqu\xE9 15 minutes pour cette adresse.`, dedupe: k2 }), await mailNow());
            }
            throw e;
          }
          return send(res, 200, { ok: !0 });
        }
        let session = await A.adminSession(req);
        if (!session) throw fail(401, "Session expir\xE9e : reconnectez-vous.", "auth");
        if (route === "logout" && req.method === "POST")
          return await D.upd("cc_admin_sessions", { id: session.id }, { revoked_at: now() }), A.setCookie(res, A.C_ADMIN, "", 0, "Strict"), send(res, 200, { ok: !0 });
        if (route === "reauth" && req.method === "POST") {
          let a = await A.admin();
          if (await A.guard("admin", A.ME, req), !A.verifyCode(b.code || "", a.code_hash))
            throw await A.log("admin", req, !1, A.ME, null, "confirmation"), fail(401, "Code incorrect.");
          return await D.upd("cc_admin_sessions", { id: session.id }, { reauth_at: now() }), send(res, 200, { ok: !0 });
        }
        let k = req.method + " " + route;
        if (!Object.hasOwn(admin, k)) throw fail(404, "Route inconnue.");
        let audit = async (action, shop, detail) => {
          await D.ins("cc_audit", { actor: A.ME, action, project_id: shop ? shop.id : null, project_name: shop ? shop.name : "", detail: detail || {}, ip: A.ipOf(req) });
        };
        return send(res, 200, { ok: !0, ...await admin[k]({ req, res, body: b, query: u.searchParams, session, audit }) });
      } catch (e) {
        return e.pub || (console.error("[centre]", route.slice(0, 40), e.message), D.ins("cc_errors", { source: route.slice(0, 80), message: String(e.message).slice(0, 300) }).catch(() => {
        })), send(res, e.pub ? e.status : 502, { ok: !1, error: e.pub ? e.message : "Le service ne r\xE9pond pas correctement. R\xE9essayez dans un instant.", code: e.code && e.pub ? e.code : "" });
      }
    };
  }
});

// tests/preproduction/essais.js
var require_essais = __commonJS({
  "tests/preproduction/essais.js"(exports, module) {
    "use strict";
    var crypto = __require("node:crypto"), assert = __require("node:assert"), api = require_centre(), H = require_health();
    function appel(route, body, cookies) {
      return new Promise((done, ko) => {
        let h = {}, t = body === void 0 ? void 0 : JSON.stringify(body), res = { statusCode: 200, headersSent: !1, setHeader(k, v) {
          h[k.toLowerCase()] = v;
        }, getHeader: (k) => h[k.toLowerCase()], end(x) {
          let j = {};
          try {
            j = JSON.parse(String(x || "{}"));
          } catch {
          }
          done({ ...j, status: res.statusCode, set: [].concat(h["set-cookie"] || []) });
        } };
        Promise.resolve(api({ method: t === void 0 ? "GET" : "POST", url: "/api/centre?c=" + route.replace("?", "&"), headers: { host: "essais.local", "x-centre": "1", cookie: cookies, "content-type": "application/json", "x-real-ip": "192.0.2.10", "user-agent": "Essais" }, socket: { remoteAddress: "192.0.2.10" }, body: t === void 0 ? void 0 : JSON.parse(t) }, res)).catch(ko);
      });
    }
    module.exports.essais = async function(sql, files, ref) {
      let out = [], log = (...x) => out.push(x.join(" "));
      if (!process.env.SUPABASE_URL.includes(ref)) throw new Error("Base inattendue : essais refus\xE9s.");
      await sql.unsafe("create table if not exists public.cc_migrations (name text primary key, sha text not null, applied_at timestamptz not null default now()); alter table public.cc_migrations enable row level security; revoke all on public.cc_migrations from anon, authenticated, public;"), await sql.begin(async (t) => {
        for (let [f, s] of files) {
          if ((await t`select 1 from public.cc_migrations where name = ${f}`).length) {
            log("base :", f, "d\xE9j\xE0 appliqu\xE9");
            continue;
          }
          await t.unsafe(s), await t`insert into public.cc_migrations (name, sha) values (${f}, ${crypto.createHash("sha256").update(s).digest("hex")})`, log("base :", f, "appliqu\xE9");
        }
      }), await sql.unsafe("notify pgrst, 'reload schema'"), await new Promise((r) => setTimeout(r, 2500));
      let wipe = () => sql.unsafe("truncate public.cc_admins, public.cc_projects, public.cc_messages, public.cc_notifications, public.cc_logins, public.cc_emails, public.cc_recipients, public.cc_runs, public.cc_errors, public.cc_checks, public.cc_incidents, public.cc_maintenance, public.cc_backups, public.cc_notes, public.cc_payments cascade; delete from public.cc_settings where key in ('first','mail','lock','sonde','rappels','quotas','masques','rappels_domaines')").then(() => sql.unsafe("do $x$ begin if to_regclass('public.cc_accounts') is not null then delete from public.cc_accounts where builtin is null or builtin = 'resend'; delete from public.cc_reminders; end if; end $x$")), n = 0, last = null, ok = (l, x) => {
        assert.ok(x, l), n++, log("r\xE9ussi :", l);
      };
      try {
        await wipe();
        let [{ cc_first_code: first }] = await sql`select public.cc_first_code()`, code = crypto.randomBytes(12).toString("hex") + "Aa1!", day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), rid = () => crypto.randomUUID(), jar = () => {
          let c = {};
          return async (route, b2) => {
            let r = last = await appel(route, b2, Object.entries(c).map((x) => x.join("=")).join("; "));
            for (let k of r.set) {
              let [m, v] = k.split(";")[0].split("=");
              c[m] = v;
            }
            return r;
          };
        }, a = jar();
        ok("code temporaire accept\xE9 puis code personnel choisi", (await a("setup", { first })).choose && (await a("setup", { first, code, confirm: code })).status === 200), ok("code temporaire \xE0 usage unique", (await jar()("setup", { first, code, confirm: code })).status === 403), ok("mauvais code refus\xE9", (await jar()("login", { code: "Mauvais-code-1" })).status === 401);
        let d2 = jar();
        ok("connexion par un seul code", (await d2("login", { code })).status === 200 && (await d2("boot")).status === 200);
        let s = await a("shop/save", { name: "Essai pr\xE9production", price_xof: 5e3, next_due: day(-3), site_url: "https://www.221.digital", manager_url: "https://www.221.digital/gestionnaire", github_repo: "https://github.com/senluxe/221.digital-", db_kind: "supabase", db_url: process.env.SUPABASE_URL, settings: {}, secrets: { database: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY } });
        ok("cr\xE9ation d\u2019une boutique" + (s.error ? " " + s.error : ""), s.status === 200);
        let id = s.shop.id;
        ok("modification", (await a("shop/save", { id, price_xof: 6e3 })).shop.price_xof === 6e3), ok("retard calcul\xE9", (await a("boot")).shops[0].sub_status === "retard");
        let p = await a("pay", { id, amount: 6e3, paid_on: day(0), method: "Wave", periods: 1, idem: rid() });
        ok("paiement et \xE9ch\xE9ance", p.status === 200 && p.shop.sub_status !== "retard"), await a("shop/settings", { id, redirect: "auto", origins: [], tables: [{ table: "cc_templates", label: "Mod\xE8les" }], probes: [{ label: "Accueil", url: "https://www.221.digital", expect: "221" }] }), await a("health/run", { id });
        let h = (await a("shop?id=" + id)).shop.health;
        for (let [k, c] of Object.entries(h)) log("  sant\xE9", k, c.pct, c.parts.map((x) => x.l + "=" + x.s + (x.s === "ok" ? "" : " (" + x.d + ")")).join(", "));
        ok("cinq composants contr\xF4l\xE9s", Object.keys(h).length === 5), ok("base r\xE9elle \xE0 100 %", h.database.pct === 100), ok("domaine r\xE9el : site et gestionnaire r\xE9pondent", ["site", "gestionnaire"].every((k) => h.domain.parts.find((x) => x.k === k).s === "ok")), await a("health/run", { id: "plateforme" });
        let pl = (await a("boot")).platform;
        log("  plateforme", pl.pct, pl.parts.map((x) => x.l + "=" + x.s).join(", "));
        for (let k of ["lecture", "ecriture", "coffre", "documents", "site", "contenu", "gestionnaire"]) ok("plateforme : " + k, pl.parts.find((x) => x.k === k).s === "ok");
        let sv = H.RUN.database;
        H.RUN.database = async () => H.sum([H.P("api", "Connexion \xE0 la base", "bad", "Erreur du serveur (500)", "critical")]), await a("health/run", { id });
        let nt = (await a("notifications")).notifications;
        ok("notification pr\xE9cise", nt.some((x) => x.title === "Essai pr\xE9production \u2014 Connexion \xE0 la base \u2014 Intervention n\xE9cessaire")), H.RUN.database = sv, await a("health/run", { id }), ok("incident r\xE9solu tout seul", (await a("incidents")).incidents.some((x) => x.part === "api" && x.status === "resolved"));
        let cl = jar(), lg = await cl("c/login", { shop: "Essai pr\xE9production", code: s.code });
        ok("connexion de la boutique", lg.status === 200), await a("message/save", { targets: [id], title: "Bonjour {{boutique}}", body: "x", mode: "now", idem: rid() }), ok("message re\xE7u", (await cl("c/me")).messages.some((m) => m.title === "Bonjour Essai pr\xE9production")), ok("isolation", (await cl("boot")).status === 401);
        let f = await a("file/sign", { project_id: id, name: "essai.txt", mime: "text/plain", size: 5 });
        if (f.status === 200) {
          let r = await fetch(f.upload, { method: "PUT", headers: { "Content-Type": "text/plain" }, body: "essai" });
          ok("document envoy\xE9", r.ok && (await a("file/done", { id: f.file.id })).status === 200), await a("file/delete", { id: f.file.id });
        } else {
          let g = await a("file/sign", { project_id: id, name: "essai.png", mime: "image/png", size: 5 }), r = await fetch(g.upload, { method: "PUT", headers: { "Content-Type": "image/png" }, body: "essai" });
          ok("document envoy\xE9", r.ok && (await a("file/done", { id: g.file.id })).status === 200), await a("file/delete", { id: g.file.id });
        }
        let ov = await a(`overview?from=${day(-29)}&to=${day(0)}`);
        ok("statistiques par p\xE9riode", ov.status === 200 && ov.now.total.revenue === 6e3 && ov.now.series.length === 30);
        let de = await a("details");
        ok("d\xE9tails techniques", de.status === 200 && de.diag.tables.every((x) => x.rls && !x.ouverte)), log("  base", de.diag.version, Math.round(de.diag.taille / 1048576) + " Mo");
        let sv2 = await a("backup/make", {});
        ok("sauvegarde", sv2.status === 200), ok("restauration sans effet si rien ne manque", Object.keys((await a("backup/restore", { id: sv2.backup.id, confirm: "RESTAURER" })).restored).length === 0), ok("journal", (await a("events")).events.length > 5), ok("intervention", (await a("maintenance/save", { title: "Essai" })).status === 200);
        let op = await cl("c/open", {});
        ok("ouverture du gestionnaire", op.status === 200 && op.next.startsWith("https://www.221.digital/gestionnaire#acces221=")), log("  affichage int\xE9gr\xE9 :", String(op.embed)), ok("isolation des nouvelles routes", (await cl("events")).status === 401 && (await cl("details")).status === 401);
        let n1 = await a("shop/code", { id, username: s.shop.username });
        ok("code du gestionnaire chang\xE9, session ferm\xE9e", n1.status === 200 && (await cl("c/me")).status === 401), ok("ancien code du gestionnaire refus\xE9", (await cl("c/login", { shop: "Essai pr\xE9production", code: s.code })).status === 401), ok("nouveau code du gestionnaire accept\xE9", (await cl("c/login", { shop: "Essai pr\xE9production", code: n1.code })).status === 200), ok("mauvais compte refus\xE9", (await a("shop/code", { id, username: "autre" })).status === 409);
        let c3 = code + "Z9";
        ok("mon code chang\xE9, autre session ferm\xE9e", (await a("me/code", { old: code, code: c3, confirm: c3 })).closed >= 1 && (await d2("boot")).status === 401), ok("mon ancien code refus\xE9", (await jar()("login", { code })).status === 401), ok("le code du gestionnaire n\u2019a pas boug\xE9", (await jar()("c/login", { shop: "Essai pr\xE9production", code: n1.code })).status === 200);
        let [w] = await sql`select count(*)::int n from public.cc_audit where detail::text like ${"%" + n1.code + "%"}`;
        ok("code absent du journal", w.n === 0);
        let b = jar();
        ok("donn\xE9es conserv\xE9es apr\xE8s une nouvelle connexion", (await b("login", { code: c3 })).status === 200 && (await b("boot")).shops.length === 1);
        let N = rid(), no = (await a("note/save", { nouvel_id: N, title: "Essai" })).note;
        await a("note/save", { nouvel_id: N, title: "Essai", body: "rejou\xE9" }), ok("note : cr\xE9ation rejou\xE9e sans doublon", (await a("notes")).notes.filter((x) => x.id === N).length === 1);
        let v2 = (await a("note?id=" + N)).note;
        await a("note/save", { id: N, rev: v2.rev, body: "A" }), ok("note : conflit d\xE9tect\xE9", (await a("note/save", { id: N, rev: v2.rev, body: "B" })).conflit === !0 && no.id === N);
        let e1 = jar();
        await e1("c/login", { shop: "Essai pr\xE9production", code: n1.code }), ok("pr\xE9sence enregistr\xE9e", (await e1("c/beat", { active: !0 })).status === 200);
        let ac = await a(`activite?from=${day(-1)}&to=${day(0)}`);
        ok("activit\xE9 : pr\xE9sence visible", ac.status === 200 && ac.live.some((x) => x.project_id === id)), ok("activit\xE9 : date de d\xE9but connue", !!ac.depuis), ok("activit\xE9 ferm\xE9e aux boutiques", (await e1(`activite?from=${day(-1)}&to=${day(0)}`)).status === 401 && (await e1("actions")).status === 401 && (await e1("notes")).status === 401);
        let re = await a("message/save", { title: "R\xE9p\xE9t\xE9", body: "x", mode: "recurring", targets: [id], rule: { unit: "day", n: 1, tz: "Africa/Dakar" }, idem: rid() });
        ok("programmation enregistr\xE9e" + (re.error || ""), re.status === 200), await Promise.all([1, 2, 3, 4].map(() => e1("c/me")));
        let [dl] = await sql`select count(*)::int n from public.cc_deliveries d join public.cc_messages m on m.id = d.message_id where m.title = 'Répété'`;
        ok("programmation sans doublon", dl.n === 1);
        let ms = await a("messages");
        ok("biblioth\xE8que : 28 mod\xE8les", ms.templates.length === 28);
        let im = await a("image", { data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" });
        ok("image de message" + (im.error || ""), im.status === 200), await sql`delete from public.cc_images`, ok("plusieurs adresses d\u2019alerte", (await a("mail/recipients", { emails: "un@exemple.invalid, deux@exemple.invalid", kinds: ["incident"] })).ajoutees === 2 && (await a("mail")).recipients.length === 2);
        let x2 = (await a("shop/save", { name: "\xC0 effacer", price_xof: 1e3, period: "month", next_due: day(9) })).shop;
        await a("pay", { id: x2.id, amount: 1e3, paid_on: day(0), method: "Wave", periods: 1, idem: rid() }), ok("suppression refus\xE9e sans le nom", (await a("shop/delete", { id: x2.id, confirm: "non" })).status === 400), ok("suppression vers la corbeille", (await a("shop/delete", { id: x2.id, confirm: "\xC0 effacer" })).status === 200 && (await a("boot")).shops.length === 1);
        let un = await a("shop/undelete", { id: x2.id });
        ok("restauration compl\xE8te", un.status === 200 && Number(un.shop.paid_total) === 1e3), await a("shop/delete", { id: x2.id, confirm: "\xC0 effacer" }), ok("effacement d\xE9finitif", (await a("shop/purge", { id: x2.id, confirm: "\xC0 effacer" })).status === 200 && (await a("corbeille")).projets.length === 0), ok("le paiement reste dans les comptes", (await a(`payments?from=${day(-1)}&to=${day(0)}`)).payments.some((y) => y.project_name === "\xC0 effacer"));
        let Q = require_quotas(), Ra = require_rappels();
        await a("reauth", { code: c3 });
        for (let [p2, k] of [["neon", "napi_" + "z".repeat(40)], ["supabase", "sbp_" + "a".repeat(40)], ["vercel", "z".repeat(24)], ["github", "github_pat_" + "z".repeat(40)], ["resend", "re_" + "z".repeat(30)]]) {
          let r = await a("quotas/compte", { provider: p2, label: "Essai", cle: k });
          log("  " + p2, r.status, r.error || ""), ok("service r\xE9el joint, fausse cl\xE9 refus\xE9e : " + p2, r.status === 400 && /refusée|droit/.test(r.error));
        }
        ok("aucune fausse cl\xE9 gard\xE9e", (await sql`select count(*)::int n from public.cc_accounts where builtin is null`)[0].n === 0);
        let [ba] = await sql`select id from public.cc_accounts where builtin = 'base'`;
        ok("base mesur\xE9e r\xE9ellement", (await Q.relever(ba.id, !0)).ok);
        let qu = await a("quotas"), me = qu.ressources.find((x) => x.account_id === ba.id).metrics;
        log("  mesures", me.map((m) => `${m.l} ${m.used}/${m.limit}`).join(", ")), ok("taille plausible", me[0].used > 5e6 && me[0].used < 5e8 && me[1].used != null), ok("code relu dans le coffre", (await a("shop/code/voir", { id })).code === n1.code);
        let [cv] = await sql`select count(*)::int n from public.cc_projects p where p::text like ${"%" + n1.code + "%"}`;
        ok("code absent des tables", cv.n === 0), await a("mail/recipients", { emails: "rappel@exemple.invalid", kinds: ["payment", "note"] }), await a("rappel/reglage", { on: !0, mail: !0, days: [10, 5, 3, 1], heure: 0, objet: "Rappel de renouvellement \u2014 Projet {{projet}}", texte: "\xC9ch\xE9ance {{echeance}}" });
        let gl = (await a("shop/save", { name: "Glam essai", plan: "Business", period: "year", price_xof: 9e4, next_due: day(5) })).shop;
        await Ra.projets(), await Ra.projets();
        let [em] = await sql`select count(*)::int n, max(subject) s from public.cc_emails where dedupe like ${"renouv:" + gl.id + "%"}`;
        ok("rappel de renouvellement : une seule fois", em.n === 1 && em.s === "Rappel de renouvellement \u2014 Projet Glam essai");
        let rp = await a("rappel/save", { title: "Essai rappel", start_at: new Date(Date.now() + 2e3).toISOString(), rule: { unit: "month", n: 1 }, project_id: gl.id });
        await new Promise((r) => setTimeout(r, 2600)), await Promise.all([Ra.perso(), Ra.perso()]);
        let [rq] = await sql`select active, sent, next_at > now() + interval '27 days' futur from public.cc_reminders where id = ${rp.rappel.id}`;
        ok("rappel personnalis\xE9 : parti une fois, prochain dans un mois", rq.active && rq.sent === 1 && rq.futur), ok("rappels ferm\xE9s aux boutiques", (await e1("rappels")).status === 401 && (await e1("quotas")).status === 401);
        let pf = await a("shop/delete", { id: gl.id, confirm: "Glam essai" });
        await a("shop/purge", { id: gl.id, confirm: "Glam essai" }), ok("fiche effac\xE9e" + (pf.error || ""), pf.status === 200);
        let Dm = require_domaines();
        await a("reauth", { code: c3 });
        for (let [nm, ex] of [["amaicosmetics.com", "2027-12-02"], ["terangaresto.com", "2027-08-19"], ["221.digital", "2027-07-27"]]) {
          let r = await a("domaine/save", { name: nm, expires_on: ex });
          ok("domaine enregistr\xE9 : " + nm, r.status === 200 && r.domaine.expires_on === ex), log("  registre", nm, JSON.stringify(r.domaine.registry));
        }
        ok("nom absent du registre reconnu", (await Dm.registre("essai-" + rid().slice(0, 8) + "-221.com")).etat === "introuvable"), ok("domaines ferm\xE9s aux boutiques", (await e1("domaines")).status === 401 && (await e1("jour")).status === 401 && (await e1("commerce?from=2026-12-01&to=2026-12-01")).status === 401);
        let ge = await a("shop/save", { name: "\xC9l\xE9gance Essai", login_name: "\xC9l\xE9gance Essai" });
        ok("code en chiffres", /^\d{8}$/.test(ge.code));
        for (let x of ["\xC9L\xC9GANCE ESSAI", "  elegance essai "]) ok("nom accept\xE9 : " + x, (await jar()("c/login", { shop: x, code: ge.code })).status === 200);
        ok("lettres refus\xE9es", (await a("shop/code", { id: ge.shop.id, code: "abcd1234" })).status === 400), ok("code existant gard\xE9", (await a("shop/code", { id: ge.shop.id, code: "ANCIEN77x", existant: !0 })).status === 200), await a("shop/protection", { id: ge.shop.id, proteger: !0 }), ok("code prot\xE9g\xE9", (await a("shop/code", { id: ge.shop.id })).code === "protege");
        let jo = await a("jour");
        ok("journ\xE9e lue", jo.status === 200 && jo.heures.length === 24 && jo.mesures.admin.n > 5), ok("base sans cl\xE9 : rien d\u2019invent\xE9", (await a(`commerce?from=${day(0)}&to=${day(0)}&project=${ge.shop.id}`)).boutiques[0].etat !== "ok");
        let bo = await a("boot");
        ok("lecture all\xE9g\xE9e", (await a("boot?h=" + bo.h)).same === !0);
        for (let t of ["cc_projects", "cc_settings", "cc_admins", "cc_emails", "cc_actions", "cc_usage", "cc_images", "cc_notes", "cc_accounts", "cc_resources", "cc_reminders", "cc_domains", "cc_registrars"]) {
          let r = await fetch(process.env.SUPABASE_URL + "/rest/v1/" + t + "?limit=1", { headers: { apikey: process.env.SUPABASE_ANON_KEY } });
          ok("cl\xE9 publique refus\xE9e : " + t, [401, 403, 404].includes(r.status));
        }
        return log(n + " essais r\xE9ussis."), { ok: !0, n, out };
      } catch (e) {
        log("\xE9chec \u2014", String(e.message).slice(0, 300), "| derni\xE8re r\xE9ponse :", JSON.stringify({ status: last && last.status, error: last && last.error }));
        let er = await sql`select source, message from public.cc_errors order by created_at desc limit 5`.catch(() => []);
        for (let x of er) log("journal :", x.source, x.message);
        return { ok: !1, n, out };
      } finally {
        await wipe().catch(() => {
        });
      }
    };
  }
});

// supabase/centre/001_centre.sql
var require_centre2 = __commonJS({
  "supabase/centre/001_centre.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 Centre d'administration. Module additif : tables cc_* uniquement, aucune table existante modifi\xE9e.
-- Acc\xE8s : r\xF4le service_role seulement (serveur). RLS active sans politique + droits retir\xE9s \xE0 anon/authenticated.
create table public.cc_admins (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  identifier text not null check (identifier ~ '^[a-z0-9._-]{3,40}$'),
  code_hash text not null, totp_vault uuid, totp_enabled boolean not null default false,
  recovery text[] not null default '{}', session_hours int not null default 12 check (session_hours between 1 and 72),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_admin_sessions (
  id uuid primary key default gen_random_uuid(), admin_id uuid not null references public.cc_admins(id) on delete cascade,
  token_hash text not null unique, ip text, ua text, created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
  expires_at timestamptz not null, reauth_at timestamptz not null default now(), revoked_at timestamptz);
create table public.cc_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'), name text not null check (length(name) between 2 and 120),
  owner_name text not null default '', email text not null default '', phone text not null default '',
  username text not null unique check (username ~ '^[a-z0-9._-]{2,60}$'), access_hash text, access_set_at timestamptz,
  access_status text not null default 'active' check (access_status in ('active','blocked')),
  public_key text not null unique default 'b_' || encode(extensions.gen_random_bytes(12),'hex'),
  site_url text not null default '', manager_url text not null default '',
  status text not null default 'active' check (status in ('active','suspended','closed','archived')), status_reason text not null default '',
  plan text not null default '', price_xof int not null default 0 check (price_xof >= 0),
  period text not null default 'month' check (period in ('free','month','quarter','semester','year')),
  start_date date, next_due date, created_on date not null default current_date,
  github_owner text not null default '', github_repo text not null default '',
  db_kind text not null default 'none' check (db_kind in ('none','supabase','neon')), db_url text not null default '', db_public_key text not null default '',
  vercel_project text not null default '', vercel_team text not null default '', vercel_url text not null default '',
  notes text not null default '', settings jsonb not null default '{}', widget_seen timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz);
create table public.cc_secrets (
  project_id uuid not null references public.cc_projects(id) on delete cascade, kind text not null check (kind in ('github','database','vercel')),
  vault_id uuid not null, hint text not null default '', updated_at timestamptz not null default now(), primary key (project_id, kind));
create table public.cc_payments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete restrict,
  amount_xof int not null check (amount_xof > 0), paid_on date not null default current_date, method text not null default '', reference text not null default '',
  note text not null default '', plan text not null default '', prev_due date, new_due date, status text not null default 'paid' check (status in ('paid','cancelled')),
  cancel_reason text, idem text unique, created_at timestamptz not null default now());
create index on public.cc_payments(project_id, paid_on desc);
create table public.cc_client_sessions (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade,
  token_hash text not null unique, handoff_hash text unique, handoff_exp timestamptz, parent uuid references public.cc_client_sessions(id) on delete cascade,
  source text not null default 'espace', ip text, ua text, created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
  last_page text not null default '', expires_at timestamptz not null, ended_at timestamptz, revoked_at timestamptz);
create index on public.cc_client_sessions(project_id, last_seen desc);
create table public.cc_logins (
  id bigint generated always as identity primary key, scope text not null check (scope in ('admin','client')),
  project_id uuid references public.cc_projects(id) on delete cascade, identifier text not null default '', ok boolean not null, reason text not null default '',
  ip text, ua text, created_at timestamptz not null default now());
create index on public.cc_logins(scope, created_at desc); create index on public.cc_logins(project_id, created_at desc);
create table public.cc_visits (
  id bigint generated always as identity primary key, project_id uuid not null references public.cc_projects(id) on delete cascade,
  visitor text not null, path text not null default '/', created_at timestamptz not null default now());
create index on public.cc_visits(project_id, created_at);
create table public.cc_messages (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete cascade,
  title text not null check (length(title) between 1 and 160), body text not null check (length(body) between 1 and 4000),
  kind text not null default 'info' check (kind in ('info','payment','alert','maintenance','news')),
  mode text not null default 'now' check (mode in ('now','scheduled','daily','every_10_days','each_login','on_signup','before_due','overdue')),
  start_at timestamptz not null default now(), end_at timestamptz, days_before int not null default 7 check (days_before between 1 and 60),
  stop_when_paid boolean not null default false, active boolean not null default true, deleted_at timestamptz, idem text unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_deliveries (
  id uuid primary key default gen_random_uuid(), message_id uuid not null references public.cc_messages(id) on delete cascade,
  project_id uuid not null references public.cc_projects(id) on delete cascade, occurrence text not null,
  created_at timestamptz not null default now(), shown_at timestamptz, shown_count int not null default 0, dismissed_at timestamptz,
  unique (message_id, project_id, occurrence));
create index on public.cc_deliveries(project_id, created_at desc);
create table public.cc_notes (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete set null,
  title text not null default '', body text not null default '', category text not null default 'G\xE9n\xE9ral', priority text not null default 'normal' check (priority in ('low','normal','high')),
  note_date date not null default current_date, pinned boolean not null default false, deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_checks (
  id bigint generated always as identity primary key, run_id uuid not null, project_id uuid not null references public.cc_projects(id) on delete cascade,
  target text not null check (target in ('github','database','vercel','domain')), status text not null check (status in ('ok','problem','down','unconfigured')),
  latency int, detail text not null default '', data jsonb not null default '{}', created_at timestamptz not null default now());
create index on public.cc_checks(project_id, target, created_at desc);
create table public.cc_incidents (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, target text not null,
  detail text not null default '', opened_at timestamptz not null default now(), closed_at timestamptz);
create unique index on public.cc_incidents(project_id, target) where closed_at is null;
create table public.cc_files (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete cascade, name text not null, mime text not null,
  size int not null, path text not null unique, caption text not null default '', ready boolean not null default false, created_at timestamptz not null default now());
create table public.cc_comments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, body text not null check (length(body) between 1 and 4000), created_at timestamptz not null default now());
create table public.cc_requests (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, subject text not null check (length(subject) between 1 and 160),
  body text not null check (length(body) between 1 and 4000), status text not null default 'new' check (status in ('new','progress','done')), reply text not null default '', replied_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_notifications (
  id uuid primary key default gen_random_uuid(), kind text not null, severity text not null default 'info' check (severity in ('info','success','warning','critical')), title text not null, body text not null default '',
  project_id uuid references public.cc_projects(id) on delete cascade, dedupe text unique, read_at timestamptz, created_at timestamptz not null default now());
create table public.cc_audit (
  id bigint generated always as identity primary key, actor text not null, action text not null, project_id uuid, project_name text not null default '', detail jsonb not null default '{}', ip text, created_at timestamptz not null default now());
create index on public.cc_audit(created_at desc);
create table public.cc_errors (id bigint generated always as identity primary key, source text not null, message text not null, created_at timestamptz not null default now());
create table public.cc_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());

create function public.cc_audit_lock() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'Journal d''audit non modifiable.'; end $$;
create trigger cc_audit_lock before update or delete on public.cc_audit for each row execute function public.cc_audit_lock();

create function public.cc_step(p text) returns interval language sql immutable set search_path = '' as $$
  select case p when 'month' then interval '1 month' when 'quarter' then interval '3 months' when 'semester' then interval '6 months' when 'year' then interval '1 year' end $$;
create function public.cc_missed(p_due date, p text) returns int language plpgsql stable set search_path = '' as $$
declare n int := 0; s interval := public.cc_step(p);
begin if p_due is null or s is null then return 0; end if;
  while (p_due + s * n)::date < current_date and n < 240 loop n := n + 1; end loop; return n; end $$;

create view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(ses.online, 0)::int online, ses.last_login, ses.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at)), '{}')
     from (select distinct on (target) * from public.cc_checks where project_id = p.id order by target, created_at desc) c) health
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) filter (where last_seen > now() - interval '90 seconds' and ended_at is null and revoked_at is null and expires_at > now()) online, max(created_at) filter (where parent is null) last_login, max(last_seen) last_seen
  from public.cc_client_sessions where project_id = p.id) ses on true;

-- Secrets : chiffr\xE9s par Supabase Vault, lisibles uniquement par le serveur
create function public.cc_vault_put(p_old uuid, p_name text, p_value text) returns uuid language plpgsql security definer set search_path = '' as $$
begin if p_old is not null then delete from vault.secrets where id = p_old; end if;
  return vault.create_secret(p_value, p_name || ':' || gen_random_uuid(), '221 Digital \u2014 centre'); end $$;
create function public.cc_vault_get(p_id uuid) returns text language sql stable security definer set search_path = '' as $$ select decrypted_secret from vault.decrypted_secrets where id = p_id $$;
create function public.cc_vault_del(p_id uuid) returns void language sql security definer set search_path = '' as $$ delete from vault.secrets where id = p_id $$;
create function public.cc_secret_set(p_project uuid, p_kind text, p_value text, p_hint text) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid; begin
  select vault_id into o from public.cc_secrets where project_id = p_project and kind = p_kind;
  insert into public.cc_secrets(project_id, kind, vault_id, hint) values (p_project, p_kind, public.cc_vault_put(o, 'cc:' || p_project || ':' || p_kind, p_value), p_hint)
  on conflict (project_id, kind) do update set vault_id = excluded.vault_id, hint = excluded.hint, updated_at = now(); end $$;
create function public.cc_secret_get(p_project uuid, p_kind text) returns text language sql stable security definer set search_path = '' as $$
  select public.cc_vault_get(vault_id) from public.cc_secrets where project_id = p_project and kind = p_kind $$;
create function public.cc_secret_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin delete from vault.secrets where id = old.vault_id; return old; end $$;
create trigger cc_secret_gone after delete on public.cc_secrets for each row execute function public.cc_secret_gone();

create function public.cc_pay(p_project uuid, p_amount int, p_on date, p_method text, p_ref text, p_note text, p_periods int, p_idem text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.cc_projects; d date; r public.cc_payments;
begin
  select * into r from public.cc_payments where idem = p_idem; if found then return to_jsonb(r); end if;
  select * into s from public.cc_projects where id = p_project for update; if not found then raise exception 'Boutique introuvable.'; end if;
  d := s.next_due;
  if s.period <> 'free' and p_periods > 0 then d := (coalesce(s.next_due, s.start_date, p_on) + public.cc_step(s.period) * p_periods)::date; end if;
  insert into public.cc_payments(project_id, amount_xof, paid_on, method, reference, note, plan, prev_due, new_due, idem)
    values (p_project, p_amount, p_on, p_method, p_ref, p_note, s.plan, s.next_due, d, p_idem) returning * into r;
  update public.cc_projects set next_due = d, updated_at = now() where id = p_project;
  return to_jsonb(r); end $$;
create function public.cc_pay_cancel(p_id uuid, p_reason text) returns jsonb language plpgsql set search_path = '' as $$
declare r public.cc_payments; back boolean := false;
begin
  select * into r from public.cc_payments where id = p_id for update; if not found or r.status = 'cancelled' then raise exception 'Paiement introuvable ou d\xE9j\xE0 annul\xE9.'; end if;
  update public.cc_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id;
  if r.new_due is distinct from r.prev_due then update public.cc_projects set next_due = r.prev_due, updated_at = now() where id = r.project_id and next_due = r.new_due; back := found; end if;
  return jsonb_build_object('project_id', r.project_id, 'amount', r.amount_xof, 'due_restored', back); end $$;

create function public.cc_dashboard() returns jsonb language sql stable set search_path = '' as $$
with s as (select * from public.cc_shops), m as (select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') mo)
select jsonb_build_object(
 'total', (select count(*) from s where status <> 'archived'), 'active', (select count(*) from s where status = 'active'), 'suspended', (select count(*) from s where status = 'suspended'),
 'archived', (select count(*) from s where status in ('closed','archived')), 'new_today', (select count(*) from s where created_at >= current_date),
 'online', (select count(*) from s where online > 0), 'online_users', (select coalesce(sum(online), 0) from s),
 'clients', (select count(distinct coalesce(nullif(lower(email), ''), nullif(lower(owner_name), ''), id::text)) from s where status in ('active','suspended')),
 'received', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid'),
 'pending', (select coalesce(sum(price_xof), 0) from s where status = 'active' and period <> 'free' and next_due between current_date and current_date + 30),
 'late', (select coalesce(sum(late_amount), 0) from s where status in ('active','suspended')), 'late_count', (select count(*) from s where sub_status = 'retard'),
 'rev_month', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and paid_on >= date_trunc('month', now())),
 'rev_year', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and paid_on >= date_trunc('year', now())),
 'visits_today', (select count(*) from public.cc_visits where created_at >= current_date), 'visitors_today', (select count(distinct (project_id, visitor)) from public.cc_visits where created_at >= current_date),
 'unread', (select count(*) from public.cc_notifications where read_at is null), 'requests', (select count(*) from public.cc_requests where status <> 'done'),
 'incidents', (select count(*) from public.cc_incidents where closed_at is null),
 'months', (select jsonb_agg(jsonb_build_object('m', to_char(mo, 'YYYY-MM'),
    'signups', (select count(*) from public.cc_projects where date_trunc('month', created_on) = mo),
    'revenue', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and date_trunc('month', paid_on) = mo)) order by mo) from m),
 'by_status', (select coalesce(jsonb_object_agg(sub_status, n), '{}') from (select sub_status, count(*) n from s where status <> 'archived' group by 1) x)) $$;

create function public.cc_stats(p_from date, p_to date, p_grain text, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select g::date d, (g + ('1 ' || p_grain)::interval)::date e from generate_series(date_trunc(p_grain, p_from::timestamp), p_to::timestamp, ('1 ' || p_grain)::interval) g),
 v as (select * from public.cc_visits where created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 c as (select * from public.cc_client_sessions where parent is null and created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project))
select jsonb_build_object(
 'series', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'visits', (select count(*) from v where v.created_at >= b.d and v.created_at < b.e), 'visitors', (select count(distinct (project_id, visitor)) from v where v.created_at >= b.d and v.created_at < b.e),
    'logins', (select count(*) from c where c.created_at >= b.d and c.created_at < b.e)) order by d), '[]') from b),
 'visits', (select count(*) from v), 'visitors', (select count(distinct (project_id, visitor)) from v), 'logins', (select count(*) from c),
 'avg_minutes', (select coalesce(round(avg(extract(epoch from last_seen - created_at)) / 60, 1), 0) from c),
 'shops', (select coalesce(jsonb_agg(to_jsonb(t) order by t.visits desc, t.logins desc), '[]') from (select p.id, p.name, (select count(*) from v where v.project_id = p.id) visits, (select count(distinct visitor) from v where v.project_id = p.id) visitors,
    (select count(*) from c where c.project_id = p.id) logins from public.cc_projects p where p.status <> 'archived' and (p_project is null or p.id = p_project)) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select path, count(*) n from v group by 1 order by 2 desc limit 8) t)) $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('centre-prive', 'centre-prive', false, 10485760,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) on conflict (id) do nothing;

do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cc\\_%' loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cc\\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
grant usage on all sequences in schema public to service_role;
`;
  }
});

// supabase/centre/002_alertes_communication.sql
var require_alertes_communication = __commonJS({
  "supabase/centre/002_alertes_communication.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 Centre d'administration, 2e \xE9tape : sant\xE9 d\xE9taill\xE9e, incidents, e-mails, mod\xE8les, campagnes, verrouillage. Additif.
alter table public.cc_checks alter column project_id drop not null, add column parts jsonb not null default '[]', add column pct int;
alter table public.cc_checks drop constraint cc_checks_target_check, drop constraint cc_checks_status_check;
alter table public.cc_checks add constraint cc_checks_target_check check (target in ('github','database','vercel','domain','server')), add constraint cc_checks_status_check check (status in ('ok','partial','problem','down','unconfigured'));
drop index public.cc_incidents_project_id_target_idx;
alter table public.cc_incidents alter column project_id drop not null, add column part text not null default '', add column feature text not null default '', add column error text not null default '',
  add column severity text not null default 'warning' check (severity in ('warning','critical')), add column status text not null default 'detected' check (status in ('detected','progress','resolved','unresolved')),
  add column note text not null default '', add column last_seen timestamptz not null default now(), add column hits int not null default 1;
create unique index cc_incidents_open on public.cc_incidents (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), target, part) where closed_at is null;
alter table public.cc_notifications add column incident_id uuid references public.cc_incidents(id) on delete cascade;
-- fonctions r\xE9ellement utilis\xE9es dans les gestionnaires (module 221) : dernier r\xE9sultat connu
create table public.cc_signals (project_id uuid not null references public.cc_projects(id) on delete cascade, key text not null, label text not null, ok boolean not null, detail text not null default '', code int, updated_at timestamptz not null default now(), primary key (project_id, key));

create table public.cc_recipients (id uuid primary key default gen_random_uuid(), email text not null unique check (email ~ '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$'), active boolean not null default true, kinds text[] not null default '{}', created_at timestamptz not null default now());
create table public.cc_emails (
  id uuid primary key default gen_random_uuid(), recipient text not null, kind text not null, severity text not null default 'info', subject text not null, body text not null,
  status text not null default 'queued' check (status in ('queued','sent','delivered','bounced','failed')), attempts int not null default 0, next_try timestamptz not null default now(),
  provider_id text, error text not null default '', dedupe text unique, incident_id uuid references public.cc_incidents(id) on delete set null, created_at timestamptz not null default now(), sent_at timestamptz, checked_at timestamptz, delivered_at timestamptz);
create index on public.cc_emails (status, next_try);

create table public.cc_templates (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 80), category text not null check (category in ('Annonces','Tarifs','Maintenance','Nouveaut\xE9s','Alertes','F\xE9licitations','Commercial')),
  title text not null default '', body text not null default '', design jsonb not null default '{}', html text not null default '' check (length(html) <= 20000), css text not null default '' check (length(css) <= 20000),
  favorite boolean not null default false, builtin boolean not null default false, deleted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.cc_messages add column design jsonb not null default '{}', add column html text not null default '', add column css text not null default '', add column template_id uuid references public.cc_templates(id) on delete set null,
  add column targets uuid[], add column filters jsonb, add column lock text not null default 'none' check (lock in ('none','ack','paid','manual')), add column countdown_to timestamptz;
-- l'ancienne colonne project_id reste lue ; les nouvelles campagnes utilisent targets / filters
create table public.cc_runs (id bigint generated always as identity primary key, started_at timestamptz not null default now(), ended_at timestamptz, ok boolean, detail jsonb not null default '{}');
create index on public.cc_runs (started_at desc);

create function public.cc_run_begin() returns bigint language plpgsql set search_path = '' as $$
declare r bigint; begin perform pg_advisory_xact_lock(221001);
  if exists (select 1 from public.cc_runs where ended_at is null and started_at > now() - interval '4 minutes') then return null; end if;
  delete from public.cc_runs where started_at < now() - interval '14 days';
  delete from public.cc_checks where created_at < now() - interval '30 days';
  insert into public.cc_runs default values returning id into r; return r; end $$;
create function public.cc_email_claim(p_limit int) returns setof public.cc_emails language sql set search_path = '' as $$
  update public.cc_emails set attempts = attempts + 1, next_try = now() + (array[2,5,15,60,180,720])[least(attempts + 1, 6)] * interval '1 minute'
  where id in (select id from public.cc_emails where status = 'queued' and next_try <= now() order by created_at limit p_limit for update skip locked) returning * $$;
create function public.cc_incident_open(p_project uuid, p_target text, p_part text, p_feature text, p_error text, p_severity text) returns jsonb language plpgsql set search_path = '' as $$
declare i public.cc_incidents; begin
  perform pg_advisory_xact_lock(hashtext(coalesce(p_project::text, 'plateforme') || p_target || p_part));
  select * into i from public.cc_incidents where project_id is not distinct from p_project and target = p_target and part = p_part and closed_at is null;
  if found then update public.cc_incidents set last_seen = now(), hits = hits + 1, error = p_error, detail = p_error where id = i.id; return jsonb_build_object('new', false, 'id', i.id); end if;
  insert into public.cc_incidents (project_id, target, part, feature, error, detail, severity) values (p_project, p_target, p_part, p_feature, p_error, p_error, p_severity) returning * into i;
  return jsonb_build_object('new', true, 'id', i.id, 'opened_at', i.opened_at); end $$;

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(ses.online, 0)::int online, ses.last_login, ses.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from (select distinct on (target) * from public.cc_checks where project_id = p.id order by target, created_at desc) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) filter (where last_seen > now() - interval '90 seconds' and ended_at is null and revoked_at is null and expires_at > now()) online, max(created_at) filter (where parent is null) last_login, max(last_seen) last_seen
  from public.cc_client_sessions where project_id = p.id) ses on true;

-- Adresse priv\xE9e et code de premi\xE8re ouverture : seules des empreintes sont conserv\xE9es pour le code
insert into public.cc_settings (key, value) values ('gate', jsonb_build_object('path', translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', 'xyz'))) on conflict do nothing;
create function public.cc_first_code() returns text language plpgsql security definer set search_path = '' as $$
declare c text; b bytea := extensions.gen_random_bytes(20); a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; begin
  if exists (select 1 from public.cc_admins) then raise exception 'Le compte propri\xE9taire existe d\xE9j\xE0.'; end if;
  c := (select string_agg(substr(a, get_byte(b, i) % 32 + 1, 1) || case when i in (4, 9, 14) then '-' else '' end, '' order by i) from generate_series(0, 19) i);
  insert into public.cc_settings (key, value) values ('first', jsonb_build_object('hash', encode(extensions.digest(c, 'sha256'), 'hex'), 'until', now() + interval '7 days'))
    on conflict (key) do update set value = excluded.value, updated_at = now(); return c; end $$;

do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cc\\_%' loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cc\\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop;
  revoke execute on function public.cc_first_code() from service_role; end $$;
grant usage on all sequences in schema public to service_role;

insert into public.cc_templates (name, category, title, body, design, builtin) values
('Annonce simple', 'Annonces', 'Une information pour vous', 'Bonjour {{boutique}}, voici une nouvelle importante concernant votre espace.', '{"format":"standard","position":"droite","bg":"#FFFFFF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Bandeau d''annonce', 'Annonces', '\xC0 noter', 'Une information courte, visible en haut du gestionnaire.', '{"format":"bandeau","position":"haut","bg":"#0B1122","fg":"#FFFFFF","accent":"#19B7D8","logo":"221"}', true),
('Grande annonce', 'Annonces', 'Un message de 221 Digital', 'Bonjour {{boutique}}, prenez une minute pour lire ce message.', '{"format":"grand","position":"centre","bg":"#0B1122","fg":"#FFFFFF","accent":"#19B7D8","logo":"221"}', true),
('Rappel d''\xE9ch\xE9ance', 'Tarifs', 'Votre abonnement arrive \xE0 \xE9ch\xE9ance', 'Bonjour {{boutique}}, votre abonnement de {{montant}} arrive \xE0 \xE9ch\xE9ance le {{echeance}}. Merci de pr\xE9voir son renouvellement.', '{"format":"standard","position":"droite","bg":"#FFFFFF","fg":"#0E1526","accent":"#D97A12","logo":"221"}', true),
('Paiement en retard', 'Tarifs', 'Votre abonnement est arriv\xE9 \xE0 \xE9ch\xE9ance', 'Votre \xE9ch\xE9ance du {{echeance}} n''est pas encore r\xE9gl\xE9e. Merci de proc\xE9der au renouvellement de votre abonnement.', '{"format":"grand","position":"centre","bg":"#FFFFFF","fg":"#0E1526","accent":"#C32F3E","logo":"221"}', true),
('\xC9volution des tarifs', 'Tarifs', 'Nos tarifs \xE9voluent', 'Bonjour {{boutique}}, voici les nouveaux tarifs et leur date d''application.', '{"format":"standard","position":"centre","bg":"#F4F7FF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Maintenance pr\xE9vue', 'Maintenance', 'Maintenance programm\xE9e', 'Une intervention est pr\xE9vue. Votre site reste en ligne, mais votre gestionnaire pourra \xEAtre ralenti.', '{"format":"bandeau","position":"haut","bg":"#FDF0DC","fg":"#5E3A08","accent":"#D97A12","logo":""}', true),
('Maintenance en cours', 'Maintenance', 'Maintenance en cours', 'Nous intervenons en ce moment. Merci d''attendre la fin avant d''enregistrer vos modifications.', '{"format":"grand","position":"plein","bg":"#0B1122","fg":"#FFFFFF","accent":"#D97A12","logo":"221"}', true),
('Nouvelle fonction', 'Nouveaut\xE9s', 'Du nouveau dans votre gestionnaire', 'D\xE9couvrez la nouvelle fonction disponible d\xE8s maintenant.', '{"format":"compact","position":"droite","bg":"#E9F8F4","fg":"#0B3B32","accent":"#0E9F93","logo":""}', true),
('Alerte importante', 'Alertes', 'Action n\xE9cessaire', 'Bonjour {{boutique}}, un point demande votre attention rapidement.', '{"format":"standard","position":"centre","bg":"#FFF4F5","fg":"#5B121B","accent":"#C32F3E","logo":"221"}', true),
('Bandeau d''alerte', 'Alertes', 'Attention', 'Un incident est en cours. Nous vous tenons inform\xE9 ici.', '{"format":"bandeau","position":"haut","bg":"#C32F3E","fg":"#FFFFFF","accent":"#FFFFFF","logo":""}', true),
('F\xE9licitations', 'F\xE9licitations', 'Bravo {{boutique}} !', 'Votre boutique franchit une belle \xE9tape. Merci de votre confiance.', '{"format":"standard","position":"centre","bg":"#0E3B35","fg":"#FFFFFF","accent":"#6FE3B4","logo":"221"}', true),
('Bienvenue', 'F\xE9licitations', 'Bienvenue chez 221 Digital', 'Bonjour {{boutique}}, votre espace est pr\xEAt. \xC9crivez-nous depuis ce menu d\xE8s que vous avez une question.', '{"format":"grand","position":"centre","bg":"#FFFFFF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Offre commerciale', 'Commercial', 'Une offre pour votre boutique', 'Bonjour {{boutique}}, profitez de cette proposition r\xE9serv\xE9e \xE0 nos clients.', '{"format":"grand","position":"droite","bg":"#121A3A","fg":"#FFFFFF","accent":"#8A63F0","logo":"221"}', true),
('Offre discr\xE8te', 'Commercial', 'Une id\xE9e pour vous', 'Un service compl\xE9mentaire peut vous faire gagner du temps.', '{"format":"compact","position":"gauche","bg":"#FFFFFF","fg":"#0E1526","accent":"#8A63F0","logo":""}', true);
`;
  }
});

// supabase/centre/004_connexion_un_code.sql
var require_connexion_un_code = __commonJS({
  "supabase/centre/004_connexion_un_code.sql"(exports, module) {
    module.exports = `-- Connexion par un seul code et session durable (r\xE9glable de 1 \xE0 90 jours).
alter table public.cc_admins drop constraint cc_admins_session_hours_check;
alter table public.cc_admins add constraint cc_admins_session_hours_check check (session_hours between 1 and 2160), alter column session_hours set default 720, alter column identifier set default 'administrateur';
delete from public.cc_settings where key = 'gate';
`;
  }
});

// supabase/centre/005_espace_travail.sql
var require_espace_travail = __commonJS({
  "supabase/centre/005_espace_travail.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 5e \xE9tape : images des projets, interventions, sauvegardes, diagnostic. Additif.
create table public.cc_covers (project_id uuid primary key references public.cc_projects(id) on delete cascade, mime text not null check (mime in ('image/webp','image/jpeg','image/png')), data text not null check (length(data) <= 400000), updated_at timestamptz not null default now());
create table public.cc_maintenance (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete set null, title text not null check (length(title) between 1 and 160),
  kind text not null default 'intervention' check (kind in ('intervention','mise_a_jour','correction','controle','migration')), status text not null default 'planned' check (status in ('planned','progress','done','cancelled')),
  detail text not null default '' check (length(detail) <= 4000), starts_at timestamptz not null default now(), ended_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_maintenance (starts_at desc);
create table public.cc_backups (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('auto','manuelle')), counts jsonb not null default '{}', size int not null default 0, sha text not null, data jsonb not null, created_at timestamptz not null default now());
create index on public.cc_backups (created_at desc);
create function public.cc_diag() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare j jsonb := '[]'; begin
  if to_regclass('cron.job') is not null then execute $q$ select coalesce(jsonb_agg(jsonb_build_object('nom', b.jobname, 'rythme', b.schedule, 'actif', b.active, 'dernier', (select jsonb_build_object('statut', d.status, 'debut', d.start_time) from cron.job_run_details d where d.jobid = b.jobid order by d.runid desc limit 1)) order by b.jobname), '[]') from cron.job b where b.jobname like 'centre-%' $q$ into j; end if;
  return jsonb_build_object('taille', pg_database_size(current_database()), 'version', split_part(current_setting('server_version'), ' ', 1), 'connexions', (select count(*) from pg_stat_activity where datname = current_database()), 'connexions_max', current_setting('max_connections')::int,
    'demarrage', pg_postmaster_start_time(), 'taches', j,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('nom', c.relname, 'lignes', greatest(c.reltuples, 0)::bigint, 'taille', pg_total_relation_size(c.oid), 'rls', c.relrowsecurity, 'ouverte', has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select')) order by pg_total_relation_size(c.oid) desc), '[]')
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'cc\\_%'),
    'fichiers', (select jsonb_build_object('nombre', count(*), 'taille', coalesce(sum(size), 0)) from public.cc_files where ready)); end $$;
do $$ declare t text; begin
  foreach t in array array['cc_covers','cc_maintenance','cc_backups'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop; end $$;
revoke all on function public.cc_diag() from public, anon, authenticated; grant execute on function public.cc_diag() to service_role;
`;
  }
});

// supabase/centre/006_perfectionnement.sql
var require_perfectionnement = __commonJS({
  "supabase/centre/006_perfectionnement.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 6e \xE9tape : notes, activit\xE9 des gestionnaires, corbeille des projets, programmation, destinataires, biblioth\xE8que, vitesse. Aucune donn\xE9e supprim\xE9e.

-- ---------- notes ----------
alter table public.cc_notes drop constraint cc_notes_priority_check;
alter table public.cc_notes add constraint cc_notes_priority_check check (priority in ('low','normal','high','urgent')),
  add column due_at timestamptz, add column remind_at timestamptz, add column reminded_at timestamptz, add column archived_at timestamptz, add column color text not null default '' check (color = '' or color ~ '^c[1-6]$'),
  add column done boolean not null default false, add column rev int not null default 1;
create index on public.cc_notes (updated_at desc) where deleted_at is null;
create index on public.cc_notes (remind_at) where remind_at is not null and reminded_at is null and deleted_at is null;
create index on public.cc_notes (project_id);
alter table public.cc_files add column note_id uuid references public.cc_notes(id) on delete set null;
create index on public.cc_files (note_id) where note_id is not null; create index on public.cc_files (project_id);

-- ---------- corbeille des projets : la suppression est r\xE9versible ; l'historique des paiements est toujours conserv\xE9 ----------
alter table public.cc_projects add column deleted_at timestamptz, add column trash jsonb not null default '{}';
alter table public.cc_payments add column project_name text not null default '';
alter table public.cc_payments alter column project_id drop not null; alter table public.cc_payments drop constraint cc_payments_project_id_fkey;
alter table public.cc_payments add constraint cc_payments_project_id_fkey foreign key (project_id) references public.cc_projects(id) on delete set null;
create function public.cc_project_purge(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare n text; begin
  select name into n from public.cc_projects where id = p_id and deleted_at is not null for update; if not found then raise exception 'Placez d''abord ce projet dans la corbeille.'; end if;
  update public.cc_payments set project_name = n where project_id = p_id; delete from public.cc_projects where id = p_id; end $$;

-- ---------- activit\xE9 des gestionnaires ----------
alter table public.cc_client_sessions add column last_active timestamptz, add column active_seconds int not null default 0, add column left_at timestamptz;
create index on public.cc_client_sessions (project_id, created_at desc) where parent is null;
create index on public.cc_client_sessions (created_at desc);
create table public.cc_actions (
  id bigint generated always as identity primary key, project_id uuid references public.cc_projects(id) on delete cascade, session_id uuid references public.cc_client_sessions(id) on delete set null,
  source text not null default 'module' check (source in ('module','declare','central','origine')), account text not null default '',
  kind text not null check (kind in ('ajout','modification','suppression','autre')), object text not null default '' check (length(object) <= 60), item text not null default '' check (length(item) <= 200),
  before jsonb, after jsonb, ok boolean not null default true, code int, page text not null default '', created_at timestamptz not null default now());
create index on public.cc_actions (created_at desc); create index on public.cc_actions (project_id, created_at desc);
create table public.cc_usage (project_id uuid not null references public.cc_projects(id) on delete cascade, jour date not null, heure smallint not null, page text not null, secondes int not null default 0, primary key (project_id, jour, heure, page));
create index on public.cc_usage (jour);
insert into public.cc_settings (key, value) values ('activite', jsonb_build_object('depuis', now())) on conflict (key) do nothing;

create function public.cc_beat(p_session uuid, p_page text, p_active boolean) returns void language plpgsql set search_path = '' as $$
declare s public.cc_client_sessions; d int; begin
  select * into s from public.cc_client_sessions where id = p_session for update; if not found then return; end if;
  d := case when p_active then least(60, greatest(0, extract(epoch from now() - s.last_seen)::int)) else 0 end;
  if extract(epoch from now() - s.last_seen) > 120 then d := 0; end if;
  update public.cc_client_sessions set last_seen = now(), left_at = null, last_page = left(p_page, 200), last_active = case when p_active then now() else last_active end, active_seconds = active_seconds + d where id = p_session;
  if s.parent is not null then update public.cc_client_sessions set last_seen = now(), left_at = null, last_active = case when p_active then now() else last_active end where id = s.parent; end if;
  if d > 0 then insert into public.cc_usage values (s.project_id, current_date, extract(hour from now()), left(p_page, 120), d) on conflict (project_id, jour, heure, page) do update set secondes = public.cc_usage.secondes + excluded.secondes; end if; end $$;

create function public.cc_activity(p_from date, p_to date, p_project uuid default null, p_kind text default null) returns jsonb language sql stable set search_path = '' as $$
with a as (select * from public.cc_actions where created_at >= p_from and created_at < p_to + 1 and (p_project is null or project_id = p_project) and (p_kind is null or kind = p_kind)),
 c as (select * from public.cc_client_sessions where parent is null and created_at >= p_from and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 u as (select * from public.cc_usage where jour between p_from and p_to and (p_project is null or project_id = p_project)),
 da as (select created_at::date d, count(*) filter (where kind = 'ajout') ajouts, count(*) filter (where kind = 'modification') modifications, count(*) filter (where kind = 'suppression') suppressions, count(*) filter (where kind = 'autre') autres from a where ok group by 1),
 dc as (select created_at::date d, count(*) n from c group by 1), du as (select jour d, sum(secondes) s from u group by 1)
select jsonb_build_object(
 'serie', (select jsonb_agg(jsonb_build_object('d', g::date, 'ajouts', coalesce(da.ajouts, 0), 'modifications', coalesce(da.modifications, 0), 'suppressions', coalesce(da.suppressions, 0), 'autres', coalesce(da.autres, 0), 'connexions', coalesce(dc.n, 0), 'minutes', round(coalesce(du.s, 0) / 60.0)) order by g)
   from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g left join da on da.d = g::date left join dc on dc.d = g::date left join du on du.d = g::date),
 'boutiques', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select p.id, p.name, p.widget_seen, p.status, coalesce(x.ajouts, 0) ajouts, coalesce(x.produits, 0) produits, coalesce(x.modifications, 0) modifications, coalesce(x.suppressions, 0) suppressions, coalesce(x.echecs, 0) echecs, x.derniere, coalesce(y.n, 0) connexions, coalesce(z.s, 0) secondes
     from public.cc_projects p
     left join (select project_id, count(*) filter (where kind = 'ajout' and ok) ajouts, count(*) filter (where kind = 'ajout' and ok and object = 'produits') produits, count(*) filter (where kind = 'modification' and ok) modifications, count(*) filter (where kind = 'suppression' and ok) suppressions, count(*) filter (where not ok) echecs, max(created_at) derniere from a group by 1) x on x.project_id = p.id
     left join (select project_id, count(*) n from c group by 1) y on y.project_id = p.id left join (select project_id, sum(secondes) s from u group by 1) z on z.project_id = p.id
     where p.deleted_at is null and p.status in ('active','suspended') and (p_project is null or p.id = p_project)) t),
 'objets', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select object objet, count(*) n from a where ok and object <> '' group by 1 order by 2 desc limit 10) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select page, sum(secondes) s from u group by 1 order by 2 desc limit 10) t),
 'heures', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select extract(isodow from jour)::int j, heure h, sum(secondes) s from u group by 1, 2) t),
 'central', (select count(*) from a where project_id is null),
 'duree', (select coalesce(round(avg(active_seconds)), 0) from public.cc_client_sessions where created_at >= p_from and created_at < p_to + 1 and active_seconds > 0 and (p_project is null or project_id = p_project)),
 'depuis', (select value->>'depuis' from public.cc_settings where key = 'activite')) $$;

-- ---------- communication : programmation pr\xE9cise, nouvelles conditions, images ----------
alter table public.cc_messages drop constraint cc_messages_mode_check, drop constraint cc_messages_days_before_check;
alter table public.cc_messages add constraint cc_messages_mode_check check (mode in ('now','scheduled','recurring','daily','every_10_days','each_login','on_signup','before_due','overdue','inactive','incident')),
  add constraint cc_messages_days_before_check check (days_before between 1 and 365), add column rule jsonb not null default '{}', add column category text not null default '';
create index on public.cc_deliveries (created_at desc); create index on public.cc_deliveries (message_id);
create function public.cc_campaigns() returns jsonb language sql stable set search_path = '' as $$
select jsonb_build_object('messages', (select coalesce(jsonb_object_agg(message_id, jsonb_build_object('remis', n, 'vus', v, 'fermes', f, 'dernier', d)), '{}') from (select message_id, count(*) n, count(shown_at) v, count(dismissed_at) f, max(shown_at) d from public.cc_deliveries group by 1) t),
 'jours', (select coalesce(jsonb_agg(jsonb_build_object('d', g::date, 'remis', coalesce(r.n, 0), 'vus', coalesce(v.n, 0)) order by g), '[]') from generate_series(current_date - 29, current_date, interval '1 day') g
   left join (select created_at::date d, count(*) n from public.cc_deliveries where created_at >= current_date - 29 group by 1) r on r.d = g::date left join (select shown_at::date d, count(*) n from public.cc_deliveries where shown_at >= current_date - 29 group by 1) v on v.d = g::date)) $$;
create table public.cc_images (id uuid primary key default gen_random_uuid(), mime text not null check (mime in ('image/webp','image/jpeg','image/png')), data text not null check (length(data) <= 400000), created_at timestamptz not null default now());
alter table public.cc_templates drop constraint cc_templates_category_check;
alter table public.cc_templates add constraint cc_templates_category_check check (category in ('Annonces','Tarifs','Maintenance','Nouveaut\xE9s','Alertes','F\xE9licitations','Commercial','Compte \xE0 rebours','Minimaliste','\xC9l\xE9gant'));

-- ---------- alertes : chaque adresse a son nom et ses choix ----------
alter table public.cc_recipients add column name text not null default '' check (length(name) <= 80), add column critical boolean not null default true;
do $$ begin if to_regprocedure('public.cc_watchdog()') is not null then
  execute replace(pg_get_functiondef('public.cc_watchdog()'::regprocedure), 'from public.cc_recipients where active loop', 'from public.cc_recipients where active and critical loop'); end if; end $$;

-- ---------- vitesse : dernier contr\xF4le lu directement par l'index, sans trier tout l'historique ----------
create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(onl.n, 0)::int online, lg.created_at last_login, ls.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from unnest(array['github','database','vercel','domain','server']) t(k) cross join lateral (select * from public.cc_checks where project_id = p.id and target = t.k order by created_at desc limit 1) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents,
  coalesce(onl.a, 0)::int active_now, ls.left_at
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

-- statistiques : un seul passage par table au lieu d'une lecture par jour
create or replace function public.cc_stats(p_from date, p_to date, p_grain text, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select g::date d from generate_series(date_trunc(p_grain, p_from::timestamp), p_to::timestamp, ('1 ' || p_grain)::interval) g),
 v as (select date_trunc(p_grain, created_at)::date d, project_id, visitor, path from public.cc_visits where created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 c as (select date_trunc(p_grain, created_at)::date d, project_id, created_at, last_seen, active_seconds from public.cc_client_sessions where parent is null and created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 vd as (select d, count(*) n, count(distinct (project_id, visitor)) u from v group by 1), cd as (select d, count(*) n from c group by 1),
 vp as (select project_id, count(*) n, count(distinct visitor) u from v group by 1), cp as (select project_id, count(*) n from c group by 1)
select jsonb_build_object(
 'series', (select coalesce(jsonb_agg(jsonb_build_object('d', b.d, 'visits', coalesce(vd.n, 0), 'visitors', coalesce(vd.u, 0), 'logins', coalesce(cd.n, 0)) order by b.d), '[]') from b left join vd on vd.d = b.d left join cd on cd.d = b.d),
 'visits', (select count(*) from v), 'visitors', (select count(distinct (project_id, visitor)) from v), 'logins', (select count(*) from c),
 'avg_minutes', (select coalesce(round(avg(extract(epoch from last_seen - created_at)) / 60, 1), 0) from c),
 'shops', (select coalesce(jsonb_agg(to_jsonb(t) order by t.visits desc, t.logins desc), '[]') from (select p.id, p.name, coalesce(vp.n, 0) visits, coalesce(vp.u, 0) visitors, coalesce(cp.n, 0) logins from public.cc_projects p left join vp on vp.project_id = p.id left join cp on cp.project_id = p.id
    where p.status <> 'archived' and p.deleted_at is null and (p_project is null or p.id = p_project)) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select path, count(*) n from v group by 1 order by 2 desc limit 8) t)) $$;
create index if not exists cc_visits_created on public.cc_visits (created_at);

-- ---------- biblioth\xE8que : les exemples jamais modifi\xE9s laissent la place aux nouveaux ----------
update public.cc_templates set deleted_at = now() where builtin and not favorite and deleted_at is null and updated_at = created_at;
insert into public.cc_templates (name, category, title, body, design, builtin) values
('Annonce illustr\xE9e', 'Annonces', 'Une nouvelle importante', 'Bonjour {{boutique}}, voici ce qui change dans votre espace cette semaine.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#2F6BFF", "art": "megaphone", "place": "haut", "logo": "", "v": 6}', true),
('Bandeau encre', 'Annonces', '\xC0 noter', 'Une information courte, visible en haut du gestionnaire.', '{"format": "bandeau", "position": "haut", "bg": "#0B1122", "bg2": "#16275C", "fg": "#FFFFFF", "accent": "#2BC4EC", "logo": "221", "v": 6}', true),
('Grande annonce 221', 'Annonces', 'Un message de 221 Digital', 'Bonjour {{boutique}}, prenez une minute pour lire ce message.', '{"format": "grand", "position": "centre", "bg": "#0B1122", "bg2": "#1B3A9C", "fg": "#FFFFFF", "accent": "#2BC4EC", "logo": "221", "police": "titre", "titre": "grand", "v": 6}', true),
('Annonce en deux colonnes', 'Annonces', 'Le programme du mois', 'Bonjour {{boutique}}, retrouvez les dates \xE0 retenir et pr\xE9parez vos prochaines actions.', '{"format": "grand", "position": "centre", "bg": "#F4F7FF", "fg": "#0E1526", "accent": "#4B5BE6", "art": "calendrier", "place": "cote", "logo": "", "v": 6}', true),
('Message sobre', 'Minimaliste', 'Un mot pour vous', 'Bonjour {{boutique}}, ce message ne demande aucune action de votre part.', '{"format": "compact", "position": "droite", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0E1526", "radius": 12, "logo": "", "v": 6}', true),
('Filet de couleur', 'Minimaliste', 'Information', 'Votre espace a \xE9t\xE9 mis \xE0 jour. Vos donn\xE9es n\u2019ont pas chang\xE9.', '{"format": "compact", "position": "droite", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0C9A6B", "radius": 8, "bord": "fil", "logo": "", "v": 6}', true),
('Page blanche', 'Minimaliste', 'Une seule chose \xE0 retenir', '\xC9crivez ici votre message essentiel, sans rien autour.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0E1526", "radius": 2, "align": "center", "police": "titre", "titre": "grand", "logo": "", "v": 6}', true),
('Invitation', '\xC9l\xE9gant', 'Vous \xEAtes invit\xE9', 'Cher client, nous serions heureux de vous compter parmi nous.', '{"format": "grand", "position": "centre", "bg": "#FBF7EF", "fg": "#2B2418", "accent": "#A9822F", "radius": 6, "align": "center", "police": "classique", "bord": "double", "titre": "grand", "logo": "", "v": 6}', true),
('Nuit et or', '\xC9l\xE9gant', 'Avec nos remerciements', 'Bonjour {{boutique}}, merci pour votre confiance tout au long de l\u2019ann\xE9e.', '{"format": "grand", "position": "centre", "bg": "#14110B", "bg2": "#2A2213", "fg": "#F6EBD2", "accent": "#D4AF61", "radius": 10, "align": "center", "police": "classique", "bord": "cadre", "logo": "", "v": 6}', true),
('Rappel d\u2019\xE9ch\xE9ance', 'Tarifs', 'Votre abonnement arrive \xE0 \xE9ch\xE9ance', 'Bonjour {{boutique}}, votre abonnement de {{montant}} arrive \xE0 \xE9ch\xE9ance le {{echeance}}. Merci de pr\xE9voir son renouvellement.', '{"format": "standard", "position": "droite", "bg": "#FFF8EC", "fg": "#3D2A08", "accent": "#D9731A", "art": "calendrier", "place": "icone", "logo": "", "v": 6}', true),
('\xC9ch\xE9ance avec compteur', 'Compte \xE0 rebours', 'Il reste peu de temps', 'Bonjour {{boutique}}, votre abonnement se termine le {{echeance}}.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#D9731A", "art": "sablier", "place": "haut", "logo": "", "align": "center", "compte": 1, "cd": "pleins", "cdsrc": "echeance", "v": 6}', true),
('Paiement en retard', 'Tarifs', 'Votre r\xE8glement est attendu', 'Votre \xE9ch\xE9ance du {{echeance}} n\u2019est pas encore r\xE9gl\xE9e. Merci de proc\xE9der au renouvellement de votre abonnement.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#C22745", "art": "carte", "place": "cote-droit", "logo": "221", "v": 6}', true),
('Nouveaux tarifs', 'Tarifs', 'Nos tarifs \xE9voluent', 'Bonjour {{boutique}}, voici les nouveaux tarifs et leur date d\u2019application.', '{"format": "standard", "position": "centre", "bg": "#EEF1FF", "fg": "#1B2050", "accent": "#4B5BE6", "art": "graphique", "place": "haut", "logo": "", "v": 6}', true),
('Maintenance pr\xE9vue', 'Maintenance', 'Maintenance programm\xE9e', 'Une intervention est pr\xE9vue. Votre site reste en ligne.', '{"format": "bandeau", "position": "haut", "bg": "#FFE9C7", "fg": "#4F3003", "accent": "#B85C00", "art": "outils", "logo": "", "v": 6}', true),
('Maintenance avec compteur', 'Maintenance', 'Nous revenons tr\xE8s vite', 'Votre gestionnaire est en cours d\u2019am\xE9lioration. Merci d\u2019attendre la fin du compteur avant de modifier vos produits.', '{"format": "grand", "position": "plein", "bg": "#0B1122", "bg2": "#12305A", "fg": "#FFFFFF", "accent": "#F2A33A", "art": "outils", "place": "icone", "align": "center", "police": "titre", "titre": "grand", "logo": "", "compte": 1, "cd": "cercles", "cdfin": "masquer", "v": 6}', true),
('Interruption programm\xE9e', 'Compte \xE0 rebours', 'Interruption dans', 'Enregistrez votre travail avant la fin du compteur.', '{"format": "bandeau", "position": "haut", "bg": "#7A1330", "bg2": "#B52147", "fg": "#FFFFFF", "accent": "#FFD2DC", "logo": "", "compte": 1, "cdfin": "masquer", "v": 6}', true),
('Nouvelle fonction', 'Nouveaut\xE9s', 'Du nouveau dans votre gestionnaire', 'D\xE9couvrez la nouvelle fonction disponible d\xE8s maintenant.', '{"format": "standard", "position": "droite", "bg": "#E6FAF4", "fg": "#0B3B32", "accent": "#0C9A6B", "art": "fusee", "place": "haut", "logo": "", "ruban": "Nouveau", "v": 6}', true),
('Lancement', 'Nouveaut\xE9s', 'C\u2019est en ligne', 'Bonjour {{boutique}}, votre nouvelle page est publi\xE9e. Prenez un instant pour la d\xE9couvrir.', '{"format": "grand", "position": "centre", "bg": "#2B1766", "bg2": "#6D3BE0", "fg": "#FFFFFF", "accent": "#FFC94D", "art": "fusee", "place": "cote", "police": "titre", "titre": "grand", "logo": "", "v": 6}', true),
('Le conseil', 'Nouveaut\xE9s', 'Le conseil de la semaine', 'Des photos claires sur fond uni aident vos clients \xE0 choisir plus vite.', '{"format": "compact", "position": "gauche", "bg": "#FFFBE6", "fg": "#3A3000", "accent": "#C99A00", "art": "idee", "place": "icone", "logo": "", "v": 6}', true),
('Alerte importante', 'Alertes', 'Action n\xE9cessaire', 'Bonjour {{boutique}}, un point demande votre attention rapidement.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#4A0D1B", "accent": "#D32F4C", "art": "alerte", "place": "icone", "bord": "fil", "logo": "", "v": 6}', true),
('Bandeau rouge', 'Alertes', 'Attention', 'Un incident est en cours. Nous vous tenons inform\xE9 ici.', '{"format": "bandeau", "position": "haut", "bg": "#C22745", "fg": "#FFFFFF", "accent": "#FFFFFF", "art": "alerte", "logo": "", "v": 6}', true),
('S\xE9curit\xE9 du compte', 'Alertes', 'Prot\xE9gez votre acc\xE8s', 'Ne partagez jamais votre code. 221 Digital ne vous le demandera pas par message.', '{"format": "standard", "position": "centre", "bg": "#0C2A3A", "bg2": "#0E4A5C", "fg": "#FFFFFF", "accent": "#38C6DE", "art": "bouclier", "place": "cote", "logo": "", "v": 6}', true),
('F\xE9licitations', 'F\xE9licitations', 'Bravo {{boutique}} !', 'Votre boutique franchit une belle \xE9tape. Merci de votre confiance.', '{"format": "grand", "position": "centre", "bg": "#073B2F", "bg2": "#0F7A5C", "fg": "#FFFFFF", "accent": "#FFD05C", "art": "coupe", "place": "haut", "align": "center", "police": "titre", "logo": "", "v": 6}', true),
('Bienvenue', 'F\xE9licitations', 'Bienvenue chez 221 Digital', 'Bonjour {{boutique}}, votre espace est pr\xEAt. \xC9crivez-nous depuis ce menu d\xE8s que vous avez une question.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#2F6BFF", "art": "boutique", "place": "cote-droit", "logo": "221", "v": 6}', true),
('Merci', 'F\xE9licitations', 'Merci', 'Un an ensemble : merci {{proprietaire}} pour votre fid\xE9lit\xE9.', '{"format": "compact", "position": "droite", "bg": "#FFF0F5", "fg": "#4B1029", "accent": "#E0457B", "art": "coeur", "place": "icone", "logo": "", "v": 6}', true),
('Promotion avec compteur', 'Commercial', 'L\u2019offre se termine bient\xF4t', 'Bonjour {{boutique}}, profitez de cette proposition r\xE9serv\xE9e \xE0 nos clients.', '{"format": "grand", "position": "centre", "bg": "#FFE14D", "fg": "#1C1600", "accent": "#1C1600", "art": "cadeau", "place": "cote", "police": "titre", "titre": "grand", "logo": "", "ruban": "Offre", "compte": 1, "cd": "pleins", "cdfin": "masquer", "v": 6}', true),
('Offre signature', 'Commercial', 'Une offre pour votre boutique', 'Bonjour {{boutique}}, d\xE9couvrez un service choisi pour faire grandir vos ventes.', '{"format": "grand", "position": "droite", "bg": "#121A3A", "bg2": "#3A2380", "fg": "#FFFFFF", "accent": "#A98BFF", "art": "graphique", "place": "fond", "voile": 35, "logo": "221", "v": 6}', true),
('Id\xE9e discr\xE8te', 'Commercial', 'Une id\xE9e pour vous', 'Un service compl\xE9mentaire peut vous faire gagner du temps.', '{"format": "compact", "position": "gauche", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#8B5CF6", "art": "livraison", "place": "haut", "logo": "", "v": 6}', true);

do $$ declare t text; f record; begin
  foreach t in array array['cc_actions','cc_usage','cc_images'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_project_purge','cc_beat','cc_activity','cc_stats','cc_campaigns') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
grant usage on all sequences in schema public to service_role;
`;
  }
});

// supabase/centre/007_quotas_rappels.sql
var require_quotas_rappels = __commonJS({
  "supabase/centre/007_quotas_rappels.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 7e \xE9tape : tokens et quotas, rappels programm\xE9s, date de fin et rappels des projets, code consultable chiffr\xE9, logos. Additif : aucune donn\xE9e supprim\xE9e.

-- ---------- comptes des services externes : la cl\xE9 est dans le coffre chiffr\xE9, seule sa fin est visible ----------
create table public.cc_accounts (
  id uuid primary key default gen_random_uuid(), provider text not null check (provider in ('supabase','neon','vercel','github','resend','blob','autre')),
  label text not null check (length(label) between 1 and 80), vault_id uuid, hint text not null default '', builtin text unique check (builtin in ('base','blob','resend')),
  plan text not null default '', plan_auto boolean not null default true, limits jsonb not null default '{}', active boolean not null default true,
  renew_on date, amount numeric(12,2), currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'), note text not null default '' check (length(note) <= 500),
  status text not null default 'attente' check (status in ('attente','actif','indisponible')), error text not null default '', info jsonb not null default '{}',
  synced_at timestamptz, tried_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_resources (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.cc_accounts(id) on delete cascade, ext_id text not null, name text not null default '', kind text not null default 'projet' check (kind in ('compte','projet')),
  status text not null default 'actif' check (status in ('actif','inactif','indisponible')), detail text not null default '', url text not null default '', metrics jsonb not null default '[]', levels jsonb not null default '{}',
  project_id uuid references public.cc_projects(id) on delete set null, link_manual boolean not null default false, seen_at timestamptz not null default now(), created_at timestamptz not null default now(), unique (account_id, ext_id));
create index on public.cc_resources (project_id);
create table public.cc_quota_points (resource_id uuid not null references public.cc_resources(id) on delete cascade, k text not null, jour date not null default current_date, used double precision not null, lim double precision, primary key (resource_id, k, jour));
create function public.cc_account_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.vault_id is not null then delete from vault.secrets where id = old.vault_id; end if; return old; end $$;
create trigger cc_account_gone after delete on public.cc_accounts for each row execute function public.cc_account_gone();
-- la base de 221 Digital se mesure elle-m\xEAme : taille r\xE9elle et fichiers r\xE9els
create function public.cc_own_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f bigint; n bigint; begin
  begin execute 'select coalesce(sum((metadata->>''size'')::bigint), 0), count(*) from storage.objects' into f, n; exception when undefined_table or invalid_schema_name or undefined_column then f := null; n := null; end;
  return jsonb_build_object('base', pg_database_size(current_database()), 'fichiers', f, 'nombre', n, 'connexions', (select count(*) from pg_stat_activity where datname = current_database())); end $$;
insert into public.cc_accounts (provider, label, builtin, plan, plan_auto) values ('supabase', 'Base de 221 Digital', 'base', 'free', false), ('blob', 'Fichiers du site 221 Digital', 'blob', 'hobby', false);

-- ---------- rappels personnalis\xE9s ----------
create table public.cc_reminders (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 1 and 160), body text not null default '' check (length(body) <= 4000),
  kind text not null default 'libre' check (kind in ('libre','renouvellement','depense')), project_id uuid references public.cc_projects(id) on delete cascade, account_id uuid references public.cc_accounts(id) on delete cascade, amount text not null default '' check (length(amount) <= 60),
  start_at timestamptz not null, rule jsonb not null default '{}', end_at timestamptz, next_at timestamptz, last_at timestamptz, sent int not null default 0,
  active boolean not null default true, by_mail boolean not null default true, emails text[] not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_reminders (next_at) where active and next_at is not null;
create index on public.cc_reminders (project_id); create index on public.cc_reminders (account_id);

-- ---------- projets ----------
alter table public.cc_projects add column end_date date, add column reminders jsonb not null default '{}', add column access_vault uuid;
create function public.cc_project_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.access_vault is not null then delete from vault.secrets where id = old.access_vault; end if; return old; end $$;
create trigger cc_project_gone after delete on public.cc_projects for each row execute function public.cc_project_gone();
-- le code n'est jamais renvoy\xE9 avec la fiche : seule cette fonction, r\xE9serv\xE9e au serveur, le lit
create function public.cc_code_set(p_project uuid, p_value text) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid; begin select access_vault into o from public.cc_projects where id = p_project for update; if not found then return; end if;
  update public.cc_projects set access_vault = public.cc_vault_put(o, 'cc:code:' || p_project, p_value) where id = p_project; end $$;
create function public.cc_code_get(p_project uuid) returns text language sql stable security definer set search_path = '' as $$ select public.cc_vault_get(access_vault) from public.cc_projects where id = p_project and access_vault is not null $$;

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(onl.n, 0)::int online, lg.created_at last_login, ls.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from unnest(array['github','database','vercel','domain','server']) t(k) cross join lateral (select * from public.cc_checks where project_id = p.id and target = t.k order by created_at desc limit 1) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents,
  coalesce(onl.a, 0)::int active_now, ls.left_at, p.end_date, p.reminders, (p.access_vault is not null) code_visible
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

do $$ declare t text; f record; begin
  foreach t in array array['cc_accounts','cc_resources','cc_quota_points','cc_reminders'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_own_usage','cc_code_set','cc_code_get','cc_account_gone','cc_project_gone') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
`;
  }
});

// supabase/centre/008_domaines_projets.sql
var require_domaines_projets = __commonJS({
  "supabase/centre/008_domaines_projets.sql"(exports, module) {
    module.exports = `-- 221 DIGITAL \u2014 8e \xE9tape : domaines et fournisseurs, activit\xE9 du jour, identifiants des clients, constats v\xE9rifi\xE9s sur les projets. Additif : aucune donn\xE9e supprim\xE9e.

-- ---------- fournisseurs de noms de domaine ----------
create table public.cc_registrars (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 60), logo text not null default '' check (length(logo) <= 90000), site text not null default '', panel text not null default '',
  note text not null default '' check (length(note) <= 400), builtin text unique check (builtin in ('hostinger','vercel')), created_at timestamptz not null default now());
create unique index on public.cc_registrars (lower(name));
insert into public.cc_registrars (name, builtin, site, panel, note) values
 ('Hostinger', 'hostinger', 'https://www.hostinger.com', 'https://hpanel.hostinger.com/domains', 'Renouvellement et prix visibles dans hPanel, rubrique Domaines.'),
 ('Vercel', 'vercel', 'https://vercel.com/domains', 'https://vercel.com/dashboard/domains', 'Domaines achet\xE9s chez Vercel. Leur bureau d\u2019enregistrement technique appara\xEEt souvent sous le nom Name.com.');

-- ---------- domaines : une fiche de suivi, jamais reli\xE9e \xE0 une suppression chez le fournisseur ----------
create table public.cc_domains (
  id uuid primary key default gen_random_uuid(), name text not null unique check (name = lower(name) and name ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z0-9-]{2,63}$'),
  project_id uuid references public.cc_projects(id) on delete set null, registrar_id uuid references public.cc_registrars(id) on delete restrict,
  status text not null default 'actif' check (status in ('actif','attente','suspendu','transfert','expire','a_verifier')), expires_on date,
  price numeric(12,2) check (price >= 0), currency text not null default 'XOF' check (currency ~ '^[A-Z]{3}$'), auto_renew boolean, note text not null default '' check (length(note) <= 4000),
  alerts jsonb not null default '{}', registry jsonb not null default '{}', checked_at timestamptz, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_domains (project_id); create index on public.cc_domains (registrar_id); create index on public.cc_domains (expires_on) where archived_at is null;

-- ---------- projets : h\xE9bergement, identifiant affich\xE9, mode d'acc\xE8s, constats dat\xE9s ----------
alter table public.cc_projects drop constraint if exists cc_projects_db_kind_check;
alter table public.cc_projects add constraint cc_projects_db_kind_check check (db_kind in ('none','supabase','neon','blob','shopify','autre','inconnu'));
alter table public.cc_projects
  add column hosting text not null default '' check (hosting in ('','vercel','hostinger','shopify','netlify','autre')),
  add column login_name text not null default '' check (length(login_name) <= 80), add column login_key text unique check (login_key ~ '^[a-z0-9-]{2,60}$'),
  add column access_mode text not null default 'centre' check (access_mode in ('centre','existant','interne')),
  add column access_locked boolean not null default false, add column access_temp boolean not null default false,
  add column facts jsonb not null default '[]';

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' then 'gratuit' when p.price_xof = 0 then 'a_definir'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(onl.n, 0)::int online, lg.created_at last_login, ls.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from unnest(array['github','database','vercel','domain','server']) t(k) cross join lateral (select * from public.cc_checks where project_id = p.id and target = t.k order by created_at desc limit 1) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents,
  coalesce(onl.a, 0)::int active_now, ls.left_at, p.end_date, p.reminders, (p.access_vault is not null) code_visible, p.hosting, p.access_mode, p.login_name, p.access_locked, p.facts, p.access_temp,
  (select count(*)::int from public.cc_domains d where d.project_id = p.id and d.archived_at is null) domains
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

-- ---------- une journ\xE9e, heure par heure (heure de Dakar) : seulement ce qui est r\xE9ellement enregistr\xE9 ----------
create function public.cc_jour(p_jour date, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select p_jour::timestamp at time zone 'Africa/Dakar' a), t as (
  select 'visites' k, v.created_at at from public.cc_visits v, b where v.created_at >= b.a - interval '7 days' and v.created_at < b.a + interval '1 day' and (p_project is null or v.project_id = p_project)
  union all select 'connexions', s.created_at from public.cc_client_sessions s, b where s.parent is null and s.created_at >= b.a - interval '7 days' and s.created_at < b.a + interval '1 day' and (p_project is null or s.project_id = p_project)
  union all select 'actions', x.created_at from public.cc_actions x, b where x.created_at >= b.a - interval '7 days' and x.created_at < b.a + interval '1 day' and (p_project is null or x.project_id = p_project)
  union all select 'admin', x.created_at from public.cc_audit x, b where x.created_at >= b.a - interval '7 days' and x.created_at < b.a + interval '1 day' and (p_project is null or x.project_id = p_project)
  union all select 'incidents', i.opened_at from public.cc_incidents i, b where i.opened_at >= b.a - interval '7 days' and i.opened_at < b.a + interval '1 day' and (p_project is null or i.project_id = p_project)
  union all select 'projets', p.created_at from public.cc_projects p, b where p.deleted_at is null and p.created_at >= b.a - interval '7 days' and p.created_at < b.a + interval '1 day' and (p_project is null or p.id = p_project)),
 u as (select t.k, t.at, (t.at at time zone 'Africa/Dakar')::date j, extract(hour from t.at at time zone 'Africa/Dakar')::int h, (t.at at time zone 'Africa/Dakar')::time <= (now() at time zone 'Africa/Dakar')::time avant from t)
select jsonb_build_object(
 'jour', p_jour, 'en_cours', p_jour = (now() at time zone 'Africa/Dakar')::date, 'heure', to_char(now() at time zone 'Africa/Dakar', 'HH24:MI'),
 'mesures', (select jsonb_object_agg(k.k, jsonb_build_object(
    'n', (select count(*) from u where u.k = k.k and u.j = p_jour), 'hier', (select count(*) from u where u.k = k.k and u.j = p_jour - 1), 'hier_meme_heure', (select count(*) from u where u.k = k.k and u.j = p_jour - 1 and u.avant),
    'semaine', (select count(*) from u where u.k = k.k and u.j = p_jour - 7), 'moyenne', (select round(count(*) / 7.0, 1) from u where u.k = k.k and u.j < p_jour))) from unnest(array['visites','connexions','actions','admin','incidents','projets']) k(k)),
 'visiteurs', (select count(distinct (v.project_id, v.visitor)) from public.cc_visits v, b where v.created_at >= b.a and v.created_at < b.a + interval '1 day' and (p_project is null or v.project_id = p_project)),
 'paiements', (select jsonb_build_object('n', count(*) filter (where y.paid_on = p_jour), 'total', coalesce(sum(y.amount_xof) filter (where y.paid_on = p_jour), 0), 'hier', count(*) filter (where y.paid_on = p_jour - 1), 'hier_total', coalesce(sum(y.amount_xof) filter (where y.paid_on = p_jour - 1), 0)) from public.cc_payments y where y.status = 'paid' and y.paid_on >= p_jour - 1 and y.paid_on <= p_jour and (p_project is null or y.project_id = p_project)),
 'heures', (select jsonb_agg(jsonb_build_object('h', g.h, 'visites', coalesce(x.v, 0), 'visites_hier', coalesce(x.vh, 0), 'connexions', coalesce(x.c, 0), 'connexions_hier', coalesce(x.ch, 0), 'evenements', coalesce(x.e, 0), 'evenements_hier', coalesce(x.eh, 0)) order by g.h) from generate_series(0, 23) g(h) left join (
    select u.h, count(*) filter (where u.k = 'visites' and u.j = p_jour) v, count(*) filter (where u.k = 'visites' and u.j = p_jour - 1) vh, count(*) filter (where u.k = 'connexions' and u.j = p_jour) c, count(*) filter (where u.k = 'connexions' and u.j = p_jour - 1) ch,
      count(*) filter (where u.k in ('actions','admin','incidents') and u.j = p_jour) e, count(*) filter (where u.k in ('actions','admin','incidents') and u.j = p_jour - 1) eh from u group by 1) x on x.h = g.h)) $$;

do $$ declare t text; begin
  foreach t in array array['cc_registrars','cc_domains'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  revoke all on function public.cc_jour(date, uuid) from public, anon, authenticated; grant execute on function public.cc_jour(date, uuid) to service_role; end $$;
`;
  }
});

// tests/preproduction/entree.js
var require_entree = __commonJS({
  "tests/preproduction/entree.js"(exports, module) {
    var { essais } = require_essais();
    module.exports.lancer = (sql, ref) => essais(sql, [["001_centre.sql", require_centre2()], ["002_alertes_communication.sql", require_alertes_communication()], ["004_connexion_un_code.sql", require_connexion_un_code()], ["005_espace_travail.sql", require_espace_travail()], ["006_perfectionnement.sql", require_perfectionnement()], ["007_quotas_rappels.sql", require_quotas_rappels()], ["008_domaines_projets.sql", require_domaines_projets()]], ref);
  }
});
export default require_entree();
