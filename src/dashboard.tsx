import {Activity,ArrowRight,Bell,BookOpenCheck,CalendarDays,Camera,ChevronDown,ChevronUp,CreditCard,Dumbbell,Home,LogOut,Menu,QrCode,ScanLine,Settings,Shield,UsersRound,Utensils,X} from 'lucide-react';
import {lazy,memo,Suspense,type ChangeEvent,type FormEvent,useCallback,useEffect,useRef,useState} from 'react';
import {useAction,type Refresh} from './actions';
import {api,formatDate,formatMoney,messageOf,write} from './api';
import {Bookings,BookingSummary,PendingBookingActions,bookingStatusText} from './bookings';
import {Notices,Stories} from './community';
import {intervalLabel} from './public';
import {ProgressView,RoutineEditor,Training,TrainingHistoryList} from './training';
import {EditorialMediaEditor} from './site-editorial';
import {AnalysisPanel} from './analysis';
import {FitnessLibrary,FitnessPlanSummary} from './fitness-library';
import type {DashboardData,Preferences,Role,ThemeId,User} from './types';
import {applyAppTheme} from './theme';
import {Brand,Empty,Feedback,Loading,Panel,ScrollToTop,StyledSelect,UserAvatar,WaveTitle} from './ui';

/* Las secciones que no se ven al abrir el panel se descargan al entrar en ellas,
   de modo que el chunk principal arranca más ligero y cada pantalla paga solo
   la parte que necesita. */
const AccessControl=lazy(async()=>({default:(await import('./access-control')).AccessControl}));
const MemberQRCode=lazy(async()=>({default:(await import('./member-qr-code')).MemberQRCode}));
const SuperadminAgenda=lazy(async()=>({default:(await import('./superadmin-agenda')).SuperadminAgenda}));
const FitnessNutritionLibrary=lazy(async()=>({default:(await import('./fitness-nutrition-library')).FitnessNutritionLibrary}));
const Nutrition=lazy(async()=>({default:(await import('./nutrition')).Nutrition}));
const ExerciseCatalog=lazy(async()=>({default:(await import('./exercise-catalog')).ExerciseCatalog}));
const SuperadminNutrition=lazy(async()=>({default:(await import('./superadmin-content')).SuperadminNutrition}));
const SuperadminRoutines=lazy(async()=>({default:(await import('./superadmin-content')).SuperadminRoutines}));

const entries={
  inicio:{name:'Inicio',icon:Home},
  reservas:{name:'Reservas',icon:CalendarDays},
  agenda:{name:'Agenda',icon:CalendarDays},
  rutina:{name:'Mis Rutinas',icon:Dumbbell},
  rutinas:{name:'Rutinas',icon:Dumbbell},
  nutricion:{name:'Nutrición',icon:Utensils},
  progreso:{name:'Progreso',icon:Activity},
  historias:{name:'Historias',icon:Camera},
  cuotas:{name:'Cuotas',icon:CreditCard},
  qr:{name:'QR',icon:QrCode},
  acceso:{name:'Control de acceso',icon:ScanLine},
  socios:{name:'Socios',icon:UsersRound},
  avisos:{name:'Avisos',icon:Bell},
  sede:{name:'Sede y permisos',icon:Shield},
  ajustes:{name:'Ajustes',icon:Settings},
  biblioteca:{name:'Biblioteca Fitness',icon:BookOpenCheck},
  'biblioteca-nutricion':{name:'Nutrición Fitness',icon:Utensils},
};
type Section=keyof typeof entries;
function entryName(key:Section,role:Role) {
  if(role==='Usuario'&&key==='nutricion') return 'Mi Nutrición';
  if(role==='Usuario'&&key==='progreso') return 'Mis Progresos';
  return entries[key].name;
}
const links:Record<Role,Section[]>={
  Usuario:['inicio','reservas','rutina','biblioteca','biblioteca-nutricion','nutricion','progreso','cuotas','avisos','qr','ajustes'],
  Entrenador:['inicio','agenda','biblioteca','biblioteca-nutricion','rutinas','socios','avisos','qr','ajustes'],
  Administrativo:['inicio','agenda','biblioteca','biblioteca-nutricion','socios','cuotas','acceso','avisos','qr','ajustes'],
  Superadmin:['inicio','sede','socios','agenda','biblioteca','biblioteca-nutricion','rutinas','nutricion','cuotas','acceso','avisos','qr','ajustes'],
};
const quickLinks:Record<Role,Section[]>={
  Usuario:['inicio','reservas','rutina','nutricion'],
  Entrenador:['inicio','agenda','rutinas','socios'],
  Administrativo:['inicio','agenda','socios','acceso'],
  Superadmin:['inicio','sede','socios','acceso'],
};
const names:Record<Role,string>={Usuario:'Mi espacio',Entrenador:'Panel de entrenador',Administrativo:'Panel administrativo',Superadmin:'Panel de superadmin'};
type Props={user:User;location:string;onLogout:()=>Promise<void>;onSessionExpired:()=>void;online:boolean};

type DashContentProps={
  data:DashboardData|undefined;
  user:User;
  section:Section;
  title:string;
  issue:string;
  refresh:Refresh;
  location:string;
  libraryBundleId?:string;
  routineFitnessBundleId?:string;
  avatarUrl?:string;
  updateAvatar:(url?:string)=>void;
  onLogout:()=>Promise<void>;
  onSessionExpired:()=>void;
};

