import { QRCodeSVG } from 'qrcode.react';
import { memberQrValue } from './member-qr';
import type { User } from './types';
import { Panel } from './ui';

export function MemberQRCode({ user }: { user: User }) {
  return <Panel title="Mi código QR personal">
    <div className="member-qr"><QRCodeSVG value={memberQrValue(user.id)} title={`Código QR personal de ${user.name}`} size={224} level="M" marginSize={4} /></div>
    <p className="muted">Tu entrenador puede escanearlo para identificarte y enviarte una propuesta de cita. Este código no permite acceder a tu cuenta.</p>
  </Panel>;
}
