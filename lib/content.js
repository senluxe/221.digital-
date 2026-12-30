'use strict';
const crypto = require('crypto');
const { getJSON, putJSON, store, updateJSON, apres } = require('./store');

const P_CONTENT = 'content/site.json';
const MAX_VERSIONS = 60;
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');

/* ---------- validation côté serveur (schéma partagé avec le site et le gestionnaire) ---------- */
const S = require('../schema.js');
const { cleanHtml, cleanCss, normalizeSettings } = S;
const bad = S.bad;
function validateImageRef(v, where) {
  v = String(v == null ? '' : v);
  if (!v) return '';
  if (v.startsWith('data:image/')) { if (v.length > 300000) throw bad("Image non externalisée (" + where + ") : envoyez-la d'abord via le service de médias."); return v; }
  if (v.startsWith('@') || v.startsWith('/api/media/') || /^https:\/\//i.test(v)) return v;
  throw bad("Référence d'image invalide (" + where + ').');
}
function validateContent(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw bad('Les données doivent être un objet.');
  for (const k of ['logos', 'projects', 'clients', 'reviews']) if (d[k] !== undefined && !Array.isArray(d[k])) throw bad('Le champ « ' + k + ' » doit être une liste.');
  for (const p of d.projects || []) {
    if (!p || typeof p.url !== 'string' || !/^https?:\/\//i.test(p.url)) throw bad('Un projet a une adresse invalide (http/https obligatoire).');
    validateImageRef(p.img, 'projet');
  }
  for (const l of d.logos || []) for (const k of ['src', 'orig', 'clair', 'sombre']) validateImageRef(l[k], 'logo');
  for (const c of d.clients || []) for (const k of ['logo', 'orig', 'clair', 'sombre']) validateImageRef(c[k], 'client');
  validateImageRef(d.hero, 'hero');
  if (d.sections !== undefined) {
    if (!Array.isArray(d.sections)) throw bad('Le champ « sections » doit être une liste.');
    d.sections = d.sections.slice(0, 200).map((s) => S.normalizeSection(s, { strict: true }));
  }
  if (d.sections !== undefined || d.sectionLayout !== undefined) d.sectionLayout = S.normalizeLayout(d.sectionLayout, d.sections || []);
  if (d.settings !== undefined) { if (typeof d.settings !== 'object' || Array.isArray(d.settings)) throw bad('Paramètres invalides.'); d.settings = normalizeSettings(d.settings); }
  return d;
}

/* ---------- vue publique : uniquement ce qui est publié ---------- */
function publicView(d) {
  if (!d) return null;
  const out = { ...d };
  out.sections = (d.sections || []).filter((s) => s.status === 'published').map((s) => { const { history, ...rest } = s; return rest; });
  const ids = new Set(out.sections.map((s) => s.id));
  out.sectionLayout = (d.sectionLayout || []).filter((x) => S.FIXED_ANCHORS.includes(x) || ids.has(x));
  out.settings = d.settings ? { public: d.settings.public || {} } : undefined;
  if (out.settings === undefined) delete out.settings;
  return out;
}

/* ---------- lecture / écriture avec versions ---------- */
async function readContent() { const r = await getJSON(P_CONTENT); return r ? { data: r.data, rev: r.etag, lu: r } : { data: null, rev: 'none' }; }

function summarize(prev, next) {
  const cnt = (k) => (Array.isArray(next[k]) ? next[k].length : 0) - (prev && Array.isArray(prev[k]) ? prev[k].length : 0);
  const parts = [];
  const changed = (k) => JSON.stringify((prev || {})[k] || (Array.isArray(next[k]) ? [] : undefined)) !== JSON.stringify(next[k] || (Array.isArray(next[k]) ? [] : undefined));
  const label = { projects: 'projets', logos: 'logos', clients: 'clients', reviews: 'avis', sections: 'sections' };
  for (const k of Object.keys(label)) if (changed(k)) { const d = cnt(k); parts.push(label[k] + (d ? ' (' + (d > 0 ? '+' : '') + d + ')' : ' modifiés')); }
  for (const k of ['hero', 'speed', 'sectionLayout', 'settings']) if (changed(k)) parts.push({ hero: 'photo Projets', speed: 'vitesse logos', sectionLayout: 'positions', settings: 'paramètres' }[k]);
  return parts.length ? parts.join(', ') : 'aucun changement de contenu';
}

/* Ce qui a réellement changé, élément par élément : sert au journal de l'administration centrale */
const court = (v) => (typeof v === 'string' ? v.slice(0, 160) : v);
const LISTES = { projects: ['projets', (x) => x.title || String(x.url || '').replace(/^https?:\/\/(www\.)?|\/$/g, ''), ['title', 'url', 'desc', 'pos', 'img']], logos: ['logos', (x) => x.name, ['name', 'src', 'wide']], clients: ['clients', (x) => x.name, ['name', 'sub', 'logo', 'black']], reviews: ['avis', (x) => String(x.text || '').slice(0, 60), ['text', 'rating', 'clientId']], sections: ['sections', (x) => x.name, ['name', 'status', 'variant', 'content', 'style', 'visibility', 'code']] };
function changements(prev, next) {
  prev = prev || {}; const out = [];
  for (const [k, [objet, nom, champs]] of Object.entries(LISTES)) {
    const a = new Map((prev[k] || []).map((x) => [x.id, x])), b = new Map((next[k] || []).map((x) => [x.id, x]));
    for (const [i, x] of b) { const o = a.get(i); if (!o) { out.push({ kind: 'ajout', object: objet, item: nom(x) }); continue; } const c = champs.filter((f) => JSON.stringify(o[f]) !== JSON.stringify(x[f])); if (c.length) { const v = (y) => Object.fromEntries(c.map((f) => [f, y[f] !== null && typeof y[f] === 'object' ? 'modifié' : court(y[f])])); out.push({ kind: 'modification', object: objet, item: nom(x), before: v(o), after: v(x) }); } }
    for (const [i, x] of a) if (!b.has(i)) out.push({ kind: 'suppression', object: objet, item: nom(x) });
    const ordre = (l) => (l || []).map((x) => x.id).filter((i) => a.has(i) && b.has(i)).join(); if (k !== 'projects' && ordre(prev[k]) !== ordre(next[k])) out.push({ kind: 'modification', object: objet, item: 'Ordre d’affichage' });
  }
  if ((prev.hero || '') !== (next.hero || '')) out.push({ kind: 'modification', object: 'images', item: 'Photo de la page Projets' });
  if (prev.speed !== undefined && prev.speed !== next.speed) out.push({ kind: 'modification', object: 'paramètres', item: 'Vitesse des logos', before: { valeur: prev.speed }, after: { valeur: next.speed } });
  if (JSON.stringify(prev.sectionLayout) !== JSON.stringify(next.sectionLayout) && !out.some((x) => x.object === 'sections')) out.push({ kind: 'modification', object: 'sections', item: 'Positions sur la page' });
  const N = { identity: 'Identité du site', seo: 'Référencement', publication: 'Publication', forms: 'Formulaires', sectionDefaults: 'Réglages des sections', notes: 'Notes internes' }, p = normalizeSettings(prev.settings || {}), n = normalizeSettings(next.settings || {});
  for (const g of ['public', 'private']) for (const k of Object.keys(n[g])) { const o = p[g][k], v = n[g][k]; if (JSON.stringify(o) === JSON.stringify(v)) continue; const c = v && typeof v === 'object' ? Object.keys(v).filter((f) => JSON.stringify(o[f]) !== JSON.stringify(v[f])) : []; out.push({ kind: 'modification', object: 'paramètres', item: N[k] || k, ...(c.length ? { before: Object.fromEntries(c.map((f) => [f, court(o[f])])), after: Object.fromEntries(c.map((f) => [f, court(v[f])])) } : {}) }); }
  return out.slice(0, 60);
}

async function writeContent(data, baseRev, who, label, lu) {
  validateContent(data);
  const cur = lu || await getJSON(P_CONTENT);   // « lu » : version que l'appelant vient de lire
  const curRev = cur ? cur.etag : 'none';
  if (baseRev !== undefined && baseRev !== null && baseRev !== curRev) { const e = new Error("Le site a été modifié depuis votre dernière lecture (autre onglet ou appareil). Rien n'a été écrasé : rechargez le gestionnaire puis refaites la modification."); e.status = 409; e.code = 'conflict'; throw e; }
  const t = Date.now();
  /* la version précédente et la nouvelle partent ensemble ; une version en trop après un conflit est sans effet */
  const copie = cur ? putJSON('history/v-' + String(t).padStart(14, '0') + '-' + sha1(curRev).slice(0, 6) + '.json', { t, label: 'Avant ' + (label || 'modification'), by: who, data: cur.data }).catch(() => {}) : null;
  let put;
  try { put = await putJSON(P_CONTENT, data, cur ? cur.etag : null); await copie; }
  catch (e) { if (e.code === 'conflict') { const err = new Error('Conflit d\'écriture : une autre modification vient d\'être enregistrée. Rien n\'a été écrasé, rechargez.'); err.status = 409; err.code = 'conflict'; throw err; } throw e; }
  const back = await getJSON(P_CONTENT);               // relecture de contrôle
  if (!back || JSON.stringify(back.data) !== JSON.stringify(data)) { const e = new Error('Relecture après écriture non conforme.'); e.status = 500; e.code = 'verify'; throw e; }
  const summary = summarize(cur && cur.data, data);
  const journal = updateJSON('history/log.json', (d) => { d.entries = [{ t, by: who, label: label || '', summary, rev: back.etag }, ...(d.entries || [])].slice(0, 300); return d; }, { entries: [] }).catch(() => {});
  /* limite de versions conservées */
  const menage = store().list('history/').then((l) => { const list = l.filter((b) => /history\/v-/.test(b.pathname)).sort((x, y) => x.pathname.localeCompare(y.pathname)); return Promise.all(list.slice(0, Math.max(0, list.length - MAX_VERSIONS)).map((x) => store().del(x.pathname))); }).catch(() => {});
  await apres(Promise.all([journal, menage]));
  return { rev: back.etag, savedAt: t, summary, changes: changements(cur && cur.data, data) };
}

/* Une version ne change jamais : son résumé est gardé en mémoire tant que le serveur reste actif */
const vues = new Map(), lireVersion = async (p) => { if (!vues.has(p)) { const j = await getJSON(p).catch(() => null); if (!j) return null; vues.set(p, { t: j.data.t, label: j.data.label, by: j.data.by, counts: counts(j.data.data) }); if (vues.size > 200) vues.delete(vues.keys().next().value); } return vues.get(p); };
async function listVersions(n = 30) {
  const list = (await store().list('history/')).filter((b) => /history\/v-/.test(b.pathname)).sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(0, MAX_VERSIONS);
  const lus = await Promise.all(list.slice(0, n).map((b) => lireVersion(b.pathname))), out = [];
  for (const [i, b] of list.slice(0, n).entries()) if (lus[i]) out.push({ id: b.pathname.replace('history/', '').replace('.json', ''), size: b.size, ...lus[i] }); out.total = list.length;
  return out;
}
function counts(d) { d = d || {}; return { projects: (d.projects || []).length, logos: (d.logos || []).length, clients: (d.clients || []).length, reviews: (d.reviews || []).length, sections: (d.sections || []).length }; }
async function restoreVersion(id, who) {
  if (!/^v-\d+-[a-f0-9]{6}$/.test(id)) throw bad('Version inconnue.');
  const v = await getJSON('history/' + id + '.json'); if (!v) throw bad('Version introuvable.');
  const r = await writeContent(v.data.data, undefined, who, 'restauration ' + id);
  return r;
}
async function createBackup(label, who) {
  const cur = await getJSON(P_CONTENT); if (!cur) throw bad('Rien à sauvegarder : aucune donnée enregistrée.');
  const t = Date.now(); await putJSON('history/v-' + String(t).padStart(14, '0') + '-' + sha1(cur.etag).slice(0, 6) + '.json', { t, label: label || 'Sauvegarde manuelle', by: who, data: cur.data });
  return { t };
}

/* Test réel de la chaîne d'enregistrement, avec un fichier temporaire */
async function autotest() {
  const id = 'selftest/' + crypto.randomBytes(6).toString('hex'), payload = Buffer.from('221-' + Date.now()), t0 = Date.now(), w1 = await store().put(id, payload, { contentType: 'text/plain' }), back = await store().get(id);
  let seq = !!back && back.etag === w1.etag, stale = false, tag = back && back.etag;
  for (let i = 0; i < 3 && seq; i++) { const w = await store().put(id, Buffer.from('221-v' + i + Date.now()), { ifMatch: tag, contentType: 'text/plain' }), g = await store().get(id); seq = !!g && g.etag === w.etag; tag = g && g.etag; }
  try { await store().put(id, Buffer.from('x'), { ifMatch: '"vieux"', contentType: 'text/plain' }); } catch (e) { stale = e.code === 'conflict'; }
  await store().del(id); return { written: true, readBack: !!back && back.buf.equals(payload), sequentialWrites: seq, staleRefused: stale, ms: Date.now() - t0 };
}

/* ---------- médias ---------- */
const MEDIA_TYPES = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' };
function sniff(buf) {
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.length > 8 && buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length > 6 && /^GIF8[79]a/.test(buf.slice(0, 6).toString())) return 'image/gif';
  return null;
}
async function saveMedia(buf) {
  const type = sniff(buf); if (!type) throw bad('Format d\'image non accepté (WebP, PNG, JPEG ou GIF).');
  const id = sha1(buf).slice(0, 20) + '.' + MEDIA_TYPES[type];
  const ex = await store().get('media/' + id);
  if (!ex) await store().put('media/' + id, buf, { contentType: type });
  return { id, url: '/api/media/' + id, type, size: buf.length };
}
async function getMedia(id) {
  if (!/^[a-f0-9]{20}\.(webp|png|jpg|gif)$/.test(id)) return null;
  return store().get('media/' + id);
}
function mediaRefs(d) {
  const refs = new Set(); const add = (v) => { const m = /\/api\/media\/([a-f0-9]{20}\.\w+)/.exec(v || ''); if (m) refs.add(m[1]); };
  const walk = (o) => { if (!o) return; if (typeof o === 'string') return add(o); if (Array.isArray(o)) return o.forEach(walk); if (typeof o === 'object') Object.values(o).forEach(walk); };
  walk(d); return refs;
}

module.exports = { P_CONTENT, FIXED_ANCHORS: S.FIXED_ANCHORS, STATUSES: S.STATUSES, cleanHtml, cleanCss, validateContent, normalizeSettings, publicView, readContent, writeContent, listVersions, restoreVersion, createBackup, saveMedia, getMedia, mediaRefs, counts, summarize, sniff, changements, autotest };
