import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { X, Loader2, Inbox, Check, Copy, Table2, Globe, Database } from 'lucide-react';
import { siGithub, siVercel, siSupabase, siPostgresql } from 'simple-icons';

/* ---------- échanges avec le serveur ---------- */
let reauth = null, onExpired = () => {};
export const wire = (r, x) => { reauth = r; onExpired = x; };
export async function api(route, body, retry) {
  let r, j;
  try { r = await fetch('/api/centre?c=' + route.replace('?', '&'), { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: { 'X-Centre': '1', ...(/^(state|login|setup)$/.test(route) ? { 'X-Cle': location.pathname.split('/')[2] || '' } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); j = await r.json(); }
  catch (e) { throw new Error('Connexion impossible. Vérifiez votre réseau puis réessayez.'); }
  if (r.ok) return j;
  if (j.code === 'reauth' && reauth && !retry && await reauth()) return api(route, body, true);
  if (j.code === 'auth') onExpired();
  throw Object.assign(new Error(j.code === 'reauth' ? 'Action annulée.' : j.error || 'Erreur ' + r.status), { code: j.code });
}
export function useLoad(route, deps = [], every) {
  const [s, set] = useState({ data: null, error: null, busy: true }); const n = useRef(0);
  const load = useCallback(async (quiet) => { const k = ++n.current; if (!quiet) set((p) => ({ ...p, busy: true, error: null })); try { const data = await api(route); if (k === n.current) set({ data, error: null, busy: false }); } catch (e) { if (k === n.current) set((p) => ({ ...p, error: e.message, busy: false })); } }, [route]);
  useEffect(() => { load(); if (!every) return; const t = setInterval(() => document.visibilityState === 'visible' && load(true), every); return () => clearInterval(t); }, [load, ...deps]);
  return { ...s, reload: load };
}
export const Ctx = createContext(null); export const useApp = () => useContext(Ctx);

/* ---------- formats ---------- */
export const fcfa = (n) => (Number(n) || 0).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0') + '\u00a0F';
export const num = (n) => (Number(n) || 0).toLocaleString('fr-FR');
export const compact = (n) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
export const dt = (d, o) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('fr-FR', o || { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dtt = (d) => (d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const ago = (d) => { if (!d) return 'jamais'; const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'à l’instant'; if (s < 3600) return `il y a ${Math.floor(s / 60)} min`; if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`; if (s < 2592000) return `il y a ${Math.floor(s / 86400)} j`; return dt(d); };
export const span = (a, b) => { const m = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)); return m < 1 ? '< 1 min' : m < 60 ? m + ' min' : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : Math.floor(m / 1440) + ' j'; };
export const today = () => new Date().toISOString().slice(0, 10); export const plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export const rid = () => crypto.randomUUID();
export const device = (u) => { u = u || ''; const b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox/.test(u) ? 'Firefox' : /Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Navigateur'; const o = /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : ''; return b + (o ? ' · ' + o : ''); };
export const PERIOD = { free: 'Gratuit', month: 'Mensuel', quarter: 'Trimestriel', semester: 'Semestriel', year: 'Annuel' };
export const SUB = { paye: ['Payé', 'ok'], attente: ['En attente', 'warn'], retard: ['En retard', 'bad'], suspendu: ['Suspendu', 'mute'], gratuit: ['Gratuit', 'info'], resilie: ['Résilié', 'mute'] };
export const STATUS = { active: ['Actif', 'ok'], suspended: ['Suspendu', 'warn'], closed: ['Clôturé', 'mute'], archived: ['Archivé', 'mute'] };

/* ---------- éléments ---------- */
export const Tag = ({ t, children }) => <span className={'tag ' + (t || 'mute')}><i />{children}</span>;
export const SubTag = ({ s }) => <Tag t={(SUB[s] || [])[1]}>{(SUB[s] || [s])[0]}</Tag>;
export const StTag = ({ s }) => <Tag t={(STATUS[s] || [])[1]}>{(STATUS[s] || [s])[0]}</Tag>;
export function Btn({ kind = 'ghost', sm, busy, icon: I, children, onClick, ...p }) {
  const [b, set] = useState(false); const app = useContext(Ctx); const on = b || busy;
  const go = async (e) => { if (!onClick) return; const r = onClick(e); if (r && r.then) { set(true); try { await r; } catch (x) { app ? app.toast(x.message, 'bad') : console.error(x); } finally { set(false); } } };
  return <button type="button" className={`btn ${kind}${sm ? ' sm' : ''}${children ? '' : ' only'}`} disabled={on} aria-busy={on} onClick={go} {...p}>{on ? <Loader2 size={15} className="spin" /> : I && <I size={sm ? 14 : 16} />}{children}</button>;
}
export function Field({ label, hint, children, wide, opt }) { const id = useId(); return <div className={'field' + (wide ? ' wide' : '')}><label htmlFor={id}>{label}{opt && <em> facultatif</em>}</label>{children(id)}{hint && <small>{hint}</small>}</div>; }
export const Input = ({ label, hint, wide, opt, value, on, area, options, ...p }) => <Field {...{ label, hint, wide, opt }}>{(id) => options ? <select id={id} value={value ?? ''} onChange={(e) => on(e.target.value)} {...p}>{options.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select> : area ? <textarea id={id} rows={area} value={value ?? ''} onChange={(e) => on(e.target.value)} {...p} /> : <input id={id} value={value ?? ''} onChange={(e) => on(e.target.value)} {...p} />}</Field>;
export const Toggle = ({ label, hint, on, set }) => <label className="toggle"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={!!on} onChange={(e) => set(e.target.checked)} /><i /></label>;
export function Modal({ title, sub, onClose, children, foot, wide, form }) {
  const r = useRef(); const close = useRef(onClose); close.current = onClose;
  useEffect(() => { const prev = document.activeElement; const f = r.current.querySelector('input:not([type=checkbox]),textarea,select'); (f || r.current).focus(); const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } if (e.key === 'Tab') { const l = [...r.current.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled && x.offsetParent); if (!l.length) return; if (e.shiftKey && document.activeElement === l[0]) { e.preventDefault(); l.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === l.at(-1)) { e.preventDefault(); l[0].focus(); } } }; const n = r.current; n.addEventListener('keydown', k); return () => { n.removeEventListener('keydown', k); prev && prev.focus && prev.focus(); }; }, []);
  const W = form ? 'form' : 'div';
  return <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && !form && onClose()}><W className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={r} noValidate={form ? true : undefined} autoComplete="off" onSubmit={form ? (e) => { e.preventDefault(); form(); } : undefined}><header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="x" aria-label="Fermer" onClick={onClose}><X size={18} /></button></header><div className="modal-body">{children}</div>{foot && <footer>{foot}</footer>}</W></div>;
}
export const Head = ({ title, sub, children }) => <div className="head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="head-tools">{children}</div></div>;
export const Panel = ({ title, sub, tools, children, className = '' }) => <section className={'panel ' + className}>{title && <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{tools}</header>}{children}</section>;
export const Empty = ({ icon: I = Inbox, title, children }) => <div className="empty"><I size={26} /><b>{title}</b>{children && <p>{children}</p>}</div>;
export function State({ q, children, rows = 4 }) { if (q.error && !q.data) return <div className="empty"><b>Chargement impossible</b><p>{q.error}</p><Btn onClick={() => q.reload()}>Réessayer</Btn></div>; if (!q.data) return <div className="skel" aria-label="Chargement">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>; return children(q.data); }
export function Tabs({ list, value, on }) { return <div className="tabs" role="tablist">{list.map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => on(k)}>{l}{n > 0 && <b>{n}</b>}</button>)}</div>; }
export const Seg = ({ list, value, on, label }) => <div className="seg" role="group" aria-label={label}>{list.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => on(k)}>{l}</button>)}</div>;
export function CopyBox({ value, label }) { const [ok, set] = useState(false); return <div className="copy"><code>{value}</code><Btn sm icon={ok ? Check : Copy} onClick={async () => { await navigator.clipboard.writeText(value); set(true); setTimeout(() => set(false), 1800); }}>{ok ? 'Copié' : label || 'Copier'}</Btn></div>; }
/* Table : colonnes [clé, titre, rendu, classe] ; les cartes mobiles reprennent les titres */
export function Table({ cols, rows, onRow, empty, keyOf = (r) => r.id, max = 100 }) {
  const [n, set] = useState(max); if (!rows.length) return empty || <Empty title="Rien à afficher" />;
  return <><div className="tw"><table><thead><tr>{cols.map((c) => <th key={c[0]} className={c[3]}>{c[1]}</th>)}</tr></thead><tbody>{rows.slice(0, n).map((r) => <tr key={keyOf(r)} className={onRow ? 'go' : ''} onClick={onRow ? (e) => !e.target.closest('button,a') && onRow(r) : undefined}>{cols.map((c) => <td key={c[0]} className={c[3]} data-l={c[1]}>{c[2](r)}</td>)}</tr>)}</tbody></table></div>{rows.length > n && <div className="more"><Btn sm onClick={() => set(n + max)}>Afficher la suite ({rows.length - n})</Btn></div>}</>;
}
export const Avatar = ({ name, s = 36 }) => { const h = [...(name || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); return <span className="ava" style={{ width: s, height: s, fontSize: s * 0.36, '--h': h }}>{(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>; };

/* ---------- santé : cinq composants, chacun avec son logo et son pourcentage ---------- */
export const TARGETS = [['github', 'GitHub'], ['database', 'Base de données'], ['vercel', 'Vercel'], ['domain', 'Domaine et certificat'], ['server', 'Serveur et application']];
export const CK = { ok: ['Fonctionne', 'ok'], partial: ['Partiel', 'warn'], problem: ['Problème', 'warn'], down: ['En panne', 'bad'], unconfigured: ['À configurer', 'mute'] };
export const PS = { ok: ['Réussi', 'ok'], warn: ['À surveiller', 'warn'], bad: ['En erreur', 'bad'], none: ['Non vérifié', 'mute'] };
const pctOf = (c) => c ? c.pct : null;
export const scoreOf = (h) => Math.round(TARGETS.reduce((a, [k]) => a + (pctOf((h || {})[k]) || 0), 0) / TARGETS.length);
export const toneOf = (p, bad) => p == null ? 'mute' : p === 100 ? 'ok' : bad || p < 50 ? 'bad' : 'warn';
const BRAND = { github: [siGithub.path], vercel: [siVercel.path], supabase: [siSupabase.path, '#3ECF8E'], neon: [siPostgresql.path, '#4169E1'] };
export function Logo({ k, db, s = 22 }) { if (k === 'server') return <img src="/centre/logo-221.webp" alt="" style={{ height: s * 0.82, width: 'auto' }} />; if (k === 'domain') return <Globe size={s} strokeWidth={1.7} aria-hidden="true" />; if (k === 'database' && !db) return <Database size={s} strokeWidth={1.7} aria-hidden="true" />; const [d, c] = BRAND[k === 'database' ? db : k]; return <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill={c || 'currentColor'} /></svg>; }
/* Anneau découpé en autant de segments que de contrôles */
export function Ring({ k, c, db, s = 76, label, pct = pctOf(c), parts = (c || {}).parts || [] }) {
  const r = s / 2 - 4, C = 2 * Math.PI * r, n = Math.max(1, parts.length), g = n > 1 ? Math.min(5, C / n / 4) : 0, seg = C / n; const bad = parts.some((p) => p.s === 'bad');
  return <span className={'ring t-' + toneOf(pct, bad)} role="img" aria-label={`${label || (TARGETS.find((t) => t[0] === k) || [])[1]} : ${pct == null ? 'non vérifié' : pct + ' %'}`}><span style={{ width: s, height: s }}><svg width={s} height={s}>{(parts.length ? parts : [{ s: pct == null ? 'none' : pct === 100 ? 'ok' : 'warn' }]).map((p, i) => <circle key={i} className={'p-' + p.s} cx={s / 2} cy={s / 2} r={r} fill="none" strokeWidth={s > 50 ? 5 : 3.5} strokeDasharray={`${seg - g} ${C - seg + g}`} strokeDashoffset={-(seg * i + g / 2)} transform={`rotate(-90 ${s / 2} ${s / 2})`} />)}</svg><Logo k={k} db={db} s={s * 0.38} /></span><b>{pct == null ? '—' : pct + ' %'}</b></span>;
}
const dbk = (h, s) => s && s.db_kind && s.db_kind !== 'none' ? s.db_kind : { Neon: 'neon', Supabase: 'supabase' }[(((h || {}).database || {}).data || {}).engine];
export const Rings = ({ h, shop, s = 76 }) => <span className="rings">{TARGETS.map(([k]) => <Ring key={k} k={k} c={(h || {})[k]} db={dbk(h, shop)} s={s} />)}</span>;
export const Dots = ({ h }) => { const p = scoreOf(h); return <span className="dots" role="img" aria-label={`Santé ${p} %`}>{TARGETS.map(([k]) => { const c = (h || {})[k]; return <i key={k} className={'t-' + toneOf(pctOf(c), c && c.parts && c.parts.some((x) => x.s === 'bad'))} />; })}<b>{p} %</b></span>; };

/* ---------- graphiques ---------- */
const nice = (m) => { if (m <= 4) return 4; const p = 10 ** Math.floor(Math.log10(m)), x = m / p; return (x <= 1 ? 1 : x <= 2 ? 2 : x <= 4 ? 4 : x <= 5 ? 5 : x <= 8 ? 8 : 10) * p; };
export function Chart({ title, sub, data, series, kind = 'bar', fmt = num, height = 220, tools, empty }) {
  const box = useRef(), [w, setW] = useState(560), [hi, setHi] = useState(null), [tab, setTab] = useState(false);
  useEffect(() => { if (!box.current) return; const o = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width))); o.observe(box.current); return () => o.disconnect(); }, [tab]);
  const total = data.reduce((a, d) => a + series.reduce((b, s) => b + (d[s.k] || 0), 0), 0), none = !total;
  const L = 46, B = 26, T = 10, W = w - L - 6, HH = height - B - T, max = nice(Math.max(0, ...data.flatMap((d) => series.map((s) => d[s.k] || 0)))), step = W / Math.max(1, data.length), y = (v) => T + HH - (v / max) * HH, x = (i) => L + step * i + step / 2, every = Math.ceil(data.length / Math.max(2, Math.floor(W / 56)));
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.floor((e.clientX - r.left - L) / step); setHi(i >= 0 && i < data.length ? i : null); };
  return <Panel title={title} sub={sub} className="chart" tools={<div className="row">{tools}<button type="button" className="x" aria-pressed={tab} title={tab ? 'Voir le graphique' : 'Voir les données'} aria-label={tab ? 'Voir le graphique' : 'Voir les données'} onClick={() => setTab(!tab)}><Table2 size={16} /></button></div>}>
    {series.length > 1 && !tab && <div className="legend">{series.map((s) => <span key={s.k}><i style={{ background: s.c }} />{s.l}</span>)}</div>}
    {tab ? <div className="tw short"><table><thead><tr><th>Période</th>{series.map((s) => <th key={s.k} className="r">{s.l}</th>)}</tr></thead><tbody>{data.map((d, i) => <tr key={i}><td>{d.full || d.label}</td>{series.map((s) => <td key={s.k} className="r">{fmt(d[s.k] || 0)}</td>)}</tr>)}</tbody></table></div>
      : <div className="plot" ref={box} onPointerMove={move} onPointerLeave={() => setHi(null)} style={{ height }}>
        <svg width={w} height={height} role="img" aria-label={`${title}. Total : ${fmt(total)}`}>
          {[0, 0.5, 1].map((t) => <g key={t}><line x1={L} x2={w - 6} y1={y(max * t)} y2={y(max * t)} className="grid" /><text x={L - 8} y={y(max * t) + 4} textAnchor="end">{compact(max * t)}</text></g>)}
          {data.map((d, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 7} textAnchor="middle">{d.label}</text>)}
          {hi !== null && <rect x={L + step * hi} y={T} width={step} height={HH} className="cross" />}
          {kind === 'bar' ? data.map((d, i) => series.map((s, j) => { const bw = Math.min(26, (step * 0.62) / series.length - 2), v = d[s.k] || 0, h = (v / max) * HH; if (!v) return null; const bx = x(i) - (bw * series.length + 2 * (series.length - 1)) / 2 + j * (bw + 2), r = Math.min(4, h, bw / 2); return <path key={i + s.k} d={`M${bx},${T + HH}V${y(v) + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${T + HH}Z`} fill={s.c} className="bar" />; }))
            : series.map((s) => <g key={s.k}>{series.length === 1 && <path d={`M${x(0)},${T + HH}` + data.map((d, i) => `L${x(i)},${y(d[s.k] || 0)}`).join('') + `L${x(data.length - 1)},${T + HH}Z`} fill={s.c} opacity=".09" />}<path d={data.map((d, i) => (i ? 'L' : 'M') + x(i) + ',' + y(d[s.k] || 0)).join('')} fill="none" stroke={s.c} strokeWidth="2" strokeLinejoin="round" />{hi !== null && data[hi] && <circle cx={x(hi)} cy={y(data[hi][s.k] || 0)} r="4.5" fill={s.c} className="dot" />}</g>)}
        </svg>
        {none && <div className="plot-none">{empty || 'Aucune donnée enregistrée sur cette période'}</div>}
        {hi !== null && data[hi] && !none && <div className="tip" style={{ left: Math.min(Math.max(x(hi), 80), w - 80) }}><b>{data[hi].full || data[hi].label}</b>{series.map((s) => <span key={s.k}><i style={{ background: s.c }} />{s.l}<em>{fmt(data[hi][s.k] || 0)}</em></span>)}</div>}
      </div>}
  </Panel>;
}
export const HBars = ({ rows, fmt = num }) => { const m = Math.max(1, ...rows.map((r) => r.v)); return <div className="hbars">{rows.map((r) => <div key={r.l}><span>{r.l}</span><b>{fmt(r.v)}</b><i><u style={{ width: (r.v / m) * 100 + '%', background: r.c || 'var(--c1)' }} /></i></div>)}</div>; };
