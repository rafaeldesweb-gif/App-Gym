import { ArrowDown, ArrowRight, CalendarDays, Clock3, Dumbbell, MapPin, Menu, UsersRound, X } from 'lucide-react';
import { type FormEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { formatMoney, messageOf, write } from './api';
import { HomeStories } from './community';
import { type EditorialCustomCard, type PublicData, type Role, type User, roles } from './types';
import { Brand, Feedback, PasswordInput, ScrambleTitle, TextLink, WaveTitle } from './ui';

const publicEditorialFallbacks = {
  hero: '/media/gym-hero.webp',
  training: '/media/gym-training.webp',
  personalTraining: '/media/gym-coaching.webp',
  weekPlan: '/media/gym-hero.webp',
  space: '/media/gym-training.webp',
  spaceSecondary: '/media/gym-coaching.webp',
  spaceTertiary: '/media/gym-hero.webp',
  coaching: '/media/gym-coaching.webp',
  coachingSecondary: '/media/gym-training.webp',
  coachingTertiary: '/media/gym-hero.webp',
  pricing: '/media/gym-training.webp',
  pricingSecondary: '/media/gym-coaching.webp',
  pricingTertiary: '/media/gym-hero.webp',
} as const;

function Hours({ hours }: { hours?: PublicData['site']['openingHours'] }) {
  if (!hours) return <p>Horario por confirmar.</p>;
  if (typeof hours === 'string') return <p className="preserve-lines">{hours}</p>;
  if (Array.isArray(hours)) return <ul className="plain-list">{hours.map(item => <li key={item}>{item}</li>)}</ul>;
  return <dl className="hours-list">{Object.entries(hours).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function EditorialMedia({src,alt,className,loading='lazy',controls=false,fetchPriority}:{src:string;alt:string;className:string;loading?:'lazy'|'eager';controls?:boolean;fetchPriority?:'high'|'low'|'auto'}) {
  if(src.includes('type=video')) return <video className={className} src={src} muted loop playsInline autoPlay={!controls} controls={controls} aria-label={alt} />;
  return <img className={className} src={src} alt={alt} loading={loading} decoding="async" fetchPriority={fetchPriority} />;
}

function PhotoStack({sources,alt,onAction,actionLabel}:{sources:Array<string|undefined>;alt:string;onAction?:()=>void;actionLabel?:string}) {
  const uniqueSources=Array.from(new Set(sources.filter((source):source is string=>Boolean(source))));
  if(!uniqueSources.length) return null;
  const images=Array.from({length:3},(_,index)=>uniqueSources[index%uniqueSources.length]);
  const stackRef=useRef<HTMLDivElement>(null);
  const pointerFrame=useRef<number|undefined>(undefined);
  const rotationTimer=useRef<number|undefined>(undefined);
  const [rotation,setRotation]=useState(0);
  const [visible,setVisible]=useState(false);
  const [scrolling,setScrolling]=useState(false);
  function moveStack(event:ReactPointerEvent<HTMLDivElement>) {
    const stack=stackRef.current;
    if(!stack) return;
    const rect=stack.getBoundingClientRect();
    const offsetX=((event.clientX-rect.left)/rect.width-.5)*16;
    const offsetY=((event.clientY-rect.top)/rect.height-.5)*10;
    if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);
    pointerFrame.current=requestAnimationFrame(()=>{
      stack.style.setProperty('--photo-pointer-x',`${offsetX.toFixed(2)}px`);
      stack.style.setProperty('--photo-pointer-y',`${offsetY.toFixed(2)}px`);
    });
  }
  function resetStack() {
    if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);
    stackRef.current?.style.setProperty('--photo-pointer-x','0px');
    stackRef.current?.style.setProperty('--photo-pointer-y','0px');
  }
  function scrollPhotos() {
    if(scrolling) return;
    setScrolling(true);
    rotationTimer.current=window.setTimeout(()=>{
      setRotation(current=>(current+1)%images.length);
      setScrolling(false);
      rotationTimer.current=undefined;
    },900);
  }
  useEffect(()=>()=>{
    if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);
    if(rotationTimer.current!==undefined) window.clearTimeout(rotationTimer.current);
  },[]);
  useEffect(()=>{
    const stack=stackRef.current;
    if(!stack||!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{threshold:.18});
    observer.observe(stack);
    return ()=>observer.disconnect();
  },[]);
  const orderedImages=Array.from({length:3},(_,slot)=>images[(rotation+slot)%images.length]);
  return <div ref={stackRef} className={`public-photo-stack${visible?' public-photo-stack--active':''}${scrolling?' public-photo-stack--scrolling':''}`} role="group" aria-label={alt} onPointerMove={moveStack} onPointerLeave={resetStack}>
    {orderedImages.map((src,index)=><EditorialMedia key={`${src}-${rotation}-${index}`} className={`public-photo-stack-image public-photo-stack-image--${index}`} src={src} alt={index===0?alt:''} />)}
    <button className="public-photo-stack-trigger" type="button" onClick={scrollPhotos} aria-label="Desplazar las fotos"><span className="sr-only">Desplazar las fotos</span></button>
    {onAction&&<button className="public-photo-stack-action" type="button" onClick={event=>{event.stopPropagation();onAction();}}>{actionLabel}</button>}
  </div>;
}

