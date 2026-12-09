import { BrowserQRCodeReader } from '@zxing/browser';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { messageOf } from './api';
import { assignedMemberFromQr } from './member-qr';
import { Feedback } from './ui';

type MemberOption = { id: string; name: string };

export function MemberQrScanner({ members, onSelect, onClose }: { members: MemberOption[]; onSelect: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    const preview = video.current;
    let active = true;
    let stopScanner: (() => void) | undefined;
    element?.showModal();

    if (!preview || !navigator.mediaDevices?.getUserMedia) {
      setError('No se puede acceder a la cámara en este navegador. Selecciona al socio desde la lista.');
    } else {
      const reader = new BrowserQRCodeReader();
      void reader.decodeFromVideoDevice(undefined, preview, result => {
        if (!active || !result) return;
        const member = assignedMemberFromQr(result.getText(), members);
        if (member === undefined) {
          setError('El código no pertenece a una cuenta App-Gym.');
          return;
        }
        if (member === null) {
          setError('Ese usuario no está entre tus socios asignados. Elige un socio de la lista.');
          return;
        }
        stopScanner?.();
        onSelect(member.id);
        element?.close();
      }).then(controls => {
        stopScanner = controls.stop;
        if (!active) controls.stop();
      }).catch(issue => {
        if (active) setError(`No se pudo iniciar el escáner. ${messageOf(issue)}`);
      });
    }

    return () => {
      active = false;
      stopScanner?.();
      if (element?.open) element.close();
    };
  }, [members, onSelect]);

  return <dialog ref={dialog} className="member-qr-dialog" aria-labelledby="member-qr-title" onClose={onClose}>
    <header className="member-qr-heading"><h2 id="member-qr-title">Escanear código QR</h2><button className="icon-button" type="button" aria-label="Cerrar escáner" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button></header>
    <div className="member-qr-preview"><video ref={video} aria-label="Vista de la cámara para escanear el código QR" autoPlay muted playsInline /></div>
    <p className="muted">Enfoca el código QR personal del socio.</p>
    <Feedback text={error} error />
  </dialog>;
}
