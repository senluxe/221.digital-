/* Traitement d'un logo dans le navigateur : fond blanc retiré depuis les bords, versions pour fond clair et fond sombre. L'original n'est jamais modifié. */
const ecart = (d, i, b) => Math.max(Math.abs(d[i] - b[0]), Math.abs(d[i + 1] - b[1]), Math.abs(d[i + 2] - b[2]));
/* Le tour de l'image dit si le fond est déjà transparent, blanc et uniforme, ou autre chose */
export function lireFond({ data: d, width: w, height: h }) {
  const B = []; for (let x = 0; x < w; x++) B.push(x * 4, ((h - 1) * w + x) * 4); for (let y = 1; y < h - 1; y++) B.push(y * w * 4, (y * w + w - 1) * 4);
  const vides = B.filter((i) => d[i + 3] < 20).length; if (vides / B.length > 0.55) return { type: 'transparent' };
  const med = [0, 1, 2].map((c) => { const v = B.map((i) => d[i + c]).sort((a, b) => a - b); return v[v.length >> 1]; }), egaux = B.filter((i) => d[i + 3] > 235 && ecart(d, i, med) <= 14).length / B.length;
  if (egaux < 0.9) return { type: 'image' }; return Math.min(...med) >= 236 ? { type: 'blanc', c: med } : { type: 'uni', c: med };
}
/* Retire le fond relié aux bords. « enferme » retire aussi le blanc enfermé, par exemple l'intérieur des lettres. */
export function retirerFond(img, fond, enferme = false, tol = 22) {
  const w = img.width, h = img.height, d = new Uint8ClampedArray(img.data), n = w * h, F = new Uint8Array(n), P = new Int32Array(n); let t = 0; const c = fond.c, pris = (p) => { if (!F[p] && (d[p * 4 + 3] < 20 || ecart(d, p * 4, c) <= tol)) { F[p] = 1; P[t++] = p; } };
  for (let x = 0; x < w; x++) { pris(x); pris((h - 1) * w + x); } for (let y = 0; y < h; y++) { pris(y * w); pris(y * w + w - 1); }
  while (t) { const p = P[--t], x = p % w; if (x) pris(p - 1); if (x < w - 1) pris(p + 1); if (p >= w) pris(p - w); if (p < n - w) pris(p + w); }
  if (enferme) for (let p = 0; p < n; p++) if (!F[p] && ecart(d, p * 4, c) <= 10) F[p] = 1;
  /* Bord adouci : la transparence est retrouvée à partir de la couleur pleine la plus proche, sans liseré blanc */
  const o = new Uint8ClampedArray(d), R = 3; for (let p = 0; p < n; p++) {
    if (F[p]) { o[p * 4 + 3] = 0; continue; } const x = p % w, y = (p / w) | 0; let bord = false; for (let j = -2; j <= 2 && !bord; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if (X >= 0 && X < w && Y >= 0 && Y < h && F[Y * w + X]) { bord = true; break; } } if (!bord) continue;
    let m = p, e = ecart(d, p * 4, c); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = x + i, Y = y + j; if (X < 0 || X >= w || Y < 0 || Y >= h) continue; const q = Y * w + X, k = ecart(d, q * 4, c); if (!F[q] && k > e + 6) { e = k; m = q; } } if (m === p) continue;
    let a = 0, b = 0; for (let k = 0; k < 3; k++) { const v = d[m * 4 + k] - c[k]; a += (d[p * 4 + k] - c[k]) * v; b += v * v; } const al = Math.max(0, Math.min(1, b ? a / b : 1)); for (let k = 0; k < 3; k++) o[p * 4 + k] = d[m * 4 + k]; o[p * 4 + 3] = Math.round(d[p * 4 + 3] * al);
  }
  return { data: o, width: w, height: h };
}
/* Marges vides coupées, proportions conservées */
export function cadrer(img) { const { data: d, width: w, height: h } = img; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } if (x1 < 0) return img; const W = x1 - x0 + 1, H = y1 - y0 + 1, o = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) o.set(d.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4), y * W * 4); return { data: o, width: W, height: H }; }
const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, e = M - m; if (!e) return [0, 0, l]; return [M === r ? ((g - b) / e + 6) % 6 : M === g ? (b - r) / e + 2 : (r - g) / e + 4, e / (1 - Math.abs(2 * l - 1)), l]; };
const rvb = ([h, s, l]) => { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), m = l - c / 2, [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x]; return [r, g, b].map((v) => Math.round((v + m) * 255)); };
/* Adapte seulement ce qui serait illisible. Sur fond sombre : noirs et gris foncés éclaircis, couleurs très sombres un peu relevées. Sur fond clair : blancs assombris.
   Une zone blanche entourée d'une couleur appartient au dessin et reste blanche ; entourée de noir, elle suit ce noir (intérieur des lettres). */
