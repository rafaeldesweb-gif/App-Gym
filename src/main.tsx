import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WifiOff } from 'lucide-react';
import { api, messageOf, write } from './api';
import { LiquidWaveTransition } from './components/LiquidWaveTransition';
import { Access, Landing, Privacy } from './public';
import type { Preferences, PublicData, User } from './types';
import { applyAppTheme, defaultTheme } from './theme';
import { Brand, Feedback, Loading, ScrollToTop, WaveTitle } from './ui';
import './styles.css';
import './styles/palette.css';
import './styles/diagonal-wave.css';
import './styles/app-layout.css';
import './styles/visual-variant.css';

type Session = { user: User | null };

const Dashboard = lazy(async () => ({ default: (await import('./dashboard')).Dashboard }));
const ResetPassword = lazy(async () => ({ default: (await import('./account-auth')).ResetPassword }));
const TwoFactor = lazy(async () => ({ default: (await import('./account-auth')).TwoFactor }));

function RouteLoading({ label = 'Cargando…' }: { label?: string }) {
  return <main className="standalone-state"><Brand /><Loading label={label} /></main>;
}

function useLocation() {
  const [location, setLocation] = useState(() => window.location.pathname + window.location.search);

  const go = useCallback((target: string, replace = false) => {
    if (replace) window.history.replaceState({}, '', target);
    else window.history.pushState({}, '', target);
    setLocation(window.location.pathname + window.location.search);
    if (window.location.hash) {
      requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
    } else {
      window.scrollTo({ top: 0 });
      document.querySelector<HTMLElement>('.dashboard-main')?.scrollTo({ top: 0 });
    }
  }, []);

  useEffect(() => {
    function pop() { setLocation(window.location.pathname + window.location.search); }
    function follow(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest('a');
      if (!link || link.target || link.hasAttribute('download')) return;
      const next = new URL(link.href, window.location.href);
      if (next.origin !== window.location.origin || next.pathname.startsWith('/api/')) return;
      if (next.pathname === window.location.pathname && next.hash) return;
      event.preventDefault();
      go(next.pathname + next.search + next.hash);
    }
    window.addEventListener('popstate', pop);
    document.addEventListener('click', follow);
    return () => { window.removeEventListener('popstate', pop); document.removeEventListener('click', follow); };
  }, [go]);

  return { location, go };
}

