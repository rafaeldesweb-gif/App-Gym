import { CalendarClock, CalendarDays, ChevronLeft, ChevronRight, Clock3, Shield, UserRound } from 'lucide-react';
import { Temporal } from '@js-temporal/polyfill';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { api, formatDate, messageOf } from './api';
import type { AgendaRange, Site, SuperadminAgenda } from './types';
import { Empty, Feedback, Loading, Panel, StyledSelect, UserAvatar } from './ui';

const weekdays = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-ES');

function daysInLine(prefix: string) {
  const value = normalize(prefix);
  const found = weekdays.flatMap((day, index) => {
    const position = value.indexOf(normalize(day));
    return position < 0 ? [] : [{ index: index + 1, position }];
  }).sort((a, b) => a.position - b.position);
  if (!found.length) return [];
  if (/\ba\b/.test(value) && found.length >= 2) {
    const result = [found[0].index];
    for (let day = found[0].index; day !== found.at(-1)!.index;) {
      day = day === 7 ? 1 : day + 1;
      result.push(day);
    }
    return result;
  }
  return [...new Set(found.map(item => item.index))];
}

function openingForDay(hours: Site['openingHours'], weekday: number): AgendaRange[] {
  const lines = typeof hours === 'string'
    ? hours.split(/\r?\n/)
    : Array.isArray(hours)
      ? hours
      : Object.entries(hours).map(([day, value]) => `${day}: ${value}`);
  return lines.flatMap(line => {
    const match = /(\d{1,2}):([0-5]\d)\s*[–—-]\s*(\d{1,2}):([0-5]\d)/.exec(line);
    if (!match || !daysInLine(line.slice(0, match.index)).includes(weekday)) return [];
    const start = `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
    const end = `${String(Number(match[3])).padStart(2, '0')}:${match[4]}`;
    return start < end ? [{ start, end }] : [];
  });
}

function plainDateLabel(value: string) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

function rangeLabel(range: AgendaRange) {
  return `${range.start}–${range.end}`;
}

function dayRangeLabel(days: number[]) {
  if (!days.length) return '';
  const groups: number[][] = [];
  days.forEach(day => {
    const group = groups.at(-1);
    if (group && day === group.at(-1)! + 1) group.push(day);
    else groups.push([day]);
  });
  return groups.map(group => group.length === 1 ? weekdays[group[0]] : `${weekdays[group[0]]}–${weekdays[group.at(-1)!]}`).join(' · ');
}

function bookingStatus(status: SuperadminAgenda['bookings'][number]['status']) {
  return ({ confirmed: 'Confirmada', pending_trainer: 'Pendiente del entrenador', pending_member: 'Pendiente del socio' } as Record<string, string>)[status] ?? status;
}

function localClock(value: string, zone: string) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}

function clockMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function compactDateLabel(value: string) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)).replace('.', '');
}

function schedulePosition(start: number, end: number, visibleStart: number, visibleEnd: number) {
  const span = visibleEnd - visibleStart;
  return {
    top: `${Math.max(0, (start - visibleStart) / span * 100)}%`,
    height: `${Math.max(2.5, (Math.min(visibleEnd, end) - Math.max(visibleStart, start)) / span * 100)}%`,
  };
}

function DayTimeline({ items, bookings, date, zone, opening, trainers, administrators }: {
  items: SuperadminAgenda['timeline'];
  bookings: SuperadminAgenda['bookings'];
  date: string;
  zone: string;
  opening: AgendaRange[];
  trainers: SuperadminAgenda['trainers'];
  administrators: SuperadminAgenda['administrators'];
}) {
  const localBookings = bookings.map(booking => ({ ...booking, localStart: localClock(booking.start, zone), localEnd: localClock(booking.end, zone) }));
  const people = [
    ...trainers.map(person => ({ ...person, kind: 'Entrenador' })),
    ...administrators.map(person => ({ ...person, kind: 'Administrativo' })),
  ].map((person, index) => ({ ...person, color: ['var(--theme-chart-accent)', 'var(--void-violet)', 'var(--void-neon)', '#ff9d68', '#c7a6ff', '#f27c9b'][index % 6] }));
  const visibleRanges = [...opening, ...people.flatMap(person => person.ranges), ...localBookings.map(booking => ({ start: booking.localStart, end: booking.localEnd }))];
  const visibleStart = visibleRanges.length ? Math.max(0, Math.floor(Math.min(...visibleRanges.map(range => clockMinutes(range.start))) / 60) * 60) : 7 * 60;
  const visibleEnd = visibleRanges.length ? Math.min(24 * 60, Math.ceil(Math.max(...visibleRanges.map(range => clockMinutes(range.end))) / 60) * 60) : 19 * 60;
  const span = Math.max(60, visibleEnd - visibleStart);
  const hours = Array.from({ length: Math.floor(span / 60) + 1 }, (_, index) => visibleStart + index * 60).filter(value => value <= visibleEnd);
  const visibleItems = items.filter(item => clockMinutes(item.end) > visibleStart && clockMinutes(item.start) < visibleEnd);
  const lanes = people.length ? people : [{ id: 'site', name: 'Sede', kind: 'Gimnasio', ranges: opening, color: '#24d6a5', avatarUrl: undefined }];
  const [expandedBooking, setExpandedBooking] = useState<string>();
  const scheduleRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expandedBooking) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (scheduleRef.current && !scheduleRef.current.contains(event.target as Node)) setExpandedBooking(undefined);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [expandedBooking]);

  return <Panel title="Horario del día" action={<Clock3 size={21} aria-hidden="true" />}>
    <div className="agenda-timeline-legend" aria-label="Estados del horario"><span><i className="agenda-timeline-dot agenda-timeline-dot--slot-available" />Disponible</span><span><i className="agenda-timeline-dot agenda-timeline-dot--pending" />Pendiente</span><span><i className="agenda-timeline-dot agenda-timeline-dot--confirmed" />Confirmada</span><span><i className="agenda-timeline-dot agenda-timeline-dot--closed" />No se trabaja</span></div>
    <div className="agenda-schedule" ref={scheduleRef} aria-label={`Agenda del ${plainDateLabel(date)}`} onClick={() => setExpandedBooking(undefined)}>
      <div className="agenda-schedule-heading"><span>Hora</span><div className="agenda-schedule-staff-heads" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>{lanes.map(person => <div className="agenda-schedule-staff-head" key={person.id} title={person.name} aria-label={`${person.name}, ${person.kind}`} style={{ '--staff-color': person.color } as CSSProperties}><UserAvatar name={person.name} url={person.avatarUrl} className="agenda-staff-avatar" /><span><strong>{person.kind}</strong><em>{compactDateLabel(date)}</em></span></div>)}</div></div>
      <div className="agenda-schedule-body">
        <div className="agenda-schedule-axis" aria-hidden="true">{hours.map(hour => <span key={hour} style={{ top: `${(hour - visibleStart) / span * 100}%` }}>{`${String(Math.floor(hour / 60)).padStart(2, '0')}:00`}</span>)}</div>
        <div className="agenda-schedule-lanes" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>{lanes.map(person => <div className="agenda-schedule-lane" key={person.id} style={{ '--agenda-hours': String(span / 60), '--staff-color': person.color } as CSSProperties}>
          {visibleItems.map(item => <span className={`agenda-schedule-state agenda-schedule-state--${item.status}`} key={`${person.id}-${item.start}-${item.end}`} style={schedulePosition(clockMinutes(item.start), clockMinutes(item.end), visibleStart, visibleEnd)} aria-hidden="true" />)}
          {person.ranges.map(range => <span className="agenda-schedule-availability" key={`${person.id}-${range.start}-${range.end}`} style={schedulePosition(clockMinutes(range.start), clockMinutes(range.end), visibleStart, visibleEnd)} aria-label={`${person.name} disponible de ${rangeLabel(range)}`} />)}
          {localBookings.filter(booking => 'id' in person && person.id !== 'site' && booking.trainerId === person.id).map(booking => <article className={`agenda-schedule-booking agenda-schedule-booking--${booking.status}${expandedBooking === booking.id ? ' agenda-schedule-booking--expanded' : ''}`} key={booking.id} style={schedulePosition(clockMinutes(booking.localStart), clockMinutes(booking.localEnd), visibleStart, visibleEnd)} role="button" tabIndex={0} aria-expanded={expandedBooking === booking.id} onClick={event => { event.stopPropagation(); setExpandedBooking(current => current === booking.id ? undefined : booking.id); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setExpandedBooking(current => current === booking.id ? undefined : booking.id); } }}><span className="agenda-booking-person"><UserAvatar name={booking.memberName} url={booking.memberAvatarUrl} className="agenda-booking-avatar" /><strong>{booking.memberName}</strong></span><span>{booking.localStart}–{booking.localEnd}</span><small>{booking.trainerName} · {bookingStatus(booking.status)}</small></article>)}
        </div>)}</div>
      </div>
    </div>
    {!bookings.length && <Empty>No hay citas reservadas este día.</Empty>}
  </Panel>;
}

function Calendar({ date, month, site, onDateChange, onMonthChange }: {
  date: string;
  month: Temporal.PlainDate;
  site: SuperadminAgenda['site'];
  onDateChange: (value: string) => void;
  onMonthChange: (value: Temporal.PlainDate) => void;
}) {
  const first = month.with({ day: 1 });
  const gridStart = first.subtract({ days: first.dayOfWeek - 1 });
  const days = Array.from({ length: 42 }, (_, index) => gridStart.add({ days: index }));
  return <section className="superadmin-calendar" aria-label="Almanaque de la agenda">
    <div className="calendar-heading">
      <button className="icon-button" type="button" aria-label="Mes anterior" onClick={() => onMonthChange(month.subtract({ months: 1 }))}><ChevronLeft size={20} aria-hidden="true" /></button>
      <strong>{new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month.toString()}T00:00:00Z`))}</strong>
      <button className="icon-button" type="button" aria-label="Mes siguiente" onClick={() => onMonthChange(month.add({ months: 1 }))}><ChevronRight size={20} aria-hidden="true" /></button>
    </div>
    <div className="calendar-grid" role="grid" aria-label="Días del mes">
      {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((day, index) => <span className="calendar-weekday" role="columnheader" key={`${day}-${index}`}>{day}</span>)}
      {days.map(day => {
        const opening = openingForDay(site.openingHours, day.dayOfWeek);
        const inMonth = day.month === month.month;
        const selected = date === day.toString();
        return <button className={`calendar-day agenda-calendar-day${selected ? ' calendar-day--selected' : ''}${opening.length ? ' calendar-day--available' : ' calendar-day--unavailable'}`} type="button" role="gridcell" key={day.toString()} aria-pressed={selected} aria-label={`${plainDateLabel(day.toString())}${opening.length ? `, abierto de ${opening.map(rangeLabel).join(' y ')}` : ', cerrado'}`} onClick={() => onDateChange(day.toString())}>
          <span className={!inMonth ? 'calendar-day--outside' : undefined}>{day.day}</span>
          <span className="calendar-markers" aria-hidden="true">{opening.map(range => <i className="calendar-marker calendar-marker--available" key={`${range.start}-${range.end}`} />)}</span>
        </button>;
      })}
    </div>
    <div className="calendar-legend" aria-label="Información del almanaque"><span><i className="calendar-marker calendar-marker--available" />Día de apertura</span><span><i className="calendar-marker calendar-marker--unavailable" />Día cerrado</span></div>
  </section>;
}