/**
 * El contenido del panel queda aislado con memo para que los cambios de estado
 * del armazón (barra lateral al pasar el ratón, menú inferior, aviso de sesión)
 * no obliguen a volver a renderizar todas las secciones de la pantalla.
 */
const DashContent=memo(function DashContent({data,user,section,title,issue,refresh,location,libraryBundleId,routineFitnessBundleId,avatarUrl,updateAvatar,onLogout,onSessionExpired}:DashContentProps) {
  return <main className="dash-content" id="panel-contenido">
    <header className="section-title"><div><p>{names[user.role]}</p><WaveTitle as="h1" tabIndex={-1}>{title}</WaveTitle></div>{section==='inicio'&&<span className="section-date"><CalendarDays size={17} aria-hidden="true"/>{formatDate(new Date().toISOString(),data?.site.timezone)}</span>}</header>
    {issue&&<Feedback text={issue} error/>}
    {!data&&(!issue?<Loading label="Consultando tu panel…"/>:<button className="button button--outline" onClick={()=>void refresh()}>Volver a consultar</button>)}
    <Suspense fallback={<Loading label="Cargando la sección…"/>}>
      {data&&section==='inicio'&&<Overview data={data} user={user} refresh={refresh}/>}
      {data&&section==='agenda'&&user.role==='Superadmin'&&<SuperadminAgenda site={data.site}/>}
      {data&&((section==='agenda'&&user.role!=='Superadmin')||section==='reservas')&&<Bookings data={data} user={user} refresh={refresh}/>}
      {data&&section==='rutina'&&<Training data={data} refresh={refresh}/>}
      {data&&section==='rutinas'&&(user.role==='Superadmin'?<SuperadminRoutines data={data}/>:<div className="page-stack"><RoutineEditor data={data} refresh={refresh} fitnessBundleId={routineFitnessBundleId}/><ExerciseCatalog/></div>)}
      {data&&section==='biblioteca'&&<FitnessLibrary data={data} user={user} refresh={refresh} bundleId={libraryBundleId} onSessionExpired={onSessionExpired}/>}
      {data&&section==='biblioteca-nutricion'&&<FitnessNutritionLibrary user={user} site={data.site} refresh={refresh}/>}
      {data&&section==='nutricion'&&(user.role==='Superadmin'?<SuperadminNutrition data={data}/>:<Nutrition data={data} refresh={refresh}/>)}
      {data&&section==='progreso'&&<ProgressView data={data} refresh={refresh}/>}
      {data&&section==='qr'&&<MemberQRCode user={user}/>}
      {data&&section==='acceso'&&(user.role==='Administrativo'||user.role==='Superadmin')&&<AccessControl user={user} />}
      {data&&section==='historias'&&<Stories data={data} user={user} refresh={refresh}/>}
      {data&&section==='avisos'&&<Notices data={data} user={user} refresh={refresh}/>}
      {data&&section==='cuotas'&&<Billing data={data} user={user} location={location} refresh={refresh}/>}
      {data&&section==='socios'&&<Members data={data} user={user} refresh={refresh}/>}
      {data&&section==='sede'&&<SiteSettings data={data} user={user} refresh={refresh}/>}
      {data&&section==='ajustes'&&<Account user={user} avatarUrl={avatarUrl} onAvatarChange={updateAvatar} onLogout={onLogout}/>}
    </Suspense>
  </main>;
});
const statusLabel=(value:string)=>({active:'Activa',canceled:'Cancelada',trialing:'En prueba',past_due:'Pago pendiente',paid:'Pagado',pending:'En verificación',failed:'Fallido',refunded:'Reembolsado',partially_refunded:'Reembolso parcial',disputed:'En disputa',open:'Pendiente',void:'Anulada',uncollectible:'Incobrable',draft:'Borrador'}[value]??value);

