import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Activity, ArrowLeft, ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';

export function Brand({ href = '/', inverse = false, logo }: { href?: string; inverse?: boolean; logo?: string }) {
  return (
    <a className={`brand${inverse ? ' brand--inverse' : ''}`} href={href} aria-label="App-Gym, inicio">
      <span className={`brand-mark${logo ? ' brand-mark--image' : ''}`} aria-hidden="true">{logo ? <img src={logo} alt="" /> : <Activity size={21} strokeWidth={2.55} />}</span>
      <span>App<span className="brand-word-accent">-Gym</span></span>
    </a>
  );
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p className="status-line" role="status"><LoaderCircle className="spinner" size={19} aria-hidden="true" />{label}</p>;
}

export function Feedback({ text, error = false }: { text?: string; error?: boolean }) {
  if (!text) return null;
  return <p className={`feedback${error ? ' feedback--error' : ''}`} role={error ? 'alert' : 'status'}>{error && <CircleAlert size={18} aria-hidden="true" />}{text}</p>;
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const generatedId = useId();
  const [visible, setVisible] = useState(false);
  const id = props.id ?? generatedId;
  return <span className="password-field">
    <input {...props} id={id} type={visible ? 'text' : 'password'} />
    <button className="password-toggle" type="button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-controls={id} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
      {visible ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}
    </button>
  </span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Panel({ title, children, action, className = '' }: { title: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}><div className="panel-heading"><h2>{title}</h2>{action}</div>{children}</section>;
}

export function TextLink({ href, children, back = false }: { href: string; children: ReactNode; back?: boolean }) {
  const Icon = back ? ArrowLeft : ArrowRight;
  return <a className="text-link" href={href}>{back && <Icon size={16} aria-hidden="true" />}{children}{!back && <Icon size={16} aria-hidden="true" />}</a>;
}
