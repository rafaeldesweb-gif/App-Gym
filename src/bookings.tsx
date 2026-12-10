import { Camera, CalendarDays, Clock3, Plus, X } from 'lucide-react';
import { lazy, Suspense, type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Refresh, useAction } from './actions';
import { api, formatDate, messageOf, write } from './api';
import { AppointmentCalendar, openingSchedule, type AppointmentChoice } from './appointment-calendar';
import type { Booking, DashboardData, Slot, User } from './types';
import { Empty, Feedback, Loading, Panel, StyledSelect, UserAvatar } from './ui';

const MemberQrScanner = lazy(() => import('./member-qr-scanner').then(module => ({ default: module.MemberQrScanner })));

function slotTime(value: string, zone: string) {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(value));
}

function localDateKey(value: string, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function localDateLabel(value: string) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)).replace('.', '');
}

function localMinutes(value: string, zone: string) {
  const parts = new Intl.DateTimeFormat('es-ES', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
  return Number(parts.find(part => part.type === 'hour')?.value ?? 0) * 60 + Number(parts.find(part => part.type === 'minute')?.value ?? 0);
}

function scheduleSegments(opening: { start: number; end: number }[], start: number, end: number) {
  const boundaries = [...new Set([start, end, ...opening.flatMap(range => [Math.max(start, range.start), Math.min(end, range.end)])])].sort((first, second) => first - second);
  return boundaries.slice(0, -1).map((segmentStart, index) => {
    const segmentEnd = boundaries[index + 1];
    return { start: segmentStart, end: segmentEnd, status: opening.some(range => range.start <= segmentStart && segmentEnd <= range.end) ? 'available' as const : 'closed' as const };
  }).filter(segment => segment.end > segment.start);
}

function BookingTimeGrid({ bookings, zone, title, openingHours }: { bookings: Booking[]; zone: string; title: string; openingHours: DashboardData['site']['openingHours'] }) {
  const active = bookings.filter(booking => booking.status !== 'cancelled').sort((first, second) => first.start.localeCompare(second.start));
  const dates = [...new Set(active.map(booking => localDateKey(booking.start, zone)))].slice(0, 7);
  const [expandedBooking, setExpandedBooking] = useState<string>();
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expandedBooking) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (gridRef.current && !gridRef.current.contains(event.target as Node)) setExpandedBooking(undefined);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [expandedBooking]);
  if (!dates.length) return <Panel title={title} className="booking-time-grid-panel" action={<Clock3 size={21} aria-hidden="true" />}><Empty>No hay citas ocupadas para distribuir por horas.</Empty></Panel>;
  const visibleBookings = active.filter(booking => dates.includes(localDateKey(booking.start, zone)));
  const schedule = openingSchedule(openingHours);
  const openingFor = (date: string) => schedule.get(new Date(`${date}T00:00:00Z`).getUTCDay()) ?? [];
  const visibleRanges = [...dates.flatMap(date => openingFor(date)), ...visibleBookings.map(booking => ({ start: localMinutes(booking.start, zone), end: localMinutes(booking.end, zone) }))];
  const start = Math.max(0, Math.floor(Math.min(...visibleRanges.map(range => range.start)) / 60) * 60);
  const end = Math.min(24 * 60, Math.ceil(Math.max(...visibleRanges.map(range => range.end)) / 60) * 60);
  const span = Math.max(60, end - start);
  const hours = Array.from({ length: Math.floor(span / 60) + 1 }, (_, index) => start + index * 60).filter(value => value <= end);
  const position = (booking: Booking) => {
    const bookingStart = localMinutes(booking.start, zone);
    const bookingEnd = localMinutes(booking.end, zone);
    return { top: `${Math.max(0, (bookingStart - start) / span * 100)}%`, height: `${Math.max(6, (bookingEnd - bookingStart) / span * 100)}%` };
  };
  return <Panel title={title} className="booking-time-grid-panel" action={<Clock3 size={21} aria-hidden="true" />}>
    <div className="booking-time-grid-scroll" ref={gridRef}>
      <div className="agenda-timeline-legend" aria-label="Estados del horario">{(['available', 'reserved', 'closed'] as const).map(status => <span key={status}><i className={`agenda-timeline-dot agenda-timeline-dot--${status}`} />{status === 'available' ? 'Disponible' : status === 'reserved' ? 'Reservada' : 'No se trabaja'}</span>)}</div>
      <div className="booking-time-grid" aria-label="Distribución horaria de las citas" onClick={() => setExpandedBooking(undefined)}>
        <div className="booking-time-grid-heading"><span>Hora</span><div className="booking-time-grid-days" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>{dates.map(date => <strong key={date}>{localDateLabel(date)}</strong>)}</div></div>
        <div className="booking-time-grid-body">
          <div className="booking-time-grid-axis" aria-hidden="true">{hours.map(hour => <span key={hour} style={{ top: `${(hour - start) / span * 100}%` }}>{`${String(Math.floor(hour / 60)).padStart(2, '0')}:00`}</span>)}</div>
          <div className="booking-time-grid-lanes" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(9rem, 1fr))` }}>{dates.map(date => <div className="booking-time-grid-lane" key={date} style={{ '--booking-hours': String(span / 60) } as CSSProperties}>{scheduleSegments(openingFor(date), start, end).map(segment => <span className={`agenda-schedule-state agenda-schedule-state--${segment.status}`} key={`${date}-${segment.start}-${segment.end}`} style={{ top: `${(segment.start - start) / span * 100}%`, height: `${(segment.end - segment.start) / span * 100}%` }} aria-hidden="true" />)}{visibleBookings.filter(booking => localDateKey(booking.start, zone) === date).map(booking => <article className={`agenda-schedule-booking agenda-schedule-booking--${booking.status}${expandedBooking === booking.id ? ' agenda-schedule-booking--expanded' : ''}`} key={booking.id} style={position(booking)} role="button" tabIndex={0} aria-expanded={expandedBooking === booking.id} onClick={event => { event.stopPropagation(); setExpandedBooking(current => current === booking.id ? undefined : booking.id); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setExpandedBooking(current => current === booking.id ? undefined : booking.id); } }}><span className="agenda-booking-person"><UserAvatar name={booking.memberName} url={booking.memberAvatarUrl} className="agenda-booking-avatar" /><strong>{booking.memberName}</strong></span><span>{slotTime(booking.start, zone)}–{slotTime(booking.end, zone)}</span><small>{booking.trainerName} · {booking.status === 'confirmed' ? 'Confirmada' : booking.status === 'pending_trainer' ? 'Pendiente del entrenador' : 'Pendiente del socio'}</small></article>)}</div>)}</div>
        </div>
      </div>
    </div>
  </Panel>;
}

export function BookingSummary({ booking, zone, showMember = false }: { booking: Booking; zone: string; showMember?: boolean }) {
  const name = showMember ? booking.memberName : booking.trainerName;
  const avatar = showMember ? booking.memberAvatarUrl : booking.trainerAvatarUrl;
  return <div className="list-main"><UserAvatar name={name} url={avatar} /><div><strong>{name}</strong><span>{formatDate(booking.start, zone, true)}–{slotTime(booking.end, zone)}</span></div></div>;
}

export function bookingStatusText(booking:Booking,user:User) {
  if(booking.status==='confirmed') return 'Confirmada';
  if(booking.status==='cancelled') return 'Cancelada';
  if(booking.status==='pending_trainer') return user.role==='Entrenador'?'Esperando tu confirmación':'Esperando confirmación del entrenador';
  return user.role==='Usuario'?'Esperando tu confirmación':'Esperando confirmación del usuario';
}

export function PendingBookingActions({booking,user,busy,onConfirm,onCancel}:{booking:Booking;user:User;busy:boolean;onConfirm:()=>void;onCancel:()=>void}) {
  const [cancelling,setCancelling]=useState(false);
  const canConfirm=(booking.status==='pending_trainer'&&user.role==='Entrenador')||(booking.status==='pending_member'&&user.role==='Usuario');
  const canCancel=(booking.status==='pending_trainer'||booking.status==='pending_member')&&(user.role==='Usuario'||user.role==='Entrenador');
  const rejecting=(booking.status==='pending_trainer'&&user.role==='Entrenador')||(booking.status==='pending_member'&&user.role==='Usuario');
  if(!canConfirm&&!canCancel) return null;
  return <div className="inline-actions">
    {canConfirm&&<button className="button button--primary button--small" type="button" disabled={busy} onClick={onConfirm}>Confirmar</button>}
    {canCancel&&cancelling&&<>
      <button className="button button--danger button--small" type="button" disabled={busy} onClick={onCancel}>{rejecting?'Confirmar rechazo':'Confirmar cancelación'}</button>
      <button className="link-button" type="button" onClick={()=>setCancelling(false)}>Volver</button>
    </>}
    {canCancel&&!cancelling&&(rejecting
      ?<button className="button button--danger button--small" type="button" onClick={()=>setCancelling(true)}>Rechazar</button>
      :<button className="link-button danger-text" type="button" onClick={()=>setCancelling(true)}>Cancelar</button>)}
  </div>;
}

export function Bookings({ data, user, refresh }: { data: DashboardData; user: User; refresh: Refresh }) {
  const [trainer, setTrainer] = useState(user.role==='Entrenador'?user.id:data.trainers[0]?.id ?? '');
  const [memberId,setMemberId]=useState(data.members[0]?.id??'');
  const [slots, setSlots] = useState<Slot[] | undefined>();
  const [slotsError, setSlotsError] = useState('');
  const [selected, setSelected] = useState<AppointmentChoice | null>(null);
  const [duration, setDuration] = useState('45');
  const [moving, setMoving] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState('');
  const [revision, refreshSlots] = useState(0);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const { busy, error, message, run } = useAction(refresh);
  const zone = data.site.timezone;

  useEffect(() => {
    if (!trainer || user.role !== 'Usuario'&&user.role!=='Entrenador'||user.role==='Entrenador'&&!memberId) return;
    const controller = new AbortController();
    const query=new URLSearchParams({trainerId:trainer});
    if(user.role==='Entrenador') query.set('memberId',memberId);
    void api<Slot[]>(`/slots?${query}`, { signal: controller.signal }).then(setSlots).catch(issue => { if (!controller.signal.aborted) setSlotsError(messageOf(issue)); });
    return () => controller.abort();
  }, [trainer, revision, user.role,memberId]);

  function chooseTrainer(value: string) {
    if (value === trainer) return;
    setTrainer(value);
    setSelected(null);
    setSlots(undefined);
    setSlotsError('');
  }

  function chooseMember(value:string) {
    if (value === memberId) return;
    setMemberId(value);
    setSelected(null);
    setSlots(undefined);
    setSlotsError('');
  }

  const chooseScannedMember = useCallback((value: string) => {
    if (value !== memberId) {
      setMemberId(value);
      setSelected(null);
      setSlots(undefined);
      setSlotsError('');
    }
    setQrScannerOpen(false);
  }, [memberId]);

  function reload() {
    setSelected(null);
    setSlots(undefined);
    setSlotsError('');
    refreshSlots(value => value + 1);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const completed = await run('book', () => moving ? write(`/bookings/${moving.id}`, selected, 'PATCH') : write('/bookings', selected), moving ? 'Reserva reprogramada.' : 'Solicitud enviada al entrenador; espera su confirmación.');
    if (completed) setMoving(null);
    reload();
  }

  async function propose(choice:AppointmentChoice) {
    if(!memberId) return;
    await run('propose',()=>write('/bookings/proposals',{...choice,memberId}),'Propuesta enviada; espera la confirmación del usuario.');
    reload();
  }

  async function confirmPending(id:string) {
    if(await run(id,()=>write(`/bookings/${id}/confirmation`,undefined,'PATCH'),'Cita confirmada.')) reload();
  }

  async function cancel(id: string) {
    if (await run(id, () => write(`/bookings/${id}`, undefined, 'DELETE'), 'Cita cancelada.')) { setCancelling(''); reload(); }
  }

  return <div className="page-stack">
    <Feedback text={message} /><Feedback text={error} error />
    {user.role === 'Usuario' && <Panel title={moving ? 'Reprogramar reserva' : 'Reservar un entrenamiento'} className="booking-form-panel"><form className="form" onSubmit={confirm}>
      {moving && <div className="inline-actions"><p>Elige una nueva hora para la cita del {formatDate(moving.start, zone, true)}.</p><button className="link-button" type="button" onClick={() => setMoving(null)}>Descartar cambio</button></div>}
      {data.trainers.length ? <label className="field-narrow">Entrenador<StyledSelect value={trainer} onChange={event => chooseTrainer(event.target.value)}>{data.trainers.map(item => <option key={item.id} value={item.id}>{item.name}{item.specialty ? ` · ${item.specialty}` : ''}</option>)}</StyledSelect></label> : <Empty>No hay entrenadores disponibles en esta sede.</Empty>}
      <p className="muted zone-label"><Clock3 size={16} aria-hidden="true" /> Las horas se muestran en {zone}.</p>
      {slotsError && <><Feedback error text={slotsError} /><button type="button" className="button button--outline" onClick={reload}>Volver a consultar</button></>}
      {trainer && !slots && !slotsError && <Loading label="Consultando disponibilidad…" />}
      {slots && !slots.length && <Empty>No hay franjas publicadas para este entrenador. Selecciona otro o vuelve a consultar más tarde.</Empty>}
      {slots && slots.length > 0 && <><label className="field-narrow">Duración de la sesión<StyledSelect value={duration} onChange={event=>{setDuration(event.target.value);setSelected(null);}}><option value="30">30 minutos</option><option value="45">45 minutos</option><option value="60">60 minutos</option><option value="90">90 minutos</option></StyledSelect></label><AppointmentCalendar slots={slots} zone={zone} openingHours={data.site.openingHours} duration={Number(duration)} value={selected} onChange={setSelected}/><button className="button button--primary" disabled={!selected || !!busy}>{busy === 'book' ? 'Enviando…' : moving ? 'Confirmar nueva hora' : 'Solicitar cita'}</button></>}
    </form></Panel>}
    {user.role === 'Entrenador' && <><Availability
      zone={zone}
      refresh={refresh}
      onSlotChange={reload}
      members={data.members}
       openingHours={data.site.openingHours}
      memberId={memberId}
      slots={slots}
      slotsError={slotsError}
      proposing={busy==='propose'}
      onMemberChange={chooseMember}
      onScanMember={()=>setQrScannerOpen(true)}
      onPropose={propose}
    />{qrScannerOpen&&<Suspense fallback={<Loading label="Preparando el escáner…" />}><MemberQrScanner members={data.members} onSelect={chooseScannedMember} onClose={()=>setQrScannerOpen(false)}/></Suspense>}</>}
    <BookingTimeGrid bookings={data.bookings} zone={zone} openingHours={data.site.openingHours} title={user.role === 'Usuario' ? 'Mis citas por horas' : 'Citas ocupadas por horario'} />
    <Panel title={user.role === 'Usuario' ? 'Mis reservas' : 'Citas de la agenda'}>
      {data.bookings.length ? <ul className="data-list">{data.bookings.map(booking => <li key={booking.id}>
        <BookingSummary booking={booking} zone={zone} showMember={user.role !== 'Usuario'} />
        <div className="list-side"><span className={`pill ${booking.status!=='confirmed'?'pill--neutral':''}`}>{bookingStatusText(booking,user)}</span>
          {(booking.status==='pending_trainer'||booking.status==='pending_member')&&<PendingBookingActions booking={booking} user={user} busy={!!busy} onConfirm={()=>void confirmPending(booking.id)} onCancel={()=>void cancel(booking.id)}/>}
          {booking.status === 'confirmed' && Date.parse(booking.start) > Date.now() && user.role === 'Usuario' && (cancelling === booking.id ? <div className="actions"><button className="button button--small button--danger" disabled={!!busy} type="button" onClick={() => void cancel(booking.id)}>Confirmar cancelación</button><button className="icon-button" type="button" aria-label="Volver a la reserva" onClick={() => setCancelling('')}><X size={18} /></button></div> : <div className="inline-actions"><button className="link-button" type="button" onClick={() => { setMoving(booking); chooseTrainer(booking.trainerId); refreshSlots(value => value + 1); document.querySelector('.booking-form-panel')?.scrollIntoView(); }}>Reprogramar</button><button className="link-button danger-text" type="button" onClick={() => setCancelling(booking.id)}>Cancelar</button></div>)}
        </div></li>)}</ul> : <Empty>{user.role === 'Usuario' ? 'Todavía no tienes reservas.' : 'No hay citas en la agenda.'}</Empty>}
    </Panel>
  </div>;
}

function matchingInstants(value: string, timeZone: string) {
  const guess = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(guess)) return [];
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' });
  const result: string[] = [];
  for (let minutes = -14 * 60; minutes <= 14 * 60; minutes += 15) {
    const instant = new Date(guess + minutes * 60 * 1000);
    if (formatter.format(instant).replace(' ', 'T') === value) result.push(instant.toISOString());
  }
  return result;
}

function offset(value: string, zone: string) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date(value)).find(part => part.type === 'timeZoneName')?.value;
}

function Availability({ zone, openingHours, refresh, onSlotChange, members, memberId, slots, slotsError, proposing, onMemberChange, onScanMember, onPropose }: {
  zone: string;
  openingHours:DashboardData['site']['openingHours'];
  refresh: Refresh;
  onSlotChange:()=>void;
  members:DashboardData['members'];
  memberId:string;
  slots:Slot[]|undefined;
  slotsError:string;
  proposing:boolean;
  onMemberChange:(value:string)=>void;
  onScanMember:()=>void;
  onPropose:(choice:AppointmentChoice)=>void;
}) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [startOffset, setStartOffset] = useState('');
  const [endOffset, setEndOffset] = useState('');
  const [duration,setDuration]=useState('45');
  const [proposal,setProposal]=useState<AppointmentChoice|null>(null);
  const startMatches = matchingInstants(start, zone);
  const endMatches = matchingInstants(end, zone);
  const selectedStart=startMatches.length>1?startOffset:startMatches[0];
  const selectedEnd=endMatches.length>1?endOffset:endMatches[0];
  const { busy, message, error, run, setError } = useAction(refresh);

  useEffect(()=>setProposal(null),[memberId,slots]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStart||!selectedEnd) { setError('Esa hora no existe en la zona horaria del centro o falta elegir su desfase.'); return; }
    if (Date.parse(selectedEnd)<=Date.parse(selectedStart)) { setError('La fecha y hora de fin debe ser posterior al inicio.'); return; }
    if (await run('slot', () => write('/slots', { start:selectedStart, end:selectedEnd }), 'Franja publicada.')) { setStart(''); setEnd(''); setStartOffset(''); setEndOffset(''); onSlotChange(); }
  }

  return <Panel title="Publicar disponibilidad" action={<CalendarDays size={21} aria-hidden="true" />}><p className="muted">Las franjas se publican en la zona {zone}. Puedes adelantar publicaciones de semanas o meses.</p><form className="form" onSubmit={save}>
    <div className="field-grid"><label>Fecha y hora de inicio<input type="datetime-local" value={start} onChange={event => { setStart(event.target.value); setStartOffset(''); }} required /></label><label>Fecha y hora de fin<input type="datetime-local" value={end} onChange={event => { setEnd(event.target.value); setEndOffset(''); }} required /></label></div>
    {startMatches.length > 1 && <label>Desfase de la hora de inicio<StyledSelect required value={startOffset} onChange={event => setStartOffset(event.target.value)}><option value="">Elige qué hora corresponde</option>{startMatches.map(match => <option key={match} value={match}>{offset(match, zone)}</option>)}</StyledSelect></label>}
    {endMatches.length > 1 && <label>Desfase de la hora de fin<StyledSelect required value={endOffset} onChange={event => setEndOffset(event.target.value)}><option value="">Elige qué hora corresponde</option>{endMatches.map(match => <option key={match} value={match}>{offset(match, zone)}</option>)}</StyledSelect></label>}
    <Feedback text={message} /><Feedback text={error} error />
    <button className="button button--primary" disabled={!!busy}><Plus size={18} aria-hidden="true" />{busy ? 'Publicando…' : 'Publicar franja'}</button>
    <hr />
    {members.length?<>
      <div className="inline-actions"><label className="field-narrow">Socio<StyledSelect value={memberId} onChange={event=>onMemberChange(event.target.value)}>{members.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</StyledSelect></label><button className="button button--outline" type="button" onClick={onScanMember}><Camera size={18} aria-hidden="true"/>Escanear código QR</button></div>
       <p className="muted zone-label"><Clock3 size={16} aria-hidden="true"/>Elige una hora dentro de una franja publicada. La cita quedará pendiente hasta que la confirme.</p>
      {slotsError&&<><Feedback error text={slotsError}/><button type="button" className="button button--outline" onClick={onSlotChange}>Volver a consultar</button></>}
      {memberId&&!slots&&!slotsError&&<Loading label="Consultando disponibilidad…"/>}
       {slots&&!slots.length&&<Empty>No hay franjas publicadas para este socio.</Empty>}
       {slots?.length&&<><label className="field-narrow">Duración de la sesión<StyledSelect value={duration} onChange={event=>{setDuration(event.target.value);setProposal(null);}}><option value="30">30 minutos</option><option value="45">45 minutos</option><option value="60">60 minutos</option><option value="90">90 minutos</option></StyledSelect></label><AppointmentCalendar slots={slots} zone={zone} openingHours={openingHours} duration={Number(duration)} value={proposal} onChange={setProposal}/></>}
       <button className="button button--outline" type="button" disabled={!proposal||!!busy||proposing} onClick={()=>proposal&&onPropose(proposal)}>{proposing?'Enviando…':'Enviar propuesta'}</button>
    </>:<Empty>No tienes socios asignados para proponer citas.</Empty>}
  </form></Panel>;
}