function App() {
  const { location, go } = useLocation();
  const path = location.split('?')[0];
  const privateRoute = path === '/app' || path.startsWith('/app/');
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [publicData, setPublicData] = useState<PublicData>();
  const [sessionMessage, setSessionMessage] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const hasNavigated = useRef(false);

  useEffect(() => {
    if (!user) {
      applyAppTheme(defaultTheme);
      return;
    }
    const controller = new AbortController();
    void api<Preferences>('/preferences', { signal: controller.signal })
      .then(value => applyAppTheme(value.theme))
      .catch(() => { if (!controller.signal.aborted) applyAppTheme(defaultTheme); });
    return () => controller.abort();
  }, [user?.id]);

  useEffect(() => {
    // Conservamos este tratamiento para enlaces antiguos o de recuperación
    // que todavía puedan devolver un error en el fragmento.
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (!fragment.get('error')) return;
    go('/acceso?confirmacion=error', true);
  }, [go]);

  useEffect(() => {
    const controller = new AbortController();
    void api<PublicData>('/public', { signal: controller.signal }).then(setPublicData).catch(() => undefined);
    void api<Session>('/session', { signal: controller.signal }).then(current => {
      setUser(current.user);
    }).catch(() => undefined).finally(() => { if (!controller.signal.aborted) setReady(true); });
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => { controller.abort(); window.removeEventListener('online', connected); window.removeEventListener('offline', disconnected); };
  }, [go]);

  useEffect(() => {
    const title = path === '/' ? 'App-Gym · Entrena a tu ritmo' : path === '/privacidad' ? 'Privacidad · App-Gym' : privateRoute ? 'Mi panel · App-Gym' : 'Acceso · App-Gym';
    document.title = title;
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (privateRoute || path === '/acceso') {
      const tag = robots ?? document.createElement('meta');
      tag.setAttribute('name', 'robots');
      tag.setAttribute('content', 'noindex, nofollow');
      if (!robots) document.head.append(tag);
    } else robots?.remove();
    if (hasNavigated.current) requestAnimationFrame(() => document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }));
    else hasNavigated.current = true;
  }, [path, privateRoute]);

  useEffect(() => {
    if (ready && !user && privateRoute && online) go(`/acceso?destino=${encodeURIComponent(location)}`, true);
  }, [ready, user, privateRoute, online, location, go]);

  async function onSession() {
    const current = await api<Session>('/session');
    setUser(current.user);
    if (!current.user) return false;
    setSessionMessage('');
    go('/app', true);
    return true;
  }

  const expire = useCallback(() => {
    setUser(null);
    setSessionMessage('');
    go('/acceso', true);
  }, [go]);

  useEffect(()=>{window.addEventListener('app-gym-session-expired',expire);return ()=>window.removeEventListener('app-gym-session-expired',expire);},[expire]);

  async function logout() {
    setUser(null);
    setSessionMessage('');
    go('/acceso', true);
    try { await write('/auth/logout'); }
    catch (issue) { setSessionMessage(messageOf(issue)); }
  }

  let content;
  if (path === '/') content = <Landing data={publicData} user={user} />;
  else if (path === '/privacidad') content = <Privacy />;
  else if (user?.mfaRequired&&(privateRoute||path==='/acceso')) content=<Suspense fallback={<RouteLoading label="Cargando verificación…" />}><TwoFactor done={async()=>{if(new URLSearchParams(location.split('?')[1]).has('recuperar')) {setUser((await api<Session>('/session')).user);return true;}return onSession();}} logout={logout}/></Suspense>;
  else if (path==='/acceso'&&user&&new URLSearchParams(location.split('?')[1]).has('recuperar')) content=<Suspense fallback={<RouteLoading label="Cargando recuperación…" />}><ResetPassword done={onSession}/></Suspense>;
  else if (path === '/acceso') {
    const confirmation = new URLSearchParams(location.split('?')[1]).get('confirmacion');
    const confirmationMessage = confirmation === 'centro'
      ? 'La cuenta se creó, pero el centro todavía no admite altas. Contacta con la administración.'
      : confirmation === 'caducado'
        ? 'El enlace ha caducado o ya se utilizó. Solicita uno nuevo y ábrelo una sola vez.'
        : confirmation === 'error'
          ? 'No se ha podido procesar el enlace. Solicita uno nuevo y comprueba que el dominio sea el de App-Gym.'
          : '';
    content = user ? <main className="standalone-state"><Brand logo={publicData?.site?.editorial?.logo}/><WaveTitle as="h1">Tu cuenta está abierta</WaveTitle><a className="button button--primary" href="/app">Abrir mi panel</a><button type="button" className="button button--outline" onClick={() => void logout()}>Cerrar sesión</button></main> : <Access demo={publicData?.demo} logo={publicData?.site?.editorial?.logo} accessImage={publicData?.site?.editorial?.access} onSession={onSession} initialMessage={sessionMessage||confirmationMessage} />;
  }
  else if (privateRoute) {
    if (!ready) content = <main className="standalone-state"><Brand /><Loading label="Abriendo tu panel…" /></main>;
    else if (user) content = <Suspense fallback={<RouteLoading label="Abriendo tu panel…" />}><Dashboard key={user.id} user={user} location={location} onLogout={logout} onSessionExpired={expire} online={online} /></Suspense>;
    else content = <main className="standalone-state"><Brand /><WaveTitle as="h1">Tu panel</WaveTitle><Feedback text={online ? 'Accede a tu cuenta para continuar.' : 'Conéctate a internet para acceder a tu panel.'} /></main>;
  } else content = <main className="standalone-state"><Brand /><WaveTitle as="h1">Página no disponible</WaveTitle><a className="button button--primary" href="/">Volver al inicio</a></main>;

  return <>{!online && <div className="offline-banner" role="status"><WifiOff size={16} aria-hidden="true" /> Sin conexión. Las acciones de tu cuenta requieren internet.</div>}<LiquidWaveTransition viewKey={location}>{content}</LiquidWaveTransition>{!(privateRoute && user)&&<ScrollToTop />}</>;
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => undefined); });
}
