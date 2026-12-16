import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { api, messageOf, write } from './api';
import type { User } from './types';
import { Feedback, Loading, Panel } from './ui';

export function MemberQRCode({ user }: { user: User }) {
  const [credential, setCredential] = useState<{ value: string; createdAt: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void api<{ value: string; createdAt: string }>('/access/credential').then(value => { if (active) setCredential(value); }).catch(issue => { if (active) setError(messageOf(issue)); });
    return () => { active = false; };
  }, []);
  async function rotate() {
    setBusy(true);
    setError('');
    try { setCredential(await write<{ value: string; createdAt: string }>('/access/credential/rotate')); }
    catch (issue) { setError(messageOf(issue)); }
    finally { setBusy(false); }
  }
  const member = user.role === 'Usuario';
  return <Panel title={member ? 'Mi código QR personal' : 'Mi credencial QR de acceso'}>
    {credential ? <div className="member-qr"><QRCodeSVG value={credential.value} title={member ? `Código QR personal de ${user.name}` : `Código QR de acceso de ${user.name}`} size={224} level="M" marginSize={4} /></div> : <Loading label="Preparando tu credencial QR…" />}
    <p className="muted">{member ? 'El gimnasio puede escanearlo para registrar tu entrada. Este código no permite acceder a tu cuenta.' : 'Muéstralo en el control de acceso para registrar tu entrada y salida. Este código no permite acceder a tu cuenta.'}</p>
    <Feedback text={error} error />
    <button className="button button--outline" type="button" disabled={busy || !credential} onClick={() => void rotate()}>{busy ? 'Regenerando…' : 'Regenerar credencial QR'}</button>
  </Panel>;
}
