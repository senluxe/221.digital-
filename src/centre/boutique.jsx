import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Mail, Store } from 'lucide-react';
import { api, wire } from './ui.jsx';
import { Entree, Code, Champ, useAttente } from './entree.jsx';
const REVIENT = /[?&](r|sortie)=1/.test(location.search);
function Login({ done, nomConnu, info }) {
  const [f, set] = useState({ shop: nomConnu || '', code: '', email: '' }), [err, setErr] = useState(''), [etat, setE] = useState(''), [nom, setNom] = useState(''), [compte, setC] = useState(''), [reste, attendre] = useAttente(), s = (k) => (v) => { setErr(''); if (k === 'shop') { setC(''); attendre(0); } set((x) => ({ ...x, [k]: v })); };
  /* Certaines plateformes ont un compte par client : la page demande alors son e-mail, sans quitter cet écran */
  const go = async () => { setErr(''); setE('attente'); try { const r = await api('c/login', f); if (!r.next) { setErr(r.erreur); return setE(''); } setNom(r.shop); setE('ok'); done(r, f); } catch (x) { attendre(x.attendre); if (x.attendre && !/fixée par la boutique/.test(x.message)) setErr(''); else if (x.code === 'compte' && !compte) { setC(f.shop.trim()); if (/incorrect/i.test(x.message)) setErr(x.message); } else setErr(x.message); setE(''); } };
  return <Entree titre="Accéder à mon gestionnaire" texte={compte ? `Entrez l’e-mail et le mot de passe de votre compte ${compte}.` : info || 'Entrez le nom de votre boutique et votre code. Votre gestionnaire s’ouvre aussitôt.'} err={err} etat={etat} reste={reste} action="Connexion" actionEtat={etat === 'ok' ? `Ouverture de ${nom}…` : ''} envoyer={go} lien="/" pied={<>Votre code est personnel : 221 Digital ne vous le demandera jamais par message. Pour vous aider, 221 Digital enregistre les connexions et les modifications faites dans votre gestionnaire.</>}><Champ label="Nom de la boutique" icon={Store} value={f.shop} on={s('shop')} autoComplete="username" autoCapitalize="words" spellCheck={false} auto={!nomConnu} />{compte && <Champ label="E-mail de votre compte" icon={Mail} type="email" value={f.email} on={s('email')} autoComplete="email" autoCapitalize="none" inputMode="email" auto />}<Code label={compte ? 'Mot de passe' : 'Code d’accès'} value={f.code} on={s('code')} auto={!!nomConnu} /></Entree>;
}
/* Le vrai gestionnaire occupe toute la page. Rien n'est ajouté autour : on en sort par son propre bouton de déconnexion. */
function Espace({ e, out }) {
  const [pret, setP] = useState(false), fr = useRef(), org = new URL(e.src).origin;
  const quitter = async () => { await api('c/logout', {}).catch(() => {}); out(); };
  /* Navigateur ancien qui refuse les sessions intégrées : le même gestionnaire s'ouvre en pleine page, sans rien demander de plus */
  const pleine = async () => { if (!e.acces) return out(e.nom); try { const r = await api('c/login', e.acces); if (r.next) location.replace(r.next); else out(e.nom); } catch (x) { out(e.nom); } };
  useEffect(() => {
    document.title = e.nom; const voulu = '/espace/' + e.slug; if (location.pathname !== voulu) history.pushState(null, '', voulu);
    const h = (m) => { if (m.origin !== org || !fr.current || m.source !== fr.current.contentWindow || !m.data || m.data.source !== '221') return; if (m.data.type === 'sortie') quitter(); if (m.data.type === 'reconnexion') out(e.nom); if (m.data.type === 'bloque') pleine(); }, retour = () => location.pathname !== voulu && location.reload();
    addEventListener('message', h); addEventListener('popstate', retour); return () => { removeEventListener('message', h); removeEventListener('popstate', retour); document.title = 'Connexion — 221 Digital'; };
  }, []);
  return <div className="esp">{!pret && <p className="esp-c" role="status"><span className="ouv" />Ouverture de votre gestionnaire…</p>}<iframe ref={fr} src={e.src} title={'Gestionnaire de ' + e.nom} onLoad={() => setP(true)} allow="clipboard-read; clipboard-write; fullscreen; camera; microphone; geolocation; web-share; payment" allowFullScreen /></div>;
}
/* Nom et code, puis le gestionnaire. Aucun écran entre les deux. */
function Root() {
  const [st, setSt] = useState('wait'), [e, setE] = useState(null), [nom, setNom] = useState(''), [fini, setF] = useState(false);
  const out = (n) => { setE(null); setF(typeof n === 'string'); setNom(typeof n === 'string' ? n : ''); setSt('out'); if (location.pathname !== '/connexion') history.replaceState(null, '', '/connexion'); };
  useEffect(() => { wire(null, out); (async () => { try { const x = await api('c/me'); if (x.reprendre && !REVIENT) return setE({ src: x.reprendre, nom: x.shop.name, slug: x.slug }); if (x.reprendre) setNom(x.shop.name); } catch (x) { /* pas de session : page de connexion */ } setSt('out'); })(); }, []);
  if (e) return <Espace key={e.src} e={e} out={out} />; if (st === 'wait') return null;
  return <Login key={nom} done={(r, acces) => setE({ src: r.next, nom: r.shop, slug: r.slug, acces })} nomConnu={nom} info={fini ? 'Votre session est terminée. Entrez votre code pour continuer.' : ''} />;
}
createRoot(document.getElementById('app')).render(<Root />);