function CustomEditorialCards({cards}:{cards?:EditorialCustomCard[]}) {
  if (!cards?.length) return null;
  return <section className="public-editorial-cards" aria-label="Fichas editoriales adicionales">{cards.map((card,index) => { const copy=<div className="public-copy"><ScrambleTitle as="h2" id={`editorial-card-${card.id}`}>{card.title}</ScrambleTitle>{card.text && <p>{card.text}</p>}</div>; const media=<figure className="public-media public-photo-frame"><PhotoStack sources={card.photos} alt={card.alt || card.title} />{card.photos.filter(Boolean).length > 1 && <figcaption>{card.photos.filter(Boolean).length} imágenes de la ficha</figcaption>}</figure>; return <article className={`public-editorial-card public-block public-split public-floating-section${index % 2 ? ' public-split--media-first' : ''}`} key={card.id} aria-labelledby={`editorial-card-${card.id}`}>{index % 2 ? <>{media}{copy}</> : <>{copy}{media}</>}</article>; })}</section>;
}

export function Landing({ data, user }: { data?: PublicData; user: User | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [videoOpen,setVideoOpen]=useState(false);
  const heroRef=useRef<HTMLElement>(null);
  const pointerFrame=useRef<number|undefined>(undefined);
  const access = user ? '/app' : '/acceso';
  const siteName = data?.site?.name ?? 'App-Gym';
  const editorial=data?.site?.editorial;
  const logo=editorial?.logo;
  const hero=editorial?.hero??publicEditorialFallbacks.hero;
  const training=editorial?.training??publicEditorialFallbacks.training;
  const personalTraining=editorial?.personalTraining??publicEditorialFallbacks.personalTraining;
  const weekPlan=editorial?.weekPlan??publicEditorialFallbacks.weekPlan;
  const space=editorial?.space??publicEditorialFallbacks.space;
  const spaceSecondary=editorial?.spaceSecondary??publicEditorialFallbacks.spaceSecondary;
  const spaceTertiary=editorial?.spaceTertiary??publicEditorialFallbacks.spaceTertiary;
  const coaching=editorial?.coaching??publicEditorialFallbacks.coaching;
  const coachingSecondary=editorial?.coachingSecondary??publicEditorialFallbacks.coachingSecondary;
  const coachingTertiary=editorial?.coachingTertiary??publicEditorialFallbacks.coachingTertiary;
  const pricing=editorial?.pricing??publicEditorialFallbacks.pricing;
  const pricingSecondary=editorial?.pricingSecondary??publicEditorialFallbacks.pricingSecondary;
  const pricingTertiary=editorial?.pricingTertiary??publicEditorialFallbacks.pricingTertiary;
  const video=editorial?.video??(data?.demo?'/media/gym-demo.mp4':undefined);
  const captions=editorial?.captions??(data?.demo?'/media/gym-demo.es.vtt':undefined);
  const videoPoster=training??personalTraining??weekPlan;
  const heroTitle=editorial?.heroTitle?.trim()||'Entrena a\ntu ritmo.';
  const heroText=editorial?.heroText?.trim()||'Un espacio para moverte, ganar fuerza y seguir tu progreso, con un equipo que te acompaña.';
  const trainingTitle=editorial?.trainingTitle?.trim()||'Sala de entrenamiento';
  const trainingText=editorial?.trainingText?.trim()||'Equipamiento para fuerza, movilidad y resistencia.';
  const personalTrainingTitle=editorial?.personalTrainingTitle?.trim()||'Entrenamiento personal';
  const personalTrainingText=editorial?.personalTrainingText?.trim()||'Reserva una sesión y adapta tu rutina con un entrenador.';
  const weekPlanTitle=editorial?.weekPlanTitle?.trim()||'Planifica tu semana';
  const weekPlanText=editorial?.weekPlanText?.trim()||'Consulta tus citas, tus rutinas y tus recetas en un mismo lugar.';
  const spaceTitle=editorial?.spaceTitle?.trim()||'Tu espacio para moverte.';
  const spaceText=editorial?.spaceText?.trim()||'Entrena por tu cuenta o reserva una sesión con un profesional. Desde tu cuenta puedes ver tu rutina, llevar un registro de tus entrenamientos y organizar tus próximas visitas.';
  const coachingTitle=editorial?.coachingTitle?.trim()||'El equipo que te acompaña.';
  const coachingText=editorial?.coachingText?.trim()||'Elige quién te guía y encuentra una hora que encaje contigo.';
  const pricingTitle=editorial?.pricingTitle?.trim()||'Cuotas del gimnasio.';
  const pricingText=editorial?.pricingText?.trim()||'Consulta los planes en vigor y gestiona tu cuota desde tu cuenta.';
  function moveHeroSpotlight(event:ReactPointerEvent<HTMLElement>) {
    if(event.pointerType==='touch'||!heroRef.current) return;
    const hero=heroRef.current;
    const rect=hero.getBoundingClientRect();
    const shiftX=event.clientX-(rect.left+rect.width*.7);
    const shiftY=event.clientY-(rect.top+rect.height*.34);
    if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);
    pointerFrame.current=requestAnimationFrame(()=>{
      hero.style.setProperty('--spotlight-shift-x',`${Math.max(-180,Math.min(180,shiftX))}px`);
      hero.style.setProperty('--spotlight-shift-y',`${Math.max(-120,Math.min(120,shiftY))}px`);
    });
  }
  function resetHeroSpotlight() {
    if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);
    if(heroRef.current) {
      heroRef.current.style.setProperty('--spotlight-shift-x','0px');
      heroRef.current.style.setProperty('--spotlight-shift-y','0px');
    }
  }
  useEffect(()=>()=>{if(pointerFrame.current!==undefined) cancelAnimationFrame(pointerFrame.current);},[]);
  return (
    <div className="public-page">
      <header className="public-header">
        <div className="public-header-inner">
          <Brand logo={logo} />
          <button type="button" className="icon-button public-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} aria-controls="public-nav">{menuOpen ? <X size={25} /> : <Menu size={25} />}</button>
          <nav className={`public-nav${menuOpen ? ' public-nav--open' : ''}`} id="public-nav" aria-label="Navegación principal" onClick={() => setMenuOpen(false)}>
            <a href="#entrenadores">Entrenadores</a><a href="#tarifas">Tarifas</a><a href="#ubicacion">Ubicación</a>
          </nav>
          <a className="button button--primary header-access" href={access}>{user ? 'Mi panel' : 'Mi cuenta'}<ArrowRight size={17} aria-hidden="true" /></a>
        </div>
      </header>
      <main id="contenido">
        <section ref={heroRef} className="hero" aria-labelledby="hero-title" onPointerMove={moveHeroSpotlight} onPointerLeave={resetHeroSpotlight}>
          {hero && <EditorialMedia className="hero-image" src={hero} alt="" loading="eager" fetchPriority="high" />}
          <span className="hero-spotlight" aria-hidden="true" />
          <div className="hero-inner wrap">
            <div className="hero-content">
              <p className="hero-location"><MapPin size={16} aria-hidden="true" />{siteName}</p>
              <ScrambleTitle as="h1" id="hero-title" className="preserve-lines">{heroTitle}</ScrambleTitle>
              <p>{heroText}</p>
              <div className="actions"><a className="button button--lime" href={user ? '/app/reservas' : '/acceso'}>Reserva un entrenamiento<ArrowRight size={17} aria-hidden="true" /></a><a className="button button--glass" href="#el-centro">Conoce el gimnasio<ArrowDown size={16} aria-hidden="true" /></a></div>
            </div>
            {data?.demo && <small className="hero-caption">Imagen de demostración generada con IA</small>}
          </div>
        </section>
        <div className="wrap">
          <HomeStories user={user} exampleImage={personalTraining} />
          <section className="public-overview" aria-label="Servicios principales">
            <div>{training?<div className="public-overview-media-frame"><EditorialMedia className="public-overview-media" src={training} alt={editorial?.trainingAlt??trainingTitle}/></div>:<Dumbbell size={23} aria-hidden="true" />}<WaveTitle>{trainingTitle}</WaveTitle><p>{trainingText}</p></div>
            <div>{personalTraining?<div className="public-overview-media-frame"><EditorialMedia className="public-overview-media" src={personalTraining} alt={editorial?.personalTrainingAlt??personalTrainingTitle}/></div>:<UsersRound size={23} aria-hidden="true" />}<WaveTitle>{personalTrainingTitle}</WaveTitle><p>{personalTrainingText}</p></div>
            <div>{weekPlan?<div className="public-overview-media-frame"><EditorialMedia className="public-overview-media" src={weekPlan} alt={editorial?.weekPlanAlt??weekPlanTitle}/></div>:<CalendarDays size={23} aria-hidden="true" />}<WaveTitle>{weekPlanTitle}</WaveTitle><p>{weekPlanText}</p></div>
          </section>
          <section className="public-block public-split public-floating-section" id="el-centro">
            <div className="public-copy"><ScrambleTitle as="h2">{spaceTitle}</ScrambleTitle><p>{spaceText}</p></div>
            <figure className="public-media public-photo-frame"><PhotoStack sources={[space,spaceSecondary,spaceTertiary]} alt={editorial?.spaceAlt??editorial?.trainingAlt??'Sala de entrenamiento de demostración con bancos y equipo de fuerza'} />{data?.demo&&<figcaption>Imagen de demostración generada con IA</figcaption>}</figure>
          </section>
          <section className="public-block public-split public-split--media-first public-floating-section" id="entrenadores">
            <figure className="public-media public-photo-frame"><PhotoStack sources={[coaching,coachingSecondary,coachingTertiary]} alt={editorial?.coachingAlt??"Escena de demostración de una sesión de entrenamiento guiado"} />{data?.demo&&<figcaption>Imagen de demostración generada con IA</figcaption>}</figure>
            <div className="public-copy"><ScrambleTitle as="h2">{coachingTitle}</ScrambleTitle><p>{coachingText}</p>{data?.trainers.length ? <ul className="public-trainers plain-list">{data.trainers.map(trainer => <li key={trainer.id}><strong>{trainer.name}</strong><span>{trainer.specialty}</span></li>)}</ul> : <p>No hay entrenadores registrados en este momento.</p>}</div>
          </section>
          <CustomEditorialCards cards={editorial?.customCards} />
          {video && videoPoster && <section className="public-block public-split public-floating-section" aria-labelledby="video-title"><div className="public-copy"><ScrambleTitle as="h2" id="video-title">{editorial?.videoTitle?.trim()||'Un vistazo al centro.'}</ScrambleTitle><p>{editorial?.videoText?.trim()||'Conoce los espacios de entrenamiento en vídeo.'}</p><details><summary>Leer la descripción del vídeo</summary><p>{editorial?.transcript??"El vídeo recorre una sala de gimnasio de demostración y muestra material de fuerza, el espacio de entrenamiento y una sesión guiada."}</p></details></div><figure className="public-media public-film-frame">{videoOpen?<video className="public-photo-stack-video" controls playsInline preload="none" poster={videoPoster} aria-label={editorial?.videoAlt??'Recorrido por el gimnasio'}><source src={video} type={video.endsWith('.webm')?'video/webm':'video/mp4'} />{captions&&<track default kind="captions" src={captions} srcLang="es" label="Español" />}Tu navegador no puede reproducir el vídeo. Puedes leer su descripción al lado.</video>:<div className="public-film-preview"><span className="public-film-strip public-film-strip--top" aria-hidden="true" /><img className="public-film-preview-image" src={videoPoster} alt={editorial?.videoAlt??'Recorrido visual por el gimnasio'} loading="lazy" /><span className="public-film-strip public-film-strip--bottom" aria-hidden="true" /><button className="public-film-preview-action" type="button" onClick={()=>setVideoOpen(true)}>Abrir vídeo del gimnasio</button></div>}{data?.demo&&<figcaption>Vídeo de demostración con imágenes generadas con IA</figcaption>}</figure></section>}
          <section className="public-block public-floating-section" id="tarifas"><div className="public-copy"><ScrambleTitle as="h2">{pricingTitle}</ScrambleTitle><p>{pricingText}</p></div>{pricing&&<figure className="public-photo-frame public-photo-frame--pricing"><PhotoStack sources={[pricing,pricingSecondary,pricingTertiary]} alt={editorial?.pricingAlt??pricingTitle} /></figure>} {data?.plans.length ? <div className="public-rates">{data.plans.map(plan => <article key={plan.id}><h3>{plan.name}</h3><p><strong>{formatMoney(plan.amount, plan.currency)}</strong> {intervalLabel(plan.interval)}</p><TextLink href={user ? '/app/cuotas' : '/acceso'}>Ver opción</TextLink></article>)}</div> : <p>Consulta con el centro las cuotas disponibles.</p>}</section>
          <section className="visit public-block" id="ubicacion"><div className="public-copy"><ScrambleTitle as="h2">Ven a conocernos.</ScrambleTitle><p>Consulta la dirección y el horario de {siteName} antes de tu visita.</p></div><div><div className="visit-item"><MapPin size={21} aria-hidden="true" /><div><h3>Dirección</h3><p>{data?.site?.address || 'Dirección por confirmar.'}</p></div></div><div className="visit-item"><Clock3 size={21} aria-hidden="true" /><div><h3>Horario</h3><Hours hours={data?.site?.openingHours} /></div></div></div></section>
        </div>
      </main>
      <Footer demo={data?.demo} logo={logo} />
    </div>
  );
}

