import { useState } from 'react';
import { useApp, Btn, Modal, Input } from './ui.jsx';
/* Confirmation avant une action définitive. Avec « saisir », le nom exact est demandé. */
export function Sure({ title, text, act, go, saisir, children }) { const app = useApp(), [v, set] = useState(''), ok = !saisir || v.trim().toLowerCase() === saisir.trim().toLowerCase(); return <Modal title={title} onClose={app.close} foot={<><Btn onClick={app.close}>Annuler</Btn><Btn kind="danger plein" disabled={!ok} onClick={async () => { await go(v); app.close(); }}>{act}</Btn></>}><div className="stack">{text && <p>{text}</p>}{children}{saisir && <Input label={<>Saisissez <b>{saisir}</b> pour confirmer</>} value={v} on={set} autoComplete="off" />}</div></Modal>; }
