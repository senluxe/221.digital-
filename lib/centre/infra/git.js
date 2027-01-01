'use strict';
/* Copie fidèle d'un dépôt Git par le protocole officiel, sans programme installé : tous les commits, branches, étiquettes et notes. Les données passent directement de la source à la destination. */
const { err, net } = require('./appel'), D = require('../db');
const HOTE = () => D.env('CC_GIT_GITHUB') || 'https://github.com', Z = '0'.repeat(40);
const entetes = (tok) => ({ 'User-Agent': 'git/2.47 221-digital', ...(tok ? { Authorization: 'Basic ' + Buffer.from('x-access-token:' + tok).toString('base64') } : {}) });
const pkt = (s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from((b.length + 4).toString(16).padStart(4, '0')), b]); }, FIN = Buffer.from('0000');
function lignes(b) { const out = []; let i = 0; while (i + 4 <= b.length) { const n = parseInt(b.toString('latin1', i, i + 4), 16); if (!Number.isFinite(n)) break; if (n < 4) { out.push(null); i += 4; continue; } out.push(b.toString('utf8', i + 4, i + n).replace(/\n$/, '')); i += n; } return out; }
const garde = (r) => /^refs\/(heads|tags|notes)\//.test(r);
async function req(url, tok, o = {}) { let r; try { r = await fetch(url, { ...o, headers: { ...entetes(tok), ...(o.headers || {}) }, redirect: 'follow', signal: AbortSignal.timeout(o.delai || 240000) }); } catch (e) { throw err('GitHub ne répond pas pendant la copie du dépôt', { panne: true }); } if (r.status === 401 || r.status === 403) throw err('Le jeton n’a pas accès au contenu de ce dépôt', { definitif: true }); if (r.status === 404) throw err('Dépôt introuvable, ou jeton sans accès', { definitif: true }); if (!r.ok) throw err('GitHub a répondu ' + r.status + ' pendant la copie', { panne: r.status >= 500 }); return r; }
async function refs(depot, tok, service = 'git-upload-pack') {
  const r = await req(`${HOTE()}/${depot}.git/info/refs?service=${service}`, tok, { delai: 30000 }), l = lignes(Buffer.from(await r.arrayBuffer())), m = new Map(); let caps = '', tete = '';
  for (const x of l) { if (!x || x[0] === '#') continue; const [a, c] = x.split('\0'); if (c !== undefined) caps = c; const [sha, nom] = [a.slice(0, 40), a.slice(41)]; if (nom && !nom.endsWith('^{}') && nom !== 'capabilities^{}' && garde(nom)) m.set(nom, sha); }
  const s = /symref=HEAD:(\S+)/.exec(caps); if (s) tete = s[1]; return { m, caps, tete };
}
/* Le paquet complet arrive sans enveloppe : on retire la ligne d'accusé, puis le flux est transmis tel quel */
async function paquet(depot, tok, veut, a) {
  const w = [...new Set(veut)], h = [...new Set(a)].slice(0, 2000); if (!w.length) return null;
  const body = Buffer.concat([...w.map((s, i) => pkt(`want ${s}${i ? '' : ' ofs-delta agent=221-digital'}\n`)), FIN, ...h.map((s) => pkt(`have ${s}\n`)), pkt('done\n')]);
  const r = await req(`${HOTE()}/${depot}.git/git-upload-pack`, tok, { method: 'POST', body, headers: { 'Content-Type': 'application/x-git-upload-pack-request', Accept: 'application/x-git-upload-pack-result' } }), rd = r.body.getReader(); let buf = Buffer.alloc(0);
  for (;;) { const i = buf.indexOf('PACK'); if (i >= 0 && /^(?:[0-9a-f]{4}(?:NAK|ACK [0-9a-f]{40}[^\n]*)\n)*$/.test(buf.toString('latin1', 0, i))) { buf = buf.subarray(i); break; } if (buf.length > 65536) throw err('Réponse inattendue de GitHub'); const { done, value } = await rd.read(); if (done) throw err('GitHub a refusé d’envoyer le contenu : ' + net(buf.toString('utf8', 0, 200))); buf = Buffer.concat([buf, Buffer.from(value)]); }
  return { premier: buf, rd };
}
const enFlux = (tete, p) => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(Buffer.concat([tete, p.premier]))); }, async pull(c) { const { done, value } = await p.rd.read(); if (done) c.close(); else c.enqueue(value); }, cancel() { p.rd.cancel().catch(() => {}); } });
const MOTIFS = [[/workflow/i, 'le jeton doit avoir l’autorisation « workflow » pour copier les fichiers d’automatisation'], [/push protection|secret/i, 'GitHub bloque un secret présent dans l’historique de ce dépôt'], [/exceeds GitHub's file size|large file/i, 'un fichier dépasse 100 Mo'], [/protected branch/i, 'une branche est protégée dans la destination']];
/* Rend la destination identique à la source. « supprimer » n'est vrai que pour un dépôt créé par ce transfert. */
async function miroir(src, tokS, dst, tokD, { supprimer } = {}) {
  const a = await refs(src, tokS), b = await refs(dst, tokD, 'git-receive-pack'), cmd = [];
  for (const [n, s] of a.m) if (b.m.get(n) !== s) cmd.push([b.m.get(n) || Z, s, n]); if (supprimer) for (const [n, s] of b.m) if (!a.m.has(n)) cmd.push([s, Z, n]);
  if (!cmd.length) return { refs: a.m.size, envoyees: 0, tete: a.tete };
  const envoi = cmd.filter((c) => c[1] !== Z), p = envoi.length ? await paquet(src, tokS, envoi.map((c) => c[1]), [...b.m.values()].filter((s) => [...a.m.values()].includes(s))) : null;
  const tete = Buffer.concat([...cmd.map((c, i) => pkt(`${c[0]} ${c[1]} ${c[2]}${i ? '' : '\0 report-status agent=221-digital'}\n`)), FIN]);
  const r = await req(`${HOTE()}/${dst}.git/git-receive-pack`, tokD, { method: 'POST', headers: { 'Content-Type': 'application/x-git-receive-pack-request', Accept: 'application/x-git-receive-pack-result' }, body: p ? enFlux(tete, p) : tete, ...(p ? { duplex: 'half' } : {}) });
  const t = Buffer.from(await r.arrayBuffer()), l = lignes(t).filter(Boolean), ko = l.filter((x) => x.startsWith('ng ')), un = l.find((x) => x.startsWith('unpack ')); if (un !== 'unpack ok' || ko.length) { const s = [un !== 'unpack ok' ? un || t.toString('utf8', 0, 200) : '', ...ko].join(' '), m = MOTIFS.find(([x]) => x.test(s)); throw err('GitHub a refusé la copie : ' + (m ? m[1] : net(s)), { definitif: true }); }
  return { refs: a.m.size, envoyees: cmd.length, tete: a.tete };
}
async function identiques(src, tokS, dst, tokD) { const a = await refs(src, tokS), b = await refs(dst, tokD), d = [...a.m].filter(([n, s]) => b.m.get(n) !== s).map(([n]) => n.replace(/^refs\/(heads|tags)\//, '')); return { ok: !d.length, n: a.m.size, ecarts: d.slice(0, 20) }; }
/* Copie de sécurité au format « git bundle » : se rouvre avec « git clone fichier.bundle » */
async function bundle(depot, tok, max) {
  const a = await refs(depot, tok); if (!a.m.size) return { vide: true, refs: 0 }; const p = await paquet(depot, tok, [...a.m.values()], []), tete = Buffer.from('# v2 git bundle\n' + [...a.m].map(([n, s]) => `${s} ${n}\n`).join('') + (a.m.has(a.tete) ? `${a.m.get(a.tete)} HEAD\n` : '') + '\n'), l = [tete, p.premier]; let n = tete.length + p.premier.length;
  for (;;) { const { done, value } = await p.rd.read(); if (done) break; n += value.length; if (n > max) { p.rd.cancel().catch(() => {}); throw err(`Dépôt trop volumineux pour une copie ici (plus de ${Math.round(max / 1e6)} Mo). Gardez un miroir dans votre compte de secours.`, { definitif: true, gros: true }); } l.push(Buffer.from(value)); }
  return { buf: Buffer.concat(l), refs: a.m.size };
}
/* Remet une copie « bundle » dans un dépôt vide */
async function depuisBundle(buf, dst, tokD) {
  const i = buf.indexOf('\n\n'), r = buf.toString('utf8', 0, i).split('\n').slice(1).map((x) => [x.slice(0, 40), x.slice(41)]).filter((x) => garde(x[1])), b = await refs(dst, tokD, 'git-receive-pack'), cmd = r.filter(([s, n]) => b.m.get(n) !== s); if (!cmd.length) return { refs: r.length };
  const body = Buffer.concat([...cmd.map(([s, n], k) => pkt(`${b.m.get(n) || Z} ${s} ${n}${k ? '' : '\0 report-status agent=221-digital'}\n`)), FIN, buf.subarray(i + 2)]), x = await req(`${HOTE()}/${dst}.git/git-receive-pack`, tokD, { method: 'POST', body, headers: { 'Content-Type': 'application/x-git-receive-pack-request' } }), l = lignes(Buffer.from(await x.arrayBuffer())).filter(Boolean); if (!l.includes('unpack ok') || l.some((y) => y.startsWith('ng '))) throw err('GitHub a refusé la restauration : ' + net(l.join(' ')), { definitif: true }); return { refs: r.length };
}
module.exports = { refs, miroir, identiques, bundle, depuisBundle };
