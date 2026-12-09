import {useEffect,useState} from 'react';
import {api,messageOf,write} from './api';
import {Brand,Feedback} from './ui';

type Factor={id:string;name?:string;status:string};
export function TwoFactor({done,logout}:{done:()=>Promise<boolean>;logout:()=>Promise<void>}) {
  const [factors,setFactors]=useState<Factor[]>();
  const [newFactor,setNewFactor]=useState<{factorId:string;secret:string}>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void api<{factors:Factor[]}>('/auth/mfa',{signal:controller.signal}).then(result=>setFactors(result.factors)).catch(issue=>{if(!controller.signal.aborted)setError(messageOf(issue));});
    return ()=>controller.abort();
  },[]);
  const factor=newFactor?.factorId??factors?.find(item=>item.status==='verified')?.id;
  async function enroll() {
    setBusy(true);setError('');
    try {setNewFactor(await write('/auth/mfa/enroll'));}
    catch(issue){setError(messageOf(issue));}
    finally{setBusy(false);}
  }
  return <main className="standalone-state"><Brand/><h1>Verificación en dos pasos</h1>
    <p>Usa tu aplicación de autenticación para acceder a las funciones de tu rol.</p>
    {factors&&!factor&&<button className="button button--primary" disabled={busy} onClick={()=>void enroll()}>Configurar autenticador</button>}
    {newFactor&&<p>Añade una cuenta basada en tiempo en tu autenticador con esta clave <code>{newFactor.secret}</code></p>}
    {factor&&<form className="form" onSubmit={async(event)=>{
      event.preventDefault();const code=new FormData(event.currentTarget).get('code');
      setBusy(true);setError('');
      try {await write('/auth/mfa/verify',{factorId:factor,code});await done();}
      catch(issue){setError(messageOf(issue));}
      finally{setBusy(false);}
    }}><label>Código de seis dígitos<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6}/></label><button className="button button--primary" disabled={busy}>Verificar y continuar</button></form>}
    <Feedback text={error} error/><button className="button button--outline" onClick={()=>void logout()}>Cerrar sesión</button>
  </main>;
}

export function ResetPassword({done}:{done:()=>Promise<boolean>}) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <main className="standalone-state"><Brand/><h1>Elige una contraseña nueva</h1>
    <form className="form" onSubmit={async(event)=>{
      event.preventDefault();
      const password=new FormData(event.currentTarget).get('password');
      setBusy(true);setError('');
      try {await write('/auth/password',{password});await done();}
      catch(issue){setError(messageOf(issue));}
      finally{setBusy(false);}
    }}><label>Contraseña nueva<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required/></label><Feedback text={error} error/><button className="button button--primary" disabled={busy}>Guardar contraseña</button></form>
  </main>;
}
