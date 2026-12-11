import { Temporal } from '@js-temporal/polyfill';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Site, Slot } from './types';

export type AppointmentChoice = { slotId: string; start: string; end: string };
type TimeState = 'available' | 'reserved' | 'unavailable';
export type OpeningRange = { start: number; end: number };
type TimeOption = AppointmentChoice & { label: string; state: TimeState };

const weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-ES');

function daysInLine(prefix: string) {
  const normalized = normalize(prefix);
  const found = weekdays.flatMap((day, index) => {
    const position = normalized.indexOf(normalize(day));
    return position < 0 ? [] : [{ index, position }];
  }).sort((a, b) => a.position - b.position);
  if (!found.length) return weekdays.map((_, index) => index);
  if (/\ba\b/.test(normalized) && found.length >= 2) {
    const first = found[0].index;
    const last = found[found.length - 1].index;
    const result = [first];
    for (let day = first; day !== last;) {
      day = (day + 1) % 7;
      result.push(day);
    }
    return result;
  }
  return [...new Set(found.map(item => item.index))];
}

export function openingSchedule(hours: Site['openingHours']) {
  const lines = typeof hours === 'string'
    ? hours.split(/\r?\n/)
    : Array.isArray(hours)
      ? hours
      : Object.entries(hours).map(([day, value]) => `${day}: ${value}`);
  const schedule = new Map<number, OpeningRange[]>();
  for (const line of lines) {
    const match = /(\d{1,2}):([0-5]\d)\s*[–—-]\s*(\d{1,2}):([0-5]\d)/.exec(line);
    if (!match) continue;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    if (start >= end) continue;
    for (const day of daysInLine(line.slice(0, match.index))) {
      schedule.set(day, [...(schedule.get(day) ?? []), { start, end }]);
    }
  }
  return schedule;
}

function localDateTime(date: string, minute: number, zone: string) {
  const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  try {
    return Temporal.PlainDateTime.from(`${date}T${time}`)
      .toZonedDateTime(zone, { disambiguation: 'reject' })
      .toInstant()
      .toString();
  } catch {
    return undefined;
  }
}

function overlaps(first: { start: string; end: string }, second: { start: string; end: string }) {
  return first.start < second.end && second.start < first.end;
}

function formatTime(value: string, zone: string) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function formatDay(value: Temporal.PlainDate, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'UTC' }).format(new Date(`${value.toString()}T00:00:00Z`));
}

