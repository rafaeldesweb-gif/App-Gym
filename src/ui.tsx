import type { ReactNode } from 'react';
import { Activity, ArrowLeft, ArrowRight, CircleAlert, LoaderCircle } from 'lucide-react';

export function Brand({ href = '/', inverse = false }: { href?: string; inverse?: boolean }) {
  return (
    <a className={`brand${inverse ? ' brand--inverse' : ''}`} href={href} aria-label="App-Gym, inicio">
      <span className="brand-mark" aria-hidden="true"><Activity size={21} strokeWidth={2.55} /></span>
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