export function Dashboard({user,location,onLogout,onSessionExpired,online}:Props) {
  const part=(location.split('?')[0].split('/')[2]||'inicio') as Section;
  const section=links[user.role].includes(part)?part:'inicio';
  const libraryBundleId=section==='biblioteca'?location.split('?')[0].split('/')[3]:undefined;
  const routineFitnessBundleId=section==='rutinas'?new URLSearchParams(location.split('?')[1]??'').get('fitnessBundle')??undefined:undefined;
  const [data,setData]=useState<DashboardData>();
  const [avatarUrl,setAvatarUrl]=useState(user.avatarUrl);
  const [issue,setIssue]=useState('');
  const [expanded,setExpanded]=useState(false);
  const [moreExpanded,setMoreExpanded]=useState(false);
  const [sidebarCollapsed,setSidebarCollapsed]=useState(true);
  const [loggingOut,setLoggingOut]=useState(false);
  const dashboardMainRef=useRef<HTMLDivElement>(null);
  const unread=(data?.notices.filter(notice=>!notice.read).length??0)+(data?.messagesUnread??0);
  const hasUnreadNotices=Boolean(data?.notices.some(notice=>!notice.read));
  const appointmentAlert=(user.role==='Usuario'||user.role==='Entrenador')&&Boolean(data?.notices.some(notice=>!notice.read&&notice.bookingId));
  const updateAvatar=useCallback((url?:string)=>{
    setAvatarUrl(url);
    setData(current=>current?{
      ...current,
      trainers:current.trainers.map(item=>item.id===user.id?{...item,avatarUrl:url}:item),
      members:current.members.map(item=>item.id===user.id?{...item,avatarUrl:url}:item),
      users:current.users?.map(item=>item.id===user.id?{...item,avatarUrl:url}:item),
      bookings:current.bookings.map(item=>({...item,...(item.memberId===user.id?{memberAvatarUrl:url}:{}),...(item.trainerId===user.id?{trainerAvatarUrl:url}:{})})),
    }:current);
  },[user.id]);
  const loadedAt=useRef(0);
  const refresh=useCallback(async()=>{
    try {
      setData(await api<DashboardData>('/dashboard'));
      loadedAt.current=Date.now();
      setIssue('');
    } catch(error) {
      if((error as {status?:number}).status===401) onSessionExpired();
      else setIssue(messageOf(error));
    }
  },[onSessionExpired]);
  /* El payload de /dashboard es el mismo para todas las secciones: cambiar de
     pantalla no debe volver a pedirlo. Solo se repite la consulta si aún no hay
     datos o si los que hay superan un minuto de antigüedad. */
  useEffect(()=>{
    if(!online) return;
    if(!loadedAt.current||Date.now()-loadedAt.current>60_000) void refresh();
  },[online,refresh,location]);
  useEffect(()=>{
    if(!expanded) return;
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape') setExpanded(false);};
    const previousOverflow=document.body.style.overflow;
    document.addEventListener('keydown',closeOnEscape);
    document.body.style.overflow='hidden';
    return ()=>{document.removeEventListener('keydown',closeOnEscape);document.body.style.overflow=previousOverflow;};
  },[expanded]);
  const nav=(keys:Section[])=>keys.map(key=>{
    const Icon=entries[key].icon;
    const href=key==='inicio'?'/app':`/app/${key}`;
    const alert=key==='avisos'&&unread>0;
    return <a key={key} className={alert?'nav-link--alert':undefined} href={href} aria-label={entryName(key,user.role)} aria-current={section===key?'page':undefined} onClick={()=>{setExpanded(false);setMoreExpanded(false);}}><Icon className={alert?'nav-icon--alert':undefined} size={20} aria-hidden="true"/><span>{entryName(key,user.role)}</span>{alert&&<b className="nav-alert-count" aria-label={`${unread} sin leer`}>{unread}</b>}</a>;
  });
  const title=section==='inicio'?(`Hola, ${user.name.split(' ')[0]}.`):entryName(section,user.role);
  const quick=quickLinks[user.role];
  const moreLinks=links[user.role].filter(key=>!quick.includes(key));
  const expandSidebar=()=>{if(window.matchMedia('(min-width: 721px)').matches) setSidebarCollapsed(false);};
  const collapseSidebar=()=>{if(window.matchMedia('(min-width: 721px)').matches) setSidebarCollapsed(true);};
  async function handleLogout() {
    setLoggingOut(true);
    try {
      await new Promise(resolve => window.setTimeout(resolve, 180));
      await onLogout();
    }
    finally { setLoggingOut(false); }
  }
  return <div className={`dashboard wave-surface${sidebarCollapsed?' dashboard--sidebar-collapsed':''}${moreExpanded?' dashboard--more-open':''}`}>
    <aside className={`sidebar${expanded?' sidebar--open':''}${sidebarCollapsed?' sidebar--collapsed':''}`} id="panel-nav" onMouseEnter={expandSidebar} onMouseLeave={collapseSidebar} onFocusCapture={expandSidebar} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null)) collapseSidebar();}}>
      <Brand inverse logo={data?.site.editorial?.logo}/><p className="sidebar-context">{names[user.role]}</p>
      <nav aria-label="Navegación del panel">{nav(links[user.role])}</nav>
      <div className="sidebar-end"><UserAvatar name={user.name} url={avatarUrl} /><div><strong>{user.name}</strong><small>{user.role}</small></div><button className={`icon-button${loggingOut?' sidebar-logout--active':''}`} aria-label="Cerrar sesión" aria-busy={loggingOut} disabled={loggingOut} onClick={()=>void handleLogout()}><LogOut size={18}/></button></div>
    </aside>
    {expanded&&<button className="sidebar-backdrop" type="button" aria-label="Cerrar menú" onClick={()=>setExpanded(false)} />}
    <div ref={dashboardMainRef} className="dashboard-main">
      <header className="dash-top"><div><button className="icon-button mobile-nav-toggle" aria-label={expanded?'Cerrar menú':'Abrir menú'} aria-expanded={expanded} aria-controls="panel-nav" onClick={()=>setExpanded(!expanded)}>{expanded?<X size={21}/>:<Menu size={21}/>}</button><span>{user.siteName}</span></div><div><a className={`icon-button notice-bell${hasUnreadNotices?' notice-bell--alert':''}${appointmentAlert?' notice-bell--appointment':''}`} href="/app/avisos" aria-label="Abrir avisos" title={appointmentAlert?'Tienes un aviso de cita pendiente':hasUnreadNotices?'Tienes avisos pendientes':'Abrir avisos'}><Bell size={20}/>{hasUnreadNotices&&<span className="sr-only">Tienes avisos pendientes{appointmentAlert?' y uno de cita':''}</span>}</a></div></header>
      <DashContent data={data} user={user} section={section} title={title} issue={issue} refresh={refresh} location={location} libraryBundleId={libraryBundleId} routineFitnessBundleId={routineFitnessBundleId} avatarUrl={avatarUrl} updateAvatar={updateAvatar} onLogout={onLogout} onSessionExpired={onSessionExpired}/>
      {section!=='avisos'&&<ScrollToTop scrollContainerRef={dashboardMainRef}/>}
    </div>
    <div className={`bottom-nav-dock${moreExpanded?' bottom-nav-dock--expanded':''}`}>
      <nav className="bottom-nav" aria-label="Navegación rápida">{nav(quick)}<button type="button" className={`bottom-nav-more${moreExpanded?' bottom-nav-more--open':''}`} onClick={()=>setMoreExpanded(!moreExpanded)} aria-expanded={moreExpanded} aria-pressed={moreExpanded} aria-controls="panel-more-nav">{moreExpanded?<ChevronDown size={20}/>:<ChevronUp size={20}/>}<span>{moreExpanded?'Menos':'Más'}</span></button></nav>
      {moreExpanded&&<nav id="panel-more-nav" className="bottom-nav bottom-nav--more" aria-label="Más opciones">{nav(moreLinks)}</nav>}
    </div>
  </div>;
}

