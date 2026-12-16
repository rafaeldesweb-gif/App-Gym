import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock3, RotateCcw, Search, XCircle } from 'lucide-react';
import { api, formatDate, messageOf } from './api';
import type { Role, User } from './types';
import { Empty, Feedback, Loading, Panel } from './ui';

type AccessKind = 'member_entry' | 'member_exit' | 'staff_entry' | 'staff_exit';
type Person = { id: string; name: string; role: Role };
type AccessReport = {
  events: { id: string; userId: string; kind: AccessKind; method: 'qr' | 'manual'; at: string; person: Person }[];
};
const kindLabels: Record<AccessKind, string> = {
  member_entry: 'Entrada', member_exit: 'Salida', staff_entry: 'Entrada', staff_exit: 'Salida',
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const hourOf = (value: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(new Date(value)));

function AccessChart({ events }: { events: AccessReport['events'] }) {
  const entries = Array.from({ length: 24 }, (_, hour) => events.filter(event => event.kind.endsWith('entry') && hourOf(event.at) === hour).length);
  const exits = Array.from({ length: 24 }, (_, hour) => events.filter(event => event.kind.endsWith('exit') && hourOf(event.at) === hour).length);
  const maximum = Math.max(1, ...entries, ...exits);
  const left = 34;
  const top = 18;
  const chartHeight = 142;
  const chartWidth = 680;
  const slot = chartWidth / 24;
  const barWidth = Math.max(3, slot * .24);
  const y = (value: number) => top + chartHeight - (value / maximum) * chartHeight;
  return <div className="access-chart-wrap">
    <svg className="access-chart" viewBox="0 0 740 205" role="img" aria-label={`Ingresos y salidas por hora: ${events.length} registros`}>
      {[0, .5, 1].map((fraction, index) => <line key={index} className="access-chart-grid" x1={left} x2={left + chartWidth} y1={top + chartHeight * fraction} y2={top + chartHeight * fraction} />)}
      {entries.map((value, hour) => <g key={hour}><rect className="access-chart-entry" x={left + hour * slot + slot * .19} y={y(value)} width={barWidth} height={Math.max(0, top + chartHeight - y(value))} rx="2"><title>{`${hour}:00 · ${value} entradas`}</title></rect><rect className="access-chart-exit" x={left + hour * slot + slot * .53} y={y(exits[hour])} width={barWidth} height={Math.max(0, top + chartHeight - y(exits[hour]))} rx="2"><title>{`${hour}:00 · ${exits[hour]} salidas`}</title></rect>{hour % 3 === 0 && <text className="access-chart-label" x={left + hour * slot + slot / 2} y="184" textAnchor="middle">{String(hour).padStart(2, '0')}h</text>}</g>)}
    </svg>
    <div className="access-chart-legend"><span><i className="access-chart-key access-chart-key--entry" />Entradas</span><span><i className="access-chart-key access-chart-key--exit" />Salidas</span></div>
  </div>;
}

export function AccessControl(_props: { user: User }) {
  const currentDay = today();
  const [from, setFrom] = useState(currentDay);
  const [to, setTo] = useState(currentDay);
  const [draftFrom, setDraftFrom] = useState(currentDay);
  const [draftTo, setDraftTo] = useState(currentDay);
  const [report, setReport] = useState<AccessReport>();
  const [error, setError] = useState('');

  async function load() {
    setError('');
    setReport(await api<AccessReport>(`/access/report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`));
  }

  useEffect(() => { void load().catch(issue => setError(messageOf(issue))); }, [from, to]);

  function applyDateSearch(event: FormEvent) {
    event.preventDefault();
    setFrom(draftFrom);
    setTo(draftTo);
  }

  return <div className="page-stack access-control-page">
    <Panel title="Ingresos y salidas registradas" action={<Clock3 size={22} aria-hidden="true" />}>
      <p className="muted">Consulta los accesos registrados hoy. La búsqueda por fecha es opcional.</p>
      <div className="access-current-day"><strong>{new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' }).format(new Date())}</strong><button className="button button--outline button--small" type="button" onClick={() => void load().catch(issue => setError(messageOf(issue)))}><RotateCcw size={16} aria-hidden="true" />Actualizar</button></div>
      <details className="access-date-search"><summary><Search size={16} aria-hidden="true" />Buscar por fecha</summary><form onSubmit={applyDateSearch}><label>Desde<input type="date" value={draftFrom} onChange={event => setDraftFrom(event.target.value)} /></label><label>Hasta<input type="date" value={draftTo} onChange={event => setDraftTo(event.target.value)} /></label><button className="button button--outline button--small" type="submit">Aplicar búsqueda</button></form></details>
      <Feedback text={error} error />
      {!report ? <Loading label="Consultando ingresos y salidas…" /> : <><AccessChart events={report.events} />{report.events.length ? <ul className="data-list access-event-list">{report.events.map(event => <li key={event.id}><span className="access-event-icon">{event.kind.endsWith('entry') ? <CheckCircle2 size={18} aria-hidden="true" /> : <XCircle size={18} aria-hidden="true" />}</span><div><strong>{event.person.name}</strong><p>{event.person.role} · {kindLabels[event.kind]} · {event.method === 'qr' ? 'QR' : 'Manual'}</p></div><time dateTime={event.at}>{formatDate(event.at, 'Europe/Madrid', true)}</time></li>)}</ul> : <Empty>No hay ingresos ni salidas registradas en el periodo elegido.</Empty>}</>}
    </Panel>
  </div>;
}
