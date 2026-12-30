import { useState } from 'react';
import { KeyRound, Link2, RefreshCw, ExternalLink, Unlink } from 'lucide-react';
import { api, useApp, Head, Panel, Table, Tag, Btn, Input, Modal, Empty, ago, dtt, hostOf } from './ui.jsx';
import { CodeLigne, CodeForm } from './boutiques.jsx';
import { Sure } from './sure.jsx';
const TYPES = [['formulaire', 'Page avec un seul champ « code » (AMAÏ, Glam Inside)'], ['senluxe', 'Sen Luxe (Supabase)'], ['luxury', '221 LUXURY'], ['diwaan', 'DIWAAN 221']];
const P = (s) => (s.settings || {}).porte || null;
/* État réel de l'ouverture, jamais supposé */
export function etatAcces(s) { const p = P(s); if (s.access_mode === 'interne') return ['Votre propre espace', 'info']; if (s.status !== 'active' || s.access_status !== 'active') return ['Accès fermé', 'bad']; if (p && p.panne) return ['Ne répond pas', 'bad']; if (p) return s.last_login ? ['Opérationnel', 'ok'] : ['Prêt, jamais utilisé', 'info']; if (!s.manager_url) return ['Adresse à renseigner', 'warn']; return ['À relier', 'warn']; }
function PorteForm({ s, done }) {
  const app = useApp(), p = P(s) || {}, [f, set] = useState({ manager_url: s.manager_url || '', type: p.type || 'formulaire', host: p.host || s.slug + '-gestion.vercel.app' }), k = (n) => (v) => set((x) => ({ ...x, [n]: v }));
  return <Modal title={`Gestionnaire de ${s.name}`} sub="Enregistré seulement si le vrai gestionnaire répond" onClose={app.close} foot={<><Btn onClick={app.close}>Annuler</Btn><Btn kind="main" icon={Link2} disabled={!f.manager_url.trim()} onClick={async () => { await api('shop/porte', { id: s.id, ...f }); await done(); app.close(); app.toast(`${s.name} : gestionnaire relié`); }}>Vérifier et relier</Btn></>}><div className="stack">
    <Input label="Adresse réelle du gestionnaire" value={f.manager_url} on={k('manager_url')} placeholder="https://…/gestionnaire" inputMode="url" autoCapitalize="none" /><Input label="Connexion de ce gestionnaire" value={f.type} on={k('type')} options={TYPES} />
    <Input label="Adresse d’ouverture" value={f.host} on={k('host')} autoCapitalize="none" hint="Réservée à cette boutique. Elle doit être ajoutée aux domaines du projet 221 Digital dans Vercel." /></div></Modal>;
}
export function AccesTous() {
  const app = useApp(), [r, setR] = useState(''), re = () => app.refresh(), l = app.shops.filter((s) => s.status !== 'archived' && (!r || (s.name + ' ' + (s.login_name || '') + ' ' + s.manager_url).toLowerCase().includes(r.toLowerCase()))), prets = app.shops.filter((s) => P(s) && !P(s).panne).length;
  const verifier = async (s) => { const x = await api('shop/porte/verifier', { id: s.id }); await re(); app.toast(`${s.name} : ${x.ok ? 'le gestionnaire répond' : x.detail}`, x.ok ? '' : 'bad'); };
  return <><Head title="Accès aux gestionnaires" sub={`${prets} gestionnaire${prets > 1 ? 's' : ''} relié${prets > 1 ? 's' : ''}. Nom de boutique, code, projet et vrai gestionnaire`}><Btn icon={ExternalLink} onClick={() => window.open('/connexion?r=1', '_blank', 'noopener')}>Page des clients</Btn></Head>
    <div className="filters"><input type="search" placeholder="Boutique ou adresse" aria-label="Filtrer les accès" value={r} onChange={(e) => setR(e.target.value)} /></div>
    <Panel><div style={{ marginTop: -20 }}><Table rows={l} empty={<Empty icon={KeyRound} title="Aucune boutique ne correspond" />} cols={[
      ['n', 'Boutique', (s) => <span><b>{s.login_name || s.name}</b><small className="sub">Projet : {s.slug}</small></span>],
      ['g', 'Vrai gestionnaire', (s) => s.manager_url ? <span><a href={s.manager_url} target="_blank" rel="noopener noreferrer">{hostOf(s.manager_url)}</a>{P(s) && <small className="sub">Ouvert par {P(s).host}</small>}</span> : 'À renseigner'],
      ['e', 'État', (s) => { const [t, c] = etatAcces(s); return <span><Tag t={c}>{t}</Tag><small className="sub">{s.last_login ? 'Connexion ' + ago(s.last_login) : P(s) && P(s).verifie_le ? 'Vérifié ' + ago(P(s).verifie_le) : ''}</small></span>; }],
      ['c', 'Code d’accès', (s) => s.access_mode === 'interne' ? 'Votre code' : s.has_code ? <span><CodeLigne s={s} re={re} /><small className="sub">Enregistré le {dtt(s.access_set_at)}</small></span> : <span>{P(s) ? 'Vérifié par la boutique' : 'Aucun'}<br /><Btn sm icon={KeyRound} onClick={() => app.dialog(<CodeForm shop={s} done={re} mode="tel" />)}>Enregistrer pour le relire</Btn></span>],
      ['x', '', (s) => s.access_mode === 'interne' ? null : <span className="row acts">{P(s) && <Btn sm icon={RefreshCw} onClick={() => verifier(s)}>Vérifier</Btn>}<Btn sm icon={Link2} onClick={() => app.dialog(<PorteForm s={s} done={re} />)}>{P(s) ? 'Modifier' : 'Relier'}</Btn>{P(s) && <Btn sm icon={Unlink} aria-label={'Détacher ' + s.name} title="Détacher" onClick={() => app.dialog(<Sure title={`Détacher le gestionnaire de ${s.name} ?`} act="Détacher" text="Le client ne pourra plus l’ouvrir depuis 221 Digital. Le gestionnaire et son code ne sont pas touchés." go={async () => { await api('shop/porte', { id: s.id, type: '' }); await re(); }} />)} />}</span>, 'r']]} /></div></Panel>
    <p className="sub" style={{ whiteSpace: 'normal', marginTop: 14 }}>Chaque code est vérifié par le gestionnaire de la boutique. 221 Digital n’en garde une copie chiffrée que si vous l’enregistrez ici ; chaque lecture demande votre code et reste au journal.</p></>;
}