function Overview({data,user,refresh}:{data:DashboardData;user:User;refresh:Refresh}) {
  const member=user.role==='Usuario';
  const trainer=user.role==='Entrenador';
  const staff=user.role==='Administrativo'||user.role==='Superadmin';
  const hasUnreadNotices=data.notices.some(notice=>!notice.read);
  const pendingAppointmentCount=member
    ? data.bookings.filter(booking=>booking.status==='pending_member').length
    : trainer
      ? data.bookings.filter(booking=>booking.status==='pending_trainer').length
      : 0;
  const recentAppointmentNotice=!member&&data.notices[0]?.bookingId;
  const next=data.bookings.filter(item=>item.status!=='cancelled'&&Date.parse(item.start)>Date.now()).sort((a,b)=>a.start.localeCompare(b.start))[0];
  const recipe=data.recipes[0];
  const {busy,error:bookingError,message:bookingMessage,run}=useAction(refresh);
  const pendingFees=data.invoices?.filter(invoice=>invoice.status==='open'&&invoice.amount>invoice.paid).length??0;
  const feeStatus=pendingFees===1?'1 cuota pendiente':pendingFees>1?`${pendingFees} cuotas pendientes`:data.membership?statusLabel(data.membership.status):'Sin cuota';
  const cards=member?[['Entrenamientos registrados',String(data.sessions.length)],['Próximas citas',String(data.bookings.filter(item=>item.status!=='cancelled'&&Date.parse(item.start)>Date.now()).length)],['Cuota pendiente',feeStatus]]:
    trainer?[['Socios asignados',String(data.members.length)],['Citas confirmadas',String(data.metrics.bookings)],['Avisos sin leer',String(data.notices.filter(notice=>!notice.read).length)]]:
    [['Socios activos',String(data.metrics.members)],['Citas confirmadas',String(data.metrics.bookings)],['Ingresos registrados',formatMoney(data.metrics.income,data.site.currency)],['Por cobrar',formatMoney(data.metrics.pending,data.site.currency)]];
  async function confirmNext() {
    if(next) await run('confirm',()=>write(`/bookings/${next.id}/confirmation`,undefined,'PATCH'),'Cita confirmada.');
  }
  async function cancelNext() {
    if(next) await run('cancel',()=>write(`/bookings/${next.id}`,undefined,'DELETE'),'Solicitud de cita cancelada.');
  }
  return <div className="page-stack">
    <div className="dash-feature wave-item">
      <div><p>{member?'Tu entrenamiento':trainer?'Entrenamiento personal':'Operación de la sede'}</p><WaveTitle>{member?data.routine?.title??'Tu rutina aparecerá aquí':trainer?'Organiza tu agenda':'Actividad de tu gimnasio'}</WaveTitle><p>{member&&data.routine?`${data.routine.level} · ${data.routine.items.length} ejercicios`:trainer?'Gestiona tus franjas y revisa las citas de hoy.':'Consulta la actividad y los cobros registrados en esta sede.'}</p><a className="button button--lime" href={member?'/app/rutina':trainer?'/app/agenda':'/app/agenda'}>{member?'Ver mi rutina':trainer?'Abrir agenda':'Consultar agenda'}<ArrowRight size={17} aria-hidden="true"/></a></div>
      <Dumbbell size={130} aria-hidden="true"/>
    </div>
    {member&&<div className="overview-stories"><Stories data={data} user={user} refresh={refresh} publishable={false} bare/></div>}
    {member&&<FitnessPlanSummary/>}
    <div className="metric-row wave-grid" aria-label="Resumen acumulado de esta sede">{cards.map(([label,value])=><div className="wave-item" key={label}><div>{label}</div><strong>{value}</strong></div>)}</div>
    {member&&data.sessions.length>0&&<Panel title="Entrenamientos realizados" action={<Dumbbell size={20} aria-hidden="true" />}><TrainingHistoryList sessions={data.sessions} zone={data.site.timezone}/></Panel>}
    <div className="dash-split">
      {staff?<Panel title="Cuotas" interactiveHref="/app/cuotas" interactiveLabel="Consultar cuotas" action={<CreditCard size={20} aria-hidden="true"/>}><div className="overview-fee-summary"><strong>{formatMoney(data.metrics.pending,data.site.currency)}</strong><span>Importe pendiente de cobro</span><small>{data.invoices?.filter(invoice=>invoice.status==='open'&&invoice.amount>invoice.paid).length??0} cuotas con saldo pendiente</small></div></Panel>:<Panel title={member?'Próxima cita':'Siguiente cita de agenda'} interactiveHref={member?'/app/reservas':'/app/agenda'} interactiveLabel={member?'Abrir mis reservas':'Consultar agenda'} action={<CalendarDays size={20} aria-hidden="true"/>}>{next?<><BookingSummary booking={next} zone={data.site.timezone} showMember={!member}/><div className="booking-next-status"><span className={`pill ${next.status!=='confirmed'?'pill--neutral':''}`}>{bookingStatusText(next,user)}</span>{(next.status==='pending_trainer'||next.status==='pending_member')&&<PendingBookingActions booking={next} user={user} busy={!!busy} onConfirm={()=>void confirmNext()} onCancel={()=>void cancelNext()}/>}<Feedback text={bookingMessage}/><Feedback text={bookingError} error/></div></>:<Empty>No hay citas próximas.</Empty>}</Panel>}
      <Panel title={member?'Plan de comida':'Avisos recientes'} interactiveHref={member?'/app/nutricion':'/app/avisos'} interactiveLabel={member?'Explorar nutrición':'Abrir avisos'} action={member?<Utensils size={20} aria-hidden="true"/>:<span className={`notice-card-icon${hasUnreadNotices?' notice-card-icon--appointment':''}`}><Bell size={20} aria-hidden="true" />{hasUnreadNotices&&<span className="sr-only">Aviso pendiente</span>}</span>}>{member?(recipe?<div className="mini-recipe">{recipe.image&&<img src={recipe.image} alt="" width="68" height="56"/>}<strong>{recipe.title}</strong></div>:<Empty>No hay recetas publicadas.</Empty>):data.notices[0]?<p className="notice-card-summary"><span>{data.notices[0].title}</span>{recentAppointmentNotice&&pendingAppointmentCount>0&&<span className="notice-pending-count" aria-label={`${pendingAppointmentCount} citas pendientes de confirmación`}>{pendingAppointmentCount}</span>}</p>:<Empty>Tu bandeja está vacía.</Empty>}</Panel>
    </div>
  </div>;
}