export function intervalLabel(interval: string) {
  return ({ month: 'al mes', year: 'al año', week: 'a la semana', one_time: 'pago único', once: 'pago único' } as Record<string, string>)[interval] ?? interval;
}

function Footer({ demo,logo }: { demo?: boolean;logo?: string }) {
  return <footer className="public-footer"><div className="wrap"><Brand inverse logo={logo} /><div><a href="/#ubicacion">Visítanos</a><a href="/privacidad">Privacidad</a>{demo && <span>Centro y datos ficticios de demostración</span>}</div></div></footer>;
}

export function Privacy() {
  return <div className="public-page privacy-page"><header className="public-header"><div className="public-header-inner"><Brand /><TextLink back href="/">Volver al inicio</TextLink></div></header><main className="wrap public-block"><div className="public-copy"><WaveTitle as="h1">Privacidad en App-Gym</WaveTitle><p>App-Gym usa tus datos de cuenta para darte acceso a los servicios del centro. En tu cuenta puedes gestionar tus avisos y el seguimiento de tus medidas, descargar tus datos o solicitar una rectificación o un borrado.</p></div><section><WaveTitle>Tu actividad y tus medidas</WaveTitle><p>El registro no solicita medidas personales. Si quieres consultar tu progreso, puedes activar voluntariamente el seguimiento y añadir, corregir o borrar tus medidas desde tu cuenta.</p></section><section><WaveTitle>Historias del centro</WaveTitle><p>Las historias se comparten con cuentas autorizadas de la sede. Puedes eliminar tu contenido o reportar una publicación.</p></section><section><WaveTitle>Pagos y solicitudes</WaveTitle><p>El proveedor de pagos gestiona tus datos de tarjeta. El centro conserva los registros de facturación durante el plazo que le corresponda. Usa los ajustes de tu cuenta para gestionar tus solicitudes de privacidad.</p><TextLink href="/app/ajustes">Abrir ajustes de privacidad</TextLink></section></main><Footer /></div>;
}