function StaffList({ title, icon, people, empty }: {
  title: string;
  icon: 'trainer' | 'admin';
  people: SuperadminAgenda['trainers'] | SuperadminAgenda['administrators'];
  empty: string;
}) {
  const Icon = icon === 'trainer' ? UserRound : Shield;
  return <Panel title={title} action={<Icon size={21} aria-hidden="true" />}>
    {people.length ? <ul className="agenda-staff-list">{people.map(person => <li key={person.id}>
      <div className="list-main"><UserAvatar name={person.name} url={person.avatarUrl} /><div><strong>{person.name}</strong><span>{'specialty' in person ? person.specialty : person.siteName}</span></div></div>
      <div className="agenda-ranges">{person.ranges.map(range => <span className="pill" key={`${range.start}-${range.end}`}><Clock3 size={14} aria-hidden="true" />{rangeLabel(range)}</span>)}</div>
    </li>)}</ul> : <Empty>{empty}</Empty>}
  </Panel>;
}

export function SuperadminAgenda({ site }: { site: Site }) {
  const initialDate = Temporal.Now.plainDateISO(site.timezone);
  const [date, setDate] = useState(initialDate.toString());
  const [month, setMonth] = useState(initialDate.with({ day: 1 }));
  const [siteId, setSiteId] = useState(site.id);
  const [data, setData] = useState<SuperadminAgenda>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    void api<SuperadminAgenda>(`/agenda?date=${encodeURIComponent(date)}&siteId=${encodeURIComponent(siteId)}`, { signal: controller.signal })
      .then(result => { setData(result); setError(''); })
      .catch(issue => { if (!controller.signal.aborted) setError(messageOf(issue)); });
    return () => controller.abort();
  }, [date, siteId]);

  const selectedSite = data?.site ?? site;
  const openingDayIndexes = weekdays.map((_, index) => index).filter(index => openingForDay(selectedSite.openingHours, index + 1).length > 0);
  const openingDays = openingDayIndexes.map(index => weekdays[index]);
  const closedDays = weekdays.filter((_, index) => !openingDayIndexes.includes(index));
  function chooseDate(value: string) {
    setDate(value);
    const selected = Temporal.PlainDate.from(value);
    if (selected.month !== month.month || selected.year !== month.year) setMonth(selected.with({ day: 1 }));
  }

  return <div className="page-stack superadmin-agenda">
    <Panel title="Almanaque de apertura" action={<CalendarDays size={21} aria-hidden="true" />}>
      {data && data.sites.length > 1 ? <label className="field-narrow">Sede<StyledSelect value={siteId} onChange={event => setSiteId(event.target.value)}>{data.sites.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</StyledSelect></label> : null}
      <p className="agenda-selected-date"><CalendarClock size={17} aria-hidden="true" />{plainDateLabel(date)}</p>
      <Calendar date={date} month={month} site={selectedSite} onDateChange={chooseDate} onMonthChange={setMonth} />
      {error && <Feedback text={error} error />}
      {!data && !error && <Loading label="Consultando la agenda…" />}
    </Panel>
    {data && <>
      <DayTimeline items={data.timeline} bookings={data.bookings} date={data.date} zone={data.site.timezone} opening={data.opening} trainers={data.trainers} administrators={data.administrators} />
      <div className="agenda-summary-grid">
        <Panel title="Horario del gimnasio" action={<Clock3 size={21} aria-hidden="true" />}>
          {data.opening.length ? <div className="agenda-opening-ranges">{data.opening.map(range => <strong key={`${range.start}-${range.end}`}>{rangeLabel(range)}</strong>)}</div> : <Empty>El gimnasio permanece cerrado este día.</Empty>}
          {openingDays.length ? <div className="agenda-opening-days"><span>Días de apertura</span><strong className="agenda-opening-range">{dayRangeLabel(openingDayIndexes)}</strong>{closedDays.length ? <small className="agenda-opening-closed">Días libres: {closedDays.join(', ')}</small> : null}</div> : null}
          <p className="muted">{data.site.name} · {data.site.timezone}</p>
        </Panel>
        <Panel title="Citas de socios" action={<CalendarClock size={21} aria-hidden="true" />}>
          {data.bookings.length ? <ul className="agenda-booking-list">{data.bookings.map(booking => <li key={booking.id}><div><strong>{formatDate(booking.start, data.site.timezone, true)}–{new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: data.site.timezone }).format(new Date(booking.end))}</strong><span>{booking.memberName} · {booking.trainerName}</span></div><span className={`pill${booking.status === 'confirmed' ? '' : ' pill--neutral'}`}>{bookingStatus(booking.status)}</span></li>)}</ul> : <Empty>No hay citas reservadas este día.</Empty>}
        </Panel>
      </div>
      <div className="agenda-summary-grid">
        <StaffList title="Entrenadores trabajando" icon="trainer" people={data.trainers} empty="No hay entrenadores con franja publicada este día." />
        <StaffList title="Administrativos trabajando" icon="admin" people={data.administrators} empty="No hay administradores con horario configurado este día." />
      </div>
    </>}
  </div>;
}