export function adapter(img, sombre) {
  const { data: d, width: w, height: h } = img, n = w * h, L = sombre ? lum(10, 15, 32) : 1, K = new Uint8Array(n), T = new Map(); let vus = 0, faibles = 0;   // K : 1 = à changer (neutre illisible), 2 = neutre opposé, 3 = autre
  const infos = (i) => { const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; let v = T.get(k); if (!v) { const [t, s, l] = hsl(d[i], d[i + 1], d[i + 2]), vif = s * (1 - Math.abs(2 * l - 1)), y = lum(d[i], d[i + 1], d[i + 2]); v = { t, s, l, y, gris: Math.max(0, Math.min(1, (0.26 - vif) / 0.12)), c: (Math.max(y, L) + 0.05) / (Math.min(y, L) + 0.05) }; T.set(k, v); } return v; };
  for (let p = 0; p < n; p++) { if (d[p * 4 + 3] < 40) continue; const v = infos(p * 4); if (d[p * 4 + 3] > 127) { vus++; if (v.c < (sombre ? 2.2 : 1.25)) faibles++; } K[p] = v.gris < 0.5 ? 3 : (sombre ? v.l < 0.5 : v.l > 0.5) ? 1 : 2; }
  if (!vus || faibles / vus < (sombre ? 0.02 : 0.12)) return { img, change: false };
  const suit = new Uint8Array(n), vu = new Uint8Array(n), P = new Int32Array(n);
  for (let q = 0; q < n; q++) { if (K[q] !== 2 || vu[q]) continue; let t = 0, f = 0, a = 0, b = 0; P[t++] = q; vu[q] = 1; while (f < t) { const p = P[f++], x = p % w; for (const z of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < n ? p + w : -1]) { if (z < 0) continue; if (K[z] === 2) { if (!vu[z]) { vu[z] = 1; P[t++] = z; } } else if (K[z] === 1) a++; else b++; } } if (a > b) for (let k = 0; k < t; k++) suit[P[k]] = 1; }
  /* Fond clair : un blanc posé sur une couleur reste blanc ; seul un blanc au contact du vide est assombri */
  const garde = new Uint8Array(n); if (!sombre) { vu.fill(0); for (let q = 0; q < n; q++) { if (K[q] !== 1 || vu[q]) continue; let t = 0, f = 0, vide = 0, plein = 0; P[t++] = q; vu[q] = 1; while (f < t) { const p = P[f++], x = p % w; for (const z of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < n ? p + w : -1]) { if (z < 0 || !K[z] || (K[z] !== 1 && d[z * 4 + 3] < 215)) vide++; else if (K[z] === 1) { if (!vu[z]) { vu[z] = 1; P[t++] = z; } } else plein++; } } if (vide * 2 < plein) for (let k = 0; k < t; k++) garde[P[k]] = 1; } }
  const o = new Uint8ClampedArray(d); for (let p = 0; p < n; p++) {
    const i = p * 4; if (!d[i + 3]) continue; const v = infos(i), g = garde[p] || K[p] === 2 && !suit[p] ? 0 : v.gris, inv = rvb([v.t, v.s * 0.6, 1 - v.l]), rel = sombre ? Math.max(0, (0.1 - v.y) / 0.1) * 0.36 : 0, vf = rel ? rvb([v.t, Math.min(v.s, 0.92), Math.min(0.8, v.l + rel)]) : [d[i], d[i + 1], d[i + 2]]; for (let k = 0; k < 3; k++) o[i + k] = Math.round(inv[k] * g + vf[k] * (1 - g));
  }
  return { img: { data: o, width: w, height: h }, change: true };
}
/* ---------- côté navigateur ---------- */
const toile = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export async function pixels(file, max = 1200) { let b; try { b = await createImageBitmap(file); } catch (e) { b = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Impossible de lire cette image.')); i.src = URL.createObjectURL(file); }); } const W = b.naturalWidth || b.width || 800, H = b.naturalHeight || b.height || 400, k = Math.min(file.type === 'image/svg+xml' ? max / Math.max(W, H) : 1, max / Math.max(W, H)), c = toile(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); }
export async function enFichier(img, max = 900) { const a = toile(img.width, img.height); a.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0); const k = Math.min(1, max / Math.max(img.width, img.height)), c = toile(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, c.width, c.height); let b = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.94)); if (!b || b.type !== 'image/webp') b = await new Promise((ok) => c.toBlob(ok, 'image/png')); return b; }
/* Analyse complète d'un fichier : base transparente, version claire, version sombre */
export async function traiter(file, { retirer = null, enferme = false } = {}, px) {
  px = px || await pixels(file); const fond = lireFond(px), ote = retirer === null ? fond.type === 'blanc' : retirer && ['blanc', 'uni'].includes(fond.type), nu = cadrer(ote ? retirerFond(px, fond, enferme) : fond.type === 'transparent' ? px : { data: px.data, width: px.width, height: px.height }), net = ote || fond.type === 'transparent', c = net && !(ote && fond.type === 'blanc') ? adapter(nu, false) : { img: nu }, s = net ? adapter(nu, true) : { img: nu }; return { px, fond: fond.type, ote, net, base: nu, clair: c.img, sombre: s.img, cChange: !!c.change, sChange: !!s.change };
}