type AccessMode = 'login' | 'signup' | 'reset';

export function Access({ demo, logo, accessImage, onSession, initialMessage }: { demo?: boolean; logo?: string; accessImage?: string; onSession: () => Promise<boolean>; initialMessage?: string }) {
  const [mode, setMode] = useState<AccessMode>('login');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(initialMessage ?? '');

  function choose(next: AccessMode) {
    setMode(next);
    setError('');
    setResult('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(mode);
    setResult('');
    setError('');
    try {
      const email = String(form.get('email')).trim();
      if (mode === 'reset') {
        await write('/auth/recover', { email });
        setResult('Si tu correo está registrado, recibirás un enlace para recuperar la cuenta.');
      } else {
        const password = String(form.get('password'));
        const signup = mode === 'signup' ? { email, password, name: String(form.get('name')).trim() } : { email, password };
        await write(`/auth/${mode}`, signup);
        if (!(await onSession()) && mode === 'signup') setResult('La cuenta se creó, pero no se pudo abrir la sesión. Inténtalo de nuevo.');
      }
    } catch (issue) { setError(messageOf(issue)); }
    finally { setBusy(''); }
  }

  async function enterDemo(role: Role) {
    setBusy(role);
    setResult('');
    setError('');
    try {
      await write('/auth/demo', { role });
      if (!(await onSession())) setError('La sesión de demostración no está disponible.');
    } catch (issue) { setError(messageOf(issue)); }
    finally { setBusy(''); }
  }

  return (
    <main className={`access-page access-page--${mode}`} id="contenido">
      <aside className="access-image" aria-hidden="true">{(accessImage || demo) && <img src={accessImage ?? '/media/gym-coaching.webp'} width="1536" height="1024" alt="" />}</aside>
      <div className="access-main"><div className={`access-inner access-inner--${mode}`}><Brand logo={logo} /><TextLink back href="/" pressFeedback>Volver al gimnasio</TextLink>
        <WaveTitle as="h1">{mode === 'signup' ? 'Crea tu cuenta' : mode === 'reset' ? 'Recupera tu cuenta' : 'Accede a tu cuenta'}</WaveTitle>
        <p>{mode === 'signup' ? 'Reserva entrenamientos y sigue tu progreso desde App-Gym.' : mode === 'reset' ? 'Introduce el correo de tu cuenta para recibir un enlace.' : 'Tus rutinas, reservas y avisos en un mismo lugar.'}</p>
        <form className="form" key={mode} autoComplete="off" onSubmit={submit}>
          {mode === 'signup' && <label>Nombre<input name="name" autoComplete="name" required maxLength={80} /></label>}
          <label>Correo electrónico<input name="email" type="email" autoComplete={mode === 'login' ? 'off' : 'email'} spellCheck={false} required maxLength={254} aria-describedby={error ? 'access-error' : undefined} /></label>
          {mode !== 'reset' && <label>Contraseña<PasswordInput name="password" autoComplete="new-password" required minLength={mode === 'signup' ? 12 : undefined} maxLength={128} aria-describedby={error ? 'access-error' : undefined} /></label>}
          {mode === 'signup' && <p className="fine-print">Consulta cómo tratamos tus datos en la <a href="/privacidad">información de privacidad</a>.</p>}
          {error && <div id="access-error"><Feedback text={error} error /></div>}<Feedback text={result} />
          <button className={`button ${mode === 'login' ? 'button--lime' : 'button--primary'}`} disabled={!!busy}>{busy === mode ? 'Enviando…' : mode === 'signup' ? 'Crear cuenta' : mode === 'reset' ? 'Enviar enlace' : 'Acceder'}</button>
        </form>
        <div className="access-links">{mode === 'login' ? <><button type="button" className="link-button" onClick={() => choose('signup')}>Crear una cuenta</button><button type="button" className="link-button" onClick={() => choose('reset')}>He olvidado mi contraseña</button></> : <button type="button" className="link-button" onClick={() => choose('login')}>Volver al acceso</button>}</div>
        {demo && <section className="demo-login" aria-labelledby="demo-title"><WaveTitle id="demo-title">Acceso de demostración</WaveTitle><p>Prueba el panel de cada rol con datos ficticios.</p><div className="demo-roles">{roles.map(role => <button key={role} type="button" className={`button button--outline${busy === role ? ' demo-role--active' : ''}`} aria-pressed={busy === role} onClick={() => void enterDemo(role)} disabled={!!busy}>{busy === role ? 'Accediendo…' : role}</button>)}</div></section>}
      </div></div>
    </main>
  );
}