function optionsForDay(
  date: Temporal.PlainDate,
  ranges: OpeningRange[],
  slots: Slot[],
  duration: number,
  zone: string,
): TimeOption[] {
  const result = new Map<string, TimeOption>();
  for (const range of ranges) {
    const firstHour = Math.ceil(range.start / 60) * 60;
    for (let minute = firstHour; minute + duration <= range.end; minute += 60) {
      const start = localDateTime(date.toString(), minute, zone);
      if (!start || Date.parse(start) <= Date.now()) continue;
      const end = new Date(Date.parse(start) + duration * 60_000).toISOString();
      const slot = slots.find(item => item.start <= start && end <= item.end);
      const blocked = slot?.blocked?.some(item => overlaps(item, { start, end })) ?? false;
      const reserved = slot?.occupied?.some(item => overlaps(item, { start, end })) ?? false;
      const state: TimeState = !slot || blocked ? 'unavailable' : reserved ? 'reserved' : 'available';
      result.set(start, {
        slotId: slot?.id ?? '',
        start,
        end,
        label: formatTime(start, zone),
        state,
      });
    }
  }
  return [...result.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export function AppointmentCalendar({
  slots,
  zone,
  openingHours,
  duration,
  value,
  onChange,
}: {
  slots: Slot[];
  zone: string;
  openingHours: Site['openingHours'];
  duration: number;
  value: AppointmentChoice | null;
  onChange: (choice: AppointmentChoice | null) => void;
}) {
  const today = Temporal.Now.plainDateISO(zone);
  const lastDay = today.add({ days: 180 });
  const [month, setMonth] = useState(today.with({ day: 1 }));
  const [selectedDay, setSelectedDay] = useState<string>();
  const schedule = useMemo(() => openingSchedule(openingHours), [openingHours]);
  const gridStart = month.subtract({ days: month.dayOfWeek - 1 });
  const days = Array.from({ length: 42 }, (_, index) => gridStart.add({ days: index }));
  const selectedDate = selectedDay ? Temporal.PlainDate.from(selectedDay) : undefined;
  const selectedOptions = selectedDate
    ? optionsForDay(selectedDate, schedule.get(selectedDate.dayOfWeek % 7) ?? [], slots, duration, zone)
    : [];
  const monthLabel = formatDay(month, { month: 'long', year: 'numeric' });
  const canGoBack = Temporal.PlainDate.compare(month, today.with({ day: 1 })) > 0;
  const canGoForward = Temporal.PlainDate.compare(month.add({ months: 1 }), lastDay.with({ day: 1 })) <= 0;

  function dayOptions(date: Temporal.PlainDate) {
    return optionsForDay(date, schedule.get(date.dayOfWeek % 7) ?? [], slots, duration, zone);
  }

  function chooseDay(date: Temporal.PlainDate) {
    setSelectedDay(date.toString());
    onChange(null);
  }

  return <section className="appointment-calendar" aria-label="Calendario de disponibilidad">
    <div className="calendar-heading">
      <button className="icon-button" type="button" aria-label="Mes anterior" disabled={!canGoBack} onClick={() => setMonth(month.subtract({ months: 1 }))}><ChevronLeft size={20} aria-hidden="true" /></button>
      <strong>{monthLabel}</strong>
      <button className="icon-button" type="button" aria-label="Mes siguiente" disabled={!canGoForward} onClick={() => setMonth(month.add({ months: 1 }))}><ChevronRight size={20} aria-hidden="true" /></button>
    </div>
    <div className="calendar-grid" role="grid" aria-label={monthLabel}>
      {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((day, index) => <span className="calendar-weekday" role="columnheader" key={`${day}-${index}`}>{day}</span>)}
      {days.map(date => {
        const inMonth = date.month === month.month;
        const inRange = Temporal.PlainDate.compare(date, today) >= 0 && Temporal.PlainDate.compare(date, lastDay) <= 0;
        const options = inMonth && inRange ? dayOptions(date) : [];
        const states = new Set(options.map(option => option.state));
        const state = states.has('available') ? 'available' : states.has('reserved') ? 'reserved' : options.length ? 'unavailable' : 'closed';
        const disabled = !inMonth || !inRange || state === 'closed';
        const pressed = selectedDay === date.toString();
        return <button
          className={`calendar-day calendar-day--${state}${pressed ? ' calendar-day--selected' : ''}`}
          type="button"
          role="gridcell"
          key={date.toString()}
          data-date={date.toString()}
          disabled={disabled}
          aria-pressed={pressed}
          aria-label={`${formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}${states.size ? `: ${[...states].join(', ')}` : ': cerrado'}`}
          onClick={() => chooseDay(date)}
        >
          <span>{date.day}</span>
          <span className="calendar-markers" aria-hidden="true">
            {[...states].map(item => <i className={`calendar-marker calendar-marker--${item}`} key={item} />)}
          </span>
        </button>;
      })}
    </div>
    <div className="calendar-legend" aria-label="Estados de las horas">
       <span><i className="calendar-marker calendar-marker--available" />En uso / disponible</span>
      <span><i className="calendar-marker calendar-marker--reserved" />Reservada</span>
       <span><i className="calendar-marker calendar-marker--unavailable" />No disponible</span>
    </div>
    {selectedDate && <fieldset className="calendar-time-field">
      <legend>{formatDay(selectedDate, { weekday: 'long', day: 'numeric', month: 'long' })}</legend>
      {selectedOptions.length
        ? <>
          <p className="calendar-time-hint">Selecciona la hora de inicio de tu cita.</p>
          <div className="calendar-times">{selectedOptions.map(option => <button
          className={`calendar-time calendar-time--${option.state}${value?.start === option.start ? ' calendar-time--selected' : ''}`}
          type="button"
          key={option.start}
          disabled={option.state !== 'available'}
          aria-pressed={value?.start === option.start}
           aria-label={`${option.label} ${duration} min, ${option.state === 'available' ? 'disponible' : option.state === 'reserved' ? 'reservada' : 'sin disponibilidad'}`}
          onClick={() => onChange({ slotId: option.slotId, start: option.start, end: option.end })}
          >{option.label}</button>)}</div>
        </>
        : <p className="muted">El gimnasio está cerrado ese día.</p>}
    </fieldset>}
  </section>;
}