function Billing({data,user,location,refresh}:{data:DashboardData;user:User;location:string;refresh:Refresh}) {
  const {busy,error,run}=useAction();
  const query=new URLSearchParams(location.split('?')[1]);
  const status=query.get('stripe');
  const checkoutId=query.get('session_id');
  const [verified,setVerified]=useState('');
  useEffect(()=>{
    if(status!=='verificando'||!checkoutId||user.role!=='Usuario') return;
    const controller=new AbortController();
    let timer:number|undefined;
    let attempts=0;
    async function check() {
      try {
        const result=await api<{status:string}>(`/billing/return?sessionId=${encodeURIComponent(checkoutId!)}`,{signal:controller.signal});
        if(controller.signal.aborted) return;
        setVerified(result.status);
        if(result.status!=='pending') {await refresh();return;}
      } catch {if(controller.signal.aborted) return;}
      if(++attempts<10) timer=window.setTimeout(()=>void check(),7000);
    }
    void check();
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[status,checkoutId,user.role,refresh]);
  const [filter,setFilter]=useState('');
  const allowed=(url:string)=>{const target=new URL(url);if(target.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(target.hostname)) throw new Error('Dirección de Stripe no válida');window.location.assign(target);};
  const go=(path:string,body?:unknown)=>run(path,async()=>allowed((await write<{url:string}>(path,body)).url));
  const history=data.payments.filter(item=>!filter||item.status===filter);
  return <div className="page-stack"><Feedback text={error} error/>
    {status==='verificando'&&<Feedback text={verified&&verified!=='pending'?`Estado del pago: ${statusLabel(verified)}.`:"El pago está en verificación. El estado se actualizará cuando Stripe lo confirme."}/>}
    {status==='cancelado'&&<Feedback text="Has cerrado la sesión de pago."/>}
    {user.role==='Usuario'&&<Panel title="Mi membresía">
      {data.membership?<p>{statusLabel(data.membership.status)} {data.membership.renewal&&` · Hasta ${formatDate(data.membership.renewal,data.site.timezone)}`}</p>:<Empty>Aún no tienes una membresía activa.</Empty>}
      <button className="button button--outline" disabled={!!busy} onClick={()=>void go('/billing/portal')}>Abrir portal de pagos</button>
    </Panel>}
    {user.role==='Usuario'&&<Panel title="Tarifas disponibles"><div className="public-rates">{data.plans.map(plan=><article key={plan.id}><h3>{plan.name}</h3><p><strong>{formatMoney(plan.amount,plan.currency)}</strong> {intervalLabel(plan.interval)}</p><button className="button button--primary" disabled={!!busy} onClick={()=>void go('/billing/checkout',{planId:plan.id})}>Elegir {plan.name}</button></article>)}</div>{!data.plans.length&&<Empty>No hay tarifas publicadas.</Empty>}</Panel>}
    <Panel title="Histórico de pagos" action={<CreditCard size={22} aria-hidden="true"/>}><label className="field-narrow">Estado<StyledSelect value={filter} onChange={event=>setFilter(event.target.value)}><option value="">Todos</option>{[...new Set(data.payments.map(payment=>payment.status))].map(item=><option key={item} value={item}>{statusLabel(item)}</option>)}</StyledSelect></label>
    {history.length?<ul className="data-list">{history.map(p=><li key={p.id}><div><strong>{formatMoney(p.amount,p.currency)}</strong><p>{formatDate(p.at,data.site.timezone)}</p></div><span className="pill">{statusLabel(p.status)}</span>{p.receipt&&<a href={p.receipt} target="_blank" rel="noreferrer">Recibo</a>}</li>)}</ul>:<Empty>No hay cobros para mostrar.</Empty>}</Panel>
    {data.invoices?.length?<Panel title="Facturas"><ul className="data-list">{data.invoices.map(p=><li key={p.id}><div><strong>{formatMoney(p.amount,p.currency)}</strong><p>{formatDate(p.at,data.site.timezone)}</p></div><span className="pill">{statusLabel(p.status)}</span>{p.receipt&&<a href={p.receipt} target="_blank" rel="noreferrer">Factura</a>}</li>)}</ul></Panel>:null}
  </div>;
}

type RoleDirectoryEntry={id:string;name:string;avatarUrl?:string};

function RoleDirectoryDropdown({id,title,items,open,onToggle,empty}:{id:string;title:string;items:RoleDirectoryEntry[];open:boolean;onToggle:()=>void;empty:string}) {
  return <Panel title={title} action={items.length>0&&<button type="button" className={`icon-button assigned-members-toggle${open?' assigned-members-toggle--open':''}`} aria-label={open?`Ocultar ${title.toLowerCase()}`:`Mostrar ${title.toLowerCase()}`} aria-expanded={open} aria-controls={id} onClick={onToggle}><ChevronDown size={22} aria-hidden="true"/></button>}>
    {items.length?<div id={id} hidden={!open}><ul className="data-list">{items.map(item=><li key={item.id}><div className="list-main"><UserAvatar name={item.name} url={item.avatarUrl} /><strong>{item.name}</strong></div></li>)}</ul></div>:<Empty>{empty}</Empty>}
  </Panel>;
}

function Members({data,user,refresh}:{data:DashboardData;user:User;refresh:Refresh}) {
  const {busy,error,message,run}=useAction(refresh);
  const staff=user.role==='Administrativo'||user.role==='Superadmin';
  const collapsibleMembers=user.role==='Usuario'||user.role==='Entrenador'||user.role==='Administrativo'||user.role==='Superadmin';
  const [membersOpen,setMembersOpen]=useState(false);
  const [trainersOpen,setTrainersOpen]=useState(false);
  const [administratorsOpen,setAdministratorsOpen]=useState(false);
  const orderedMembers=[...data.members].sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id));
  const orderedTrainers=[...data.trainers].sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id));
  const orderedAdministrators=(data.users??[]).filter(item=>item.role==='Administrativo'&&item.enabled).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id));
  function assign(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    void run('assign',()=>write('/assignments',values),'Asignación guardada.');
  }
  return <div className="page-stack"><Panel title={staff?'Socios activos de la sede':'Mis socios asignados'} action={collapsibleMembers&&data.members.length>0&&<button type="button" className={`icon-button assigned-members-toggle${membersOpen?' assigned-members-toggle--open':''}`} aria-label={membersOpen?'Ocultar socios asignados':'Mostrar socios asignados'} aria-expanded={membersOpen} aria-controls="assigned-members-list" onClick={()=>setMembersOpen(open=>!open)}><ChevronDown size={22} aria-hidden="true"/></button>}>{data.members.length?(collapsibleMembers?<div id="assigned-members-list" hidden={!membersOpen}><ul className="data-list">{orderedMembers.map(member=><li key={member.id}><div className="list-main"><UserAvatar name={member.name} url={member.avatarUrl} /><strong>{member.name}</strong></div></li>)}</ul></div>:<ul className="data-list">{orderedMembers.map(member=><li key={member.id}><div className="list-main"><UserAvatar name={member.name} url={member.avatarUrl} /><strong>{member.name}</strong></div></li>)}</ul>):<Empty>No hay socios para mostrar.</Empty>}</Panel>
    {user.role==='Superadmin'&&<RoleDirectoryDropdown id="superadmin-trainers-list" title="Entrenadores" items={orderedTrainers} open={trainersOpen} onToggle={()=>setTrainersOpen(open=>!open)} empty="No hay entrenadores para mostrar."/>}
    {user.role==='Superadmin'&&<RoleDirectoryDropdown id="superadmin-administrators-list" title="Administrativos" items={orderedAdministrators} open={administratorsOpen} onToggle={()=>setAdministratorsOpen(open=>!open)} empty="No hay administrativos para mostrar."/>}
    {staff&&data.trainers.length>0&&data.members.length>0&&<Panel title="Vincular socio y entrenador"><form className="form" onSubmit={assign}><label>Socio<StyledSelect name="memberId">{data.members.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</StyledSelect></label><label>Entrenador<StyledSelect name="trainerId">{data.trainers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</StyledSelect></label><Feedback text={message}/><Feedback text={error} error/><button className="button button--primary" disabled={!!busy}>Guardar asignación</button></form></Panel>}</div>;
}

function SiteSettings({data,user,refresh}:{data:DashboardData;user:User;refresh:Refresh}) {
  const {busy,error,message,run}=useAction(refresh);
  const rolePriority:Record<Role,number>={Superadmin:3,Entrenador:2,Administrativo:1,Usuario:0};
  const siteStaff=(data.users??[]).filter(item=>item.role!=='Usuario').sort((a,b)=>rolePriority[b.role]-rolePriority[a.role]||a.name.localeCompare(b.name,'es'));
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    void run('site',()=>write('/site',{name:form.get('name'),address:form.get('address'),openingHours:form.get('openingHours'),storyHours:Number(form.get('storyHours')),timezone:form.get('timezone'),currency:form.get('currency'),contact:{phone:String(form.get('phone')??'').trim(),email:String(form.get('email')??'').trim(),responsible:String(form.get('responsible')??'').trim(),bankAccountNumber:String(form.get('bankAccountNumber')??'').trim()},editorial:Object.fromEntries(['logoAlt','accessAlt','heroAlt','heroTitle','heroText','trainingAlt','trainingTitle','trainingText','personalTrainingAlt','personalTrainingTitle','personalTrainingText','weekPlanAlt','weekPlanTitle','weekPlanText','spaceAlt','spaceTitle','spaceText','coachingAlt','coachingTitle','coachingText','pricingAlt','pricingTitle','pricingText','videoAlt','videoTitle','videoText','transcript'].map(key=>[key,String(form.get(key)??'').trim()]))},'PATCH'),'Datos de la sede guardados.');
  }
  return <div className="page-stack"><Feedback text={message} floating/><Feedback text={error} error floating/>
    <Panel title="Información pública"><form className="form site-settings-form" onSubmit={submit}><label>Nombre<input name="name" defaultValue={data.site.name} required maxLength={100}/></label><label>Dirección<input name="address" defaultValue={data.site.address} required maxLength={150}/></label><label>Horario<textarea name="openingHours" defaultValue={typeof data.site.openingHours==='string'?data.site.openingHours:''} rows={3} required maxLength={300}/></label><div className="form-grid"><label>Zona horaria<input name="timezone" defaultValue={data.site.timezone} required/></label><label>Moneda<StyledSelect name="currency" defaultValue={data.site.currency}><option>EUR</option><option>USD</option><option>GBP</option></StyledSelect></label><label>Duración de historias (horas)<input name="storyHours" type="number" min="1" max="72" defaultValue={data.site.storyHours} required/></label></div><div className="form-grid"><label>Teléfono<input name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={data.site.contact?.phone??''} maxLength={40}/></label><label>Correo<input name="email" type="email" inputMode="email" autoComplete="email" defaultValue={data.site.contact?.email??''} maxLength={254}/></label><label>Responsable<input name="responsible" defaultValue={data.site.contact?.responsible??''} maxLength={120}/></label><label>Número de cuenta del gimnasio<input name="bankAccountNumber" autoComplete="off" defaultValue={data.site.contact?.bankAccountNumber??''} maxLength={40}/></label></div><details><summary>Medios editoriales autorizados</summary><EditorialMediaEditor site={data.site} refresh={refresh}/></details><button className={`button button--primary${busy==='site'?' button--pending':''}`} aria-busy={busy==='site'} disabled={!!busy}>{busy==='site'?'Guardando…':'Guardar sede'}</button></form></Panel>
    <Panel title="Roles de la sede">{siteStaff.length?<ul className="data-list">{siteStaff.map(item=><li key={item.id}><div className="list-main"><UserAvatar name={item.name} url={item.avatarUrl} /><strong>{item.name}</strong></div>{item.id===user.id||item.role==='Superadmin'?<span className="pill">{item.role}</span>:<form className="inline-actions" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void run(item.id,()=>write('/roles',{userId:item.id,role:form.get('role'),enabled:item.enabled},'PATCH'),'Rol actualizado.');}}><label>Rol<StyledSelect name="role" defaultValue={item.role}><option>Usuario</option><option>Entrenador</option><option>Administrativo</option></StyledSelect></label><button className="button button--outline button--small" type="submit" disabled={!!busy}>Guardar rol</button><button className="button button--small" type="button" disabled={!!busy} onClick={()=>void run(`${item.id}:status`,()=>write('/roles',{userId:item.id,role:item.role,enabled:!item.enabled},'PATCH'),item.enabled?'Rol desactivado.':'Rol activado.')}>{item.enabled?'Desactivar':'Activar'}</button></form>}</li>)}</ul>:<Empty>No hay cuentas de personal.</Empty>}</Panel>
    <AnalysisPanel analysis={data.analysis} currency={data.site.currency}/>
  </div>;
}

function Account({user,avatarUrl,onAvatarChange,onLogout}:{user:User;avatarUrl?:string;onAvatarChange:(url?:string)=>void;onLogout:()=>Promise<void>}) {
  const [flags,setFlags]=useState<Preferences>();
  const [themeSelection,setThemeSelection]=useState<ThemeId>('void-purple');
  const [avatarPreview,setAvatarPreview]=useState(avatarUrl);
  const [avatarFile,setAvatarFile]=useState<File>();
  const {busy,error,message,run,setError}=useAction();
  useEffect(()=>{const controller=new AbortController();void api<Preferences>('/preferences',{signal:controller.signal}).then(value=>{setFlags(value);setThemeSelection(value.theme);applyAppTheme(value.theme);}).catch(issue=>{if(!controller.signal.aborted) setError(messageOf(issue));});return ()=>controller.abort();},[setError]);
  useEffect(()=>{setAvatarPreview(avatarUrl);},[avatarUrl]);
  async function push() {
    if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)) throw new Error('Este navegador no dispone de notificaciones push.');
    const {publicKey}=await api<{publicKey:string|null}>('/push/key');
    if(!publicKey) throw new Error('Las notificaciones push aún no están disponibles.');
    const registration=await navigator.serviceWorker.getRegistration();
    if(!registration) throw new Error('Abre App-Gym en una conexión segura para activar los avisos.');
    if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted') throw new Error('El permiso de notificaciones está desactivado.');
    const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
    await write('/push',subscription.toJSON());
  }
  function uploadAvatar(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const file=avatarFile??new FormData(form).get('avatar');
    if(!(file instanceof File)) return;
    void run('avatar',async()=>{
      const body=new FormData();
      body.append('avatar',file);
      const result=await api<{url:string}>('/profile/avatar',{method:'POST',body});
      const nextUrl=`${result.url}${result.url.includes('?')?'&':'?'}v=${Date.now()}`;
      onAvatarChange(nextUrl);
      setAvatarPreview(nextUrl);
      setAvatarFile(undefined);
      form.reset();
    },'Avatar actualizado.');
  }
  function previewAvatar(event:ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0];
    setAvatarFile(file);
    if(!file) {setAvatarPreview(avatarUrl);return;}
    const reader=new FileReader();
    reader.onload=()=>setAvatarPreview(String(reader.result));
    reader.readAsDataURL(file);
  }
  function removeAvatar() {
    void run('avatar-remove',async()=>{await api('/profile/avatar',{method:'DELETE'});onAvatarChange(undefined);setAvatarPreview(undefined);setAvatarFile(undefined);},'Avatar eliminado.');
  }
  function selectTheme(nextTheme:ThemeId) {
    if(nextTheme===themeSelection||busy) return;
    const previousTheme=themeSelection;
    setThemeSelection(nextTheme);
    applyAppTheme(nextTheme);
    void run('theme',async()=>{
      try {
        const next=await write<Preferences>('/preferences',{theme:nextTheme},'PATCH');
        setFlags(current=>current?{...current,...next}:next);
        setThemeSelection(next.theme);
        applyAppTheme(next.theme);
      } catch(issue) {
        setThemeSelection(previousTheme);
        applyAppTheme(previousTheme);
        throw issue;
      }
    },'Tema guardado.');
  }
  return <div className="page-stack"><Feedback text={message}/><Feedback text={error} error/>
    <Panel title="Mi cuenta"><div className="account-settings-card">
      <form className="account-avatar-form" onSubmit={uploadAvatar}>
        <div className="account-avatar-picker">
          <div className="account-avatar-preview">
            <div className={`avatar avatar--large${avatarPreview?' avatar--image':''}`}>{avatarPreview?<img src={avatarPreview} alt={`Vista previa del avatar de ${user.name}`}/>:user.name[0]}</div>
            <label className="avatar-picker" title="Ingresar o cambiar avatar">
              <Camera size={17} aria-hidden="true"/><span className="sr-only">Ingresar o cambiar avatar</span>
              <input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Ingresar o cambiar avatar" onChange={previewAvatar}/>
            </label>
          </div>
        </div>
        <p className="muted account-avatar-help">Elige una imagen cuadrada en JPEG, PNG o WebP de hasta 5 MB.</p>
        {avatarFile&&<p className="account-avatar-status" aria-live="polite">Vista previa lista. Pulsa “Guardar avatar” para aplicar el cambio.</p>}
        <div className="actions account-avatar-actions">
          <button className="button button--primary" disabled={!!busy||!avatarFile}>{busy==='avatar'?'Guardando…':'Guardar avatar'}</button>
          {avatarUrl&&<button type="button" className="button button--outline" disabled={!!busy} onClick={removeAvatar}>Eliminar avatar</button>}
        </div>
      </form>
      <section className="account-profile-details">
        <p>{user.name} · {user.email}</p>
        <button type="button" className="button button--outline account-logout-button" onClick={()=>void onLogout()}>Cerrar sesión</button>
      </section>
    </div></Panel>
    {user.role==='Superadmin'&&<Panel title="Tema visual" className="theme-panel"><div className="theme-selector-form">
      <fieldset className="theme-selector"><legend>Elige un tema para tu perfil</legend><div className="theme-options">
        {([['void-purple','Void Purple','La combinación actual'],['gym-green','Verde gimnasio','La combinación anterior'],['azul-neon','Azúl Neon','Azul eléctrico y profundo'],['ambar-fuego','Ámbar Fuego','Naranja cálido y profundo']] as const).map(([id,label,description])=><label className={`theme-option${themeSelection===id?' theme-option--selected':''}`} key={id}><input type="radio" name="theme" value={id} checked={themeSelection===id} onChange={()=>selectTheme(id)}/><span className={`theme-swatch theme-swatch--${id}`} aria-hidden="true"><span/><span/><span/></span><span className="theme-option-copy"><strong>{label}</strong><small>{description}</small></span><span className="theme-option-check" aria-hidden="true">✓</span></label>)}
      </div></fieldset>
    </div></Panel>}
    <Panel title="Avisos" className="preferences-panel">{flags?<form className="form preferences-form" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);const next={meals:form.has('meals'),email:form.has('email'),push:form.has('push'),progress:form.has('progress')};void run('preferences',async()=>{if(!flags.push&&next.push){const {publicKey}=await api<{publicKey:string|null}>('/push/key');if(!publicKey) throw new Error('Las notificaciones push aún no están disponibles.');}setFlags(await write<Preferences>('/preferences',next,'PATCH'));if(!flags.push&&next.push){try {await push();}catch(issue){setFlags(await write<Preferences>('/preferences',{push:false},'PATCH'));throw issue;}}},'Preferencias guardadas.');}}>
      {([['meals','Permitir recibir avisos de Nutrición'],['email','Permitir recibir avisos de Fitness'],['progress','Consiento el registro de peso, cintura y altura para consultar mi progreso. Puedo retirar este consentimiento y borrar las mediciones.']] as const).filter(([key])=>key!=='progress'||(['Usuario','Administrativo','Entrenador'] as Role[]).includes(user.role)).map(([key,label])=><label key={`${key}:${flags[key]}`} className="check"><input className="preference-radio" type="checkbox" name={key} defaultChecked={flags[key]}/>{label}</label>)}
      <button className="button button--primary" disabled={!!busy}>Guardar preferencias</button></form>:<Loading/>}</Panel>
  </div>;
}
