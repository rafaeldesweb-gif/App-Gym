import { Activity, ChevronDown, CirclePlay, Dumbbell, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { type CSSProperties, type FormEvent, useEffect, useState } from 'react';
import { type Refresh, useAction } from './actions';
import { api, formatDate, messageOf, write } from './api';
import type { DashboardData, FitnessBundleDetail, Preferences, Routine, RoutineItem, TrainingSet } from './types';
import { Empty, Feedback, Loading, Panel, StyledSelect, TextLink } from './ui';

const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

function ExerciseMedia({ item }: { item: RoutineItem }) {
  const [motion, setMotion] = useState(false);
  const demoImage=item.fitnessMediaId?`/api/v1/fitness/media/${item.fitnessMediaId}`:item.demoImage;
  if (!item.startImage && !item.endImage && !demoImage) return null;
  return <div className="exercise-media">
    {motion && demoImage ? <figure><img src={demoImage} alt={`Secuencia de ${item.name}`} /><figcaption>Demostración con movimiento</figcaption></figure> : <>
      {item.startImage && <figure><img src={item.startImage} alt={`Posición inicial de ${item.name}`} loading="lazy" /><figcaption>Posición inicial</figcaption></figure>}
      {item.endImage && <figure><img src={item.endImage} alt={`Posición final de ${item.name}`} loading="lazy" /><figcaption>Posición final</figcaption></figure>}
    </>}
    {demoImage && <button className={`button button--outline button--small${motion ? ' button--playing' : ''}`} type="button" aria-pressed={motion} onClick={() => setMotion(!motion)}>{motion ? 'Reproduciendo' : 'Reproducir demostración'}</button>}
  </div>;
}
function Workout({ routine, refresh }: { routine: Routine; refresh: Refresh }) {
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<Record<string, boolean>>({});
  const [timer, setTimer] = useState(0);
  const [timerName, setTimerName] = useState('');
  const [now, setNow] = useState(Date.now);
  const { busy, message, error, run, setError } = useAction(refresh);
  const remaining = Math.max(0, Math.ceil((timer - now) / 1000));

  useEffect(() => {
    if (!timer) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= timer) window.clearInterval(interval);
    }, 250);
    return () => window.clearInterval(interval);
  }, [timer]);

  function startTimer(duration: number, name: string) {
    const current = Date.now();
    setNow(current);
    setTimer(current + duration * 1000);
    setTimerName(name);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const sets = routine.items.flatMap(item => Array.from({ length: item.sets }, (_, index): TrainingSet | null => {
      const key = `${item.id}-${index}`;
      if (!recorded[key]) return null;
      return { itemId: item.id, reps: Number(values.get(`reps-${key}`)), load: Number(values.get(`load-${key}`)), duration: Number(values.get(`duration-${key}`)) };
    }).filter((set): set is TrainingSet => set !== null));
    if (!sets.length) { setError('Marca al menos una serie realizada.'); return; }
    if (sets.some(set => !set.reps && !set.duration)) { setError('Indica las repeticiones o la duración de cada serie marcada.'); return; }
    if (await run('training', () => write('/training', { routineId: routine.id, note: String(values.get('note')).trim(), sets }), 'Entrenamiento registrado.')) { form.reset(); setRecording(false); setRecorded({}); setTimer(0); }
  }

  return <Panel title={routine.title} action={<Dumbbell size={23} aria-hidden="true" />}>
    <div className="section-meta"><span className="pill">{routine.level}</span><span>{routine.objective}</span><span>{routine.items.length} ejercicios</span><span>{routine.days} {routine.days===1?'día':'días'} de repetición</span></div>
    <Feedback text={message} /><Feedback text={error} error />
    {timer !== 0 && <div className="timer-box"><Timer size={20} aria-hidden="true" /><span role="timer" aria-label={`Descanso de ${timerName}`}>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span><span>{timerName}</span>{remaining === 0 && <span role="status">Descanso terminado</span>}<button type="button" className="link-button" onClick={() => setTimer(0)}>{remaining ? 'Detener' : 'Cerrar'}</button></div>}
    <form className="form workout-form" onSubmit={save}>
      <ol className="exercise-list">{routine.items.map(item => <li key={item.id}><h3>{item.name}</h3><p className="muted">{item.sets} series · {item.reps} repeticiones · {item.rest} s de descanso</p><p>{item.instructions}</p>{item.alternative && <p><strong>Alternativa</strong> {item.alternative}</p>}<ExerciseMedia item={item} />
        {recording && <><div className="training-sets">{Array.from({ length: item.sets }, (_, index) => {
          const key = `${item.id}-${index}`;
          return <fieldset key={key} className="training-set"><legend>Serie {index + 1}</legend><label className="check-label"><input type="checkbox" checked={!!recorded[key]} onChange={event => setRecorded({ ...recorded, [key]: event.target.checked })} />Realizada<span className="sr-only"> de {item.name}, serie {index + 1}</span></label><div className="training-inputs"><label>Repeticiones<input name={`reps-${key}`} type="number" min="0" max="999" defaultValue={Number.isFinite(Number(item.reps)) ? Number(item.reps) : 0} /></label><label>Carga (kg)<input name={`load-${key}`} type="number" min="0" max="1000" step="0.01" defaultValue="0" /></label><label>Duración (s)<input name={`duration-${key}`} type="number" min="0" max="86400" defaultValue="0" /></label></div></fieldset>;
        })}</div><button type="button" className="button button--outline button--small" onClick={() => startTimer(item.rest, item.name)}><Timer size={17} aria-hidden="true" />Iniciar descanso</button></>}
      </li>)}</ol>
      {recording ? <><label>Nota de la sesión (opcional)<textarea name="note" rows={3} maxLength={1000} /></label><div className="actions"><button className="button button--primary" disabled={!!busy}>{busy ? 'Guardando…' : 'Guardar entrenamiento'}</button><button type="button" className="button button--outline" onClick={() => { setRecording(false); setRecorded({}); setTimer(0); }}>Descartar registro</button></div></> : <button className="button button--primary" type="button" onClick={() => setRecording(true)}><CirclePlay size={19} aria-hidden="true" />Iniciar entrenamiento</button>}
    </form>
  </Panel>;
}

export function Training({ data, refresh }: { data: DashboardData; refresh: Refresh }) {
  return <div className="page-stack">{data.routine ? <Workout key={data.routine.id} routine={data.routine} refresh={refresh} /> : <Panel title="Rutina asignada"><Empty>Tu entrenador todavía no te ha asignado una rutina.</Empty><TextLink href="/app/reservas">Reservar entrenamiento</TextLink></Panel>}<Panel title="Historial de entrenamientos"><TrainingHistory sessions={data.sessions} zone={data.site.timezone} /></Panel></div>;
}

export function TrainingHistory({ sessions, zone }: { sessions: DashboardData['sessions']; zone: string }) {
  if (!sessions.length) return <Empty>Tus entrenamientos registrados aparecerán aquí.</Empty>;
  return <TrainingHistoryList sessions={sessions} zone={zone} />;
}

export function TrainingHistoryList({ sessions, zone }: { sessions: DashboardData['sessions']; zone: string }) {
  const [expanded,setExpanded]=useState<string>();
  return <div className="training-history">{sessions.map(session=>{
    const isOpen=expanded===session.id;
    const volume=session.sets.reduce((sum,set)=>sum+set.reps*set.load,0);
    const duration=session.sets.reduce((sum,set)=>sum+set.duration,0);
    return <article className={`training-history-item${isOpen?' training-history-item--open':''}`} key={session.id}>
      <button className="training-history-toggle" type="button" aria-expanded={isOpen} onClick={()=>setExpanded(current=>current===session.id?undefined:session.id)}>
        <span className="training-history-heading"><strong>{session.routineTitle??'Entrenamiento registrado'}</strong><small>{formatDate(session.at,zone,true)}</small></span>
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      {isOpen&&<div className="training-history-results">
        <div className="training-history-summary"><span>{session.sets.length} series</span><span>{decimal.format(volume)} kg de volumen</span>{duration>0&&<span>{duration} s de duración</span>}</div>
        {session.sets.map((set,index)=><div className="training-history-result" key={`${session.id}-${set.itemId}-${index}`}><strong>{set.itemName??'Ejercicio'} · Serie {index+1}</strong><span>{set.reps} repeticiones · {decimal.format(set.load)} kg{set.duration>0?` · ${set.duration} s`:''}</span></div>)}
        {session.note&&<p className="training-history-note"><strong>Nota:</strong> {session.note}</p>}
      </div>}
    </article>;
  })}</div>;
}

type ActivityMetric = { key: 'trainings' | 'sets' | 'volume' | 'maxLoad'; label: string; color: string; unit: string };

const activityMetrics: ActivityMetric[] = [
  { key: 'trainings', label: 'Entrenamientos', color: '#24D6A5', unit: '' },
  { key: 'sets', label: 'Series registradas', color: 'var(--theme-chart-accent)', unit: '' },
  { key: 'volume', label: 'Volumen registrado', color: '#7DE8FF', unit: ' kg' },
  { key: 'maxLoad', label: 'Mayor carga de una serie', color: '#FF8D70', unit: ' kg' },
];

function zonedDayKey(value: string, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function buildActivityDays(period: number, zone: string) {
  const todayKey = zonedDayKey(new Date().toISOString(), zone);
  const today = new Date(`${todayKey}T12:00:00Z`);
  return Array.from({ length: period }, (_, index) => {
    const date = new Date(today.getTime() - (period - 1 - index) * 86400000);
    return {
      key: date.toISOString().slice(0, 10),
      label: new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(date).replace('.', ''),
    };
  });
}

function activityValue(value: number, metric: ActivityMetric) {
  return `${decimal.format(value)}${metric.unit}`;
}

export function ActivityTimelineChart({ sessions, period, zone }: { sessions: DashboardData['sessions']; period: number; zone: string }) {
  const days = buildActivityDays(period, zone).map(day => {
    const daySessions = sessions.filter(session => zonedDayKey(session.at, zone) === day.key);
    const sets = daySessions.flatMap(session => session.sets);
    return {
      ...day,
      trainings: daySessions.length,
      sets: sets.length,
      volume: sets.reduce((sum, set) => sum + set.reps * set.load, 0),
      maxLoad: sets.length ? Math.max(...sets.map(set => set.load)) : 0,
    };
  });
  const width = 1000;
  const height = 300;
  const plot = { left: 34, right: 18, top: 24, bottom: 46 };
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const x = (index: number) => days.length === 1 ? plot.left + plotWidth / 2 : plot.left + index * plotWidth / (days.length - 1);
  const pathFor = (metric: ActivityMetric) => {
    const maximum = Math.max(1, ...days.map(day => day[metric.key]));
    return days.map((day, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${(plot.top + plotHeight - (day[metric.key] / maximum) * plotHeight).toFixed(2)}`).join(' ');
  };
  const statValues = {
    trainings: days.reduce((sum, day) => sum + day.trainings, 0),
    sets: days.reduce((sum, day) => sum + day.sets, 0),
    volume: days.reduce((sum, day) => sum + day.volume, 0),
    maxLoad: Math.max(0, ...days.map(day => day.maxLoad)),
  };
  const hasLoad = days.some(day => day.maxLoad > 0);
  const labelIndexes = [...new Set([0, Math.floor((days.length - 1) / 2), days.length - 1])];
  const chartTitle = `Actividad de los últimos ${period} días`;

  return <div className="progress-activity" aria-label={chartTitle}>
    <div className="progress-activity-heading"><div><h3>Actividad por días</h3><p className="muted">Cada color muestra la evolución relativa de una métrica.</p></div><div className="progress-activity-stats">{activityMetrics.map(metric => <div key={metric.key}><span style={{ '--metric-color': metric.color } as CSSProperties}>{metric.label}</span><strong>{metric.key === 'maxLoad' && !hasLoad ? 'Sin datos' : activityValue(statValues[metric.key], metric)}</strong></div>)}</div></div>
    <div className="progress-activity-legend">{activityMetrics.map(metric => <span key={metric.key}><i style={{ backgroundColor: metric.color }} />{metric.label}</span>)}</div>
    <div className="progress-activity-plot">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="activity-chart-title activity-chart-description" preserveAspectRatio="none">
        <title id="activity-chart-title">{chartTitle}</title>
        <desc id="activity-chart-description">Gráfica de líneas con entrenamientos, series, volumen y mayor carga registrados por día.</desc>
        {[0, 25, 50, 75, 100].map(level => { const y = plot.top + plotHeight - level / 100 * plotHeight; return <g key={level}><line className="progress-activity-gridline" x1={plot.left} x2={width - plot.right} y1={y} y2={y} /><text className="progress-activity-gridlabel" x={plot.left - 10} y={y + 4} textAnchor="end">{level}%</text></g>; })}
        {activityMetrics.map(metric => <path key={metric.key} className="progress-activity-line" d={pathFor(metric)} stroke={metric.color} />)}
        {activityMetrics.map(metric => { const maximum = Math.max(1, ...days.map(day => day[metric.key])); return days.map((day, index) => <circle key={`${metric.key}-${day.key}`} className="progress-activity-point" cx={x(index)} cy={plot.top + plotHeight - (day[metric.key] / maximum) * plotHeight} r={days.length > 45 ? 2 : 3.5} fill={metric.color}><title>{`${day.label}: ${metric.label} ${activityValue(day[metric.key], metric)}`}</title></circle>); })}
        {labelIndexes.map(index => <text key={days[index].key} className="progress-activity-axislabel" x={x(index)} y={height - 13} textAnchor={index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle'}>{days[index].label}</text>)}
      </svg>
    </div>
  </div>;
}

type MeasurementMetric = { key: 'weight' | 'waist' | 'height'; label: string; unit: string; color: string };

const measurementMetrics: MeasurementMetric[] = [
  { key: 'weight', label: 'Peso', unit: 'kg', color: '#24D6A5' },
  { key: 'waist', label: 'Cintura', unit: 'cm', color: 'var(--theme-chart-accent)' },
  { key: 'height', label: 'Altura', unit: 'cm', color: '#7DE8FF' },
];

function measurementDayLabel(value: string, zone: string) {
  return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', timeZone: zone }).format(new Date(value)).replace('.', '');
}

function MeasurementMiniChart({ records, metric, zone }: { records: DashboardData['progress']; metric: MeasurementMetric; zone: string }) {
  const points = records.filter(record => record[metric.key] != null).sort((a, b) => a.at.localeCompare(b.at));
  const width = 1000;
  const height = 220;
  const plot = { left: 88, right: 20, top: 20, bottom: 42 };
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const values = points.map(record => record[metric.key] as number);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const spread = Math.max(rawMax - rawMin, metric.key === 'weight' ? 1 : 2);
  const min = Math.max(0, rawMin - spread * .2);
  const max = rawMax + spread * .2;
  const x = (index: number) => points.length === 1 ? plot.left + plotWidth / 2 : plot.left + index * plotWidth / (points.length - 1);
  const y = (value: number) => plot.top + plotHeight - ((value - min) / (max - min)) * plotHeight;
  const path = points.map((record, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${y(record[metric.key] as number).toFixed(2)}`).join(' ');
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const titleId = `measurement-chart-${metric.key}-title`;
  const descriptionId = `measurement-chart-${metric.key}-description`;

  return <article className="progress-measurement-chart">
    <div className="progress-measurement-heading"><strong style={{ '--metric-color': metric.color } as CSSProperties}>{metric.label}</strong><span>{decimal.format(values[values.length - 1])} {metric.unit}</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${titleId} ${descriptionId}`} preserveAspectRatio="none">
      <title id={titleId}>{`${metric.label} por días`}</title>
      <desc id={descriptionId}>{`Evolución de ${metric.label.toLowerCase()} en ${points.length} registros.`}</desc>
      {[0, 50, 100].map(level => { const lineY = plot.top + plotHeight - level / 100 * plotHeight; const value = min + (max - min) * level / 100; return <g key={level}><line className="progress-measurement-gridline" x1={plot.left} x2={width - plot.right} y1={lineY} y2={lineY} /><text className="progress-measurement-value" x={plot.left - 10} y={lineY + 4} textAnchor="end">{decimal.format(value)}</text></g>; })}
      <path className="progress-measurement-line" d={path} stroke={metric.color} />
      {points.map((record, index) => <circle key={record.id} className="progress-measurement-point" cx={x(index)} cy={y(record[metric.key] as number)} r={points.length > 12 ? 3 : 4} fill={metric.color}><title>{`${formatDate(record.at, zone)}: ${decimal.format(record[metric.key] as number)} ${metric.unit}`}</title></circle>)}
      {labelIndexes.map(index => <text key={points[index].id} className="progress-measurement-axislabel" x={x(index)} y={height - 12} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}>{measurementDayLabel(points[index].at, zone)}</text>)}
    </svg>
  </article>;
}

export function MeasurementsTimelineChart({ records, zone }: { records: DashboardData['progress']; zone: string }) {
  const waistMetric = measurementMetrics.find(metric => metric.key === 'waist')!;
  const hasWaist = records.some(record => record.waist != null);
  return <div className="progress-measurements" aria-label="Evolución de medidas por días">
    <div className="progress-measurements-heading"><div><h3>Evolución de medidas</h3><p className="muted">Cintura (cm) en función de los días.</p></div></div>
    {hasWaist ? <MeasurementMiniChart records={records} metric={waistMetric} zone={zone} /> : <Empty>No hay medidas de cintura registradas en este periodo.</Empty>}
  </div>;
}

export function WeightTimelineChart({ records, zone }: { records: DashboardData['progress']; zone: string }) {
  const weightMetric = measurementMetrics[0];
  const hasWeight = records.some(record => record.weight != null);
  return <div className="progress-measurements" aria-label="Evolución del peso por días">
    <div className="progress-measurements-heading"><div><h3>Evolución del peso</h3><p className="muted">Peso (kg) en función de los días.</p></div></div>
    {hasWeight ? <MeasurementMiniChart records={records} metric={weightMetric} zone={zone} /> : <Empty>No hay peso registrado en este periodo.</Empty>}
  </div>;
}

export function ProgressView({ data, refresh }: { data: DashboardData; refresh: Refresh }) {
  const [preference, setPreference] = useState<boolean>();
  const [prefError, setPrefError] = useState('');
  const [deleting, setDeleting] = useState('');
  const [period, setPeriod] = useState(30);
  const [editingHeight, setEditingHeight] = useState(false);
  const [heightDraft, setHeightDraft] = useState('');
  const { busy, message, error, run, setError } = useAction(refresh);
  useEffect(() => {
    const controller = new AbortController();
    void api<Preferences>('/preferences', { signal: controller.signal }).then(value => setPreference(value.progress)).catch(issue => { if (!controller.signal.aborted) setPrefError(messageOf(issue)); });
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const weight = Number(values.get('weight'));
    const waist = Number(values.get('waist'));
    if (!weight && !waist) { setError('Introduce el peso o la cintura.'); return; }
    if (await run('measure', () => write('/progress', { ...(weight ? { weight } : {}), ...(waist ? { waist } : {}) }), 'Medidas guardadas.')) form.reset();
  }

  async function saveHeight(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const height = Number(new FormData(event.currentTarget).get('height'));
    if (!height) { setError('Introduce una altura válida.'); return; }
    const heightRecord = [...data.progress].filter(item => item.height != null).sort((a, b) => b.at.localeCompare(a.at))[0];
    const saved = await run('height', () => heightRecord ? write(`/progress/${heightRecord.id}`, { height }, 'PATCH') : write('/progress', { height }), 'Altura guardada.');
    if (saved) setEditingHeight(false);
  }

  const start = Date.now() - period * 86400000;
  const sessions = data.sessions.filter(item => Date.parse(item.at) >= start);
  const records = data.progress.filter(item => Date.parse(item.at) >= start);
  const measurementRecords = records.filter(item => item.weight != null || item.waist != null);
  const heightRecord = [...data.progress].filter(item => item.height != null).sort((a, b) => b.at.localeCompare(a.at))[0];
  const heightValue = heightRecord?.height;
  return <div className="page-stack"><Panel title="Resumen de actividad" action={<Activity size={21} aria-hidden="true" />}>
    <label className="field-narrow standalone-label">Periodo<StyledSelect value={period} onChange={event => setPeriod(Number(event.target.value))}><option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option></StyledSelect></label>
    <ActivityTimelineChart sessions={sessions} period={period} zone={data.site.timezone} />
    <p className="muted">El volumen es la suma de las repeticiones por la carga registrada en cada serie.</p>
    </Panel><Panel title="Medidas personales" action={<div className="progress-height-summary"><span>{heightValue == null ? 'Altura sin registrar' : `Altura: ${decimal.format(heightValue)} cm`}</span><button className="progress-height-edit" type="button" aria-label={heightValue == null ? 'Añadir altura' : 'Editar altura'} aria-expanded={editingHeight} onClick={() => { setHeightDraft(heightValue == null ? '' : String(heightValue)); setEditingHeight(value => !value); }}><Pencil size={14} aria-hidden="true" /></button></div>}>
    <Feedback text={message} /><Feedback text={error || prefError} error />
    {preference === undefined && !prefError && <Loading label="Consultando tu autorización…" />}
    {preference === false && <><Empty>El seguimiento de medidas es opcional.</Empty><TextLink href="/app/ajustes">Gestionar autorización en ajustes</TextLink></>}
    {editingHeight && <form className="progress-height-editor" onSubmit={saveHeight}><label>Altura (cm)<input name="height" type="number" min="50" max="300" step="0.1" value={heightDraft} onChange={event => setHeightDraft(event.target.value)} required /></label><div className="inline-actions"><button className="button button--primary button--small" disabled={busy === 'height'}>Guardar altura</button><button className="button button--outline button--small" type="button" onClick={() => setEditingHeight(false)}>Cancelar</button></div></form>}
    {preference === true && <form className="form progress-measurement-form" onSubmit={save}><div className="field-grid"><label>Peso (kg)<input name="weight" type="number" min="20" max="500" step="0.1" /></label><label>Cintura (cm)<input name="waist" type="number" min="25" max="400" step="0.1" /></label></div><button className="button button--primary" disabled={!!busy}>Guardar medidas</button></form>}
    {measurementRecords.length > 0 && <><MeasurementsTimelineChart records={measurementRecords} zone={data.site.timezone} /><WeightTimelineChart records={measurementRecords} zone={data.site.timezone} /></>}
    {measurementRecords.length ? <div className="table-scroll"><table><caption>Medidas en los últimos {period} días</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Peso</th><th scope="col">Cintura</th><th scope="col">Acción</th></tr></thead><tbody>{measurementRecords.map(item => <tr key={item.id}><th scope="row">{formatDate(item.at, data.site.timezone)}</th><td>{item.weight == null ? '—' : `${decimal.format(item.weight)} kg`}</td><td>{item.waist == null ? '—' : `${decimal.format(item.waist)} cm`}</td><td>{deleting === item.id ? <button className="link-button danger-text" type="button" disabled={!!busy} onClick={() => { void run(item.id, () => write(`/progress/${item.id}`, undefined, 'DELETE'), 'Medida eliminada.').then(() => setDeleting('')); }}>Confirmar borrado</button> : <button type="button" className="icon-button progress-delete-button" aria-label={`Eliminar medida de ${formatDate(item.at, data.site.timezone)}`} onClick={() => setDeleting(item.id)}><Trash2 size={18} /></button>}</td></tr>)}</tbody></table></div> : <Empty>No hay medidas registradas para este periodo.</Empty>}
  </Panel></div>;
}

const routineLevel=(level:string)=>level==='Principiante'?'Inicial':level==='Moderado'?'Intermedio':'Avanzado';

export function RoutineEditor({ data, refresh, fitnessBundleId }: { data: DashboardData; refresh: Refresh; fitnessBundleId?: string }) {
  const [rows, setRows] = useState([0]);
  const [key, setKey] = useState(1);
  const [formKey, setFormKey] = useState(0);
  const [fitnessDetail, setFitnessDetail] = useState<FitnessBundleDetail>();
  const [fitnessIssue, setFitnessIssue] = useState('');
  const { busy, error, message, run } = useAction(refresh);
  useEffect(() => {
    if (!fitnessBundleId) { setFitnessDetail(undefined); setFitnessIssue(''); return; }
    const controller = new AbortController();
    setFitnessIssue('');
    void api<FitnessBundleDetail>(`/fitness/library/${fitnessBundleId}`, { signal: controller.signal }).then(detail => {
      if (controller.signal.aborted) return;
      setFitnessDetail(detail);
      setRows(detail.workout.items.map((_, index) => index));
      setKey(detail.workout.items.length);
      setFormKey(value => value + 1);
    }).catch(errorValue => { if (!controller.signal.aborted) setFitnessIssue(messageOf(errorValue)); });
    return () => controller.abort();
  }, [fitnessBundleId]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const text = (name: string) => String(fields.get(name) ?? '').trim();
    const items = rows.map(row => ({ name: text(`exercise-${row}`), sets: Number(fields.get(`sets-${row}`)), reps: Number(fields.get(`reps-${row}`)), rest: Number(fields.get(`rest-${row}`)), instructions: text(`instructions-${row}`), alternative: text(`alternative-${row}`), ...(text(`fitness-media-${row}`)?{fitnessMediaId:text(`fitness-media-${row}`)}:{}), ...(Number(fields.get(`duration-${row}`))>0?{duration:Number(fields.get(`duration-${row}`))}:{}), ...(Number(fields.get(`effort-${row}`))>0?{effort:Number(fields.get(`effort-${row}`))}:{}) }));
    if (await run('routine', () => write('/routines', { memberId: text('member'), title: text('title'), level: text('level'), objective: text('objective'), days: Number(fields.get('days')), ...(fitnessDetail?{fitnessBundleId:fitnessDetail.id}:{}), items }), 'Rutina asignada.')) { form.reset(); setRows([0]); setFitnessDetail(undefined); setFormKey(value => value + 1); }
  }
  return <Panel title="Crear y asignar una rutina">{!data.members.length ? <Empty>No tienes socios asignados.</Empty> : <form className="form" key={formKey} onSubmit={save}>
    {fitnessIssue&&<Feedback text={fitnessIssue} error/>}{fitnessDetail&&<Feedback text={`Rutina cargada desde Biblioteca Fitness: ${fitnessDetail.workout.template.nameEs}. Puedes editarla antes de asignarla.`}/>}<div className="field-grid"><label>Socio<StyledSelect name="member" required><option value="">Elige un socio</option>{data.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</StyledSelect></label><label>Título<input name="title" maxLength={100} defaultValue={fitnessDetail?.workout.template.nameEs??''} required /></label><label>Nivel<StyledSelect name="level" defaultValue={fitnessDetail?routineLevel(fitnessDetail.level):'Inicial'}><option>Inicial</option><option>Intermedio</option><option>Avanzado</option></StyledSelect></label><label>Objetivo<input name="objective" maxLength={120} defaultValue={fitnessDetail?.goal??''} required /></label><label>Días de repetición<input name="days" type="number" min="1" max="7" defaultValue={fitnessDetail?.workout.template.daysPerWeek??3} required /></label></div>
    {rows.map((row, index) => { const imported=fitnessDetail?.workout.items[index]; const exercise=imported?.exercise; return <fieldset className="edit-group" key={row}><legend>Ejercicio {index + 1}</legend><div className="form"><label>Nombre del ejercicio<input name={`exercise-${row}`} maxLength={120} defaultValue={exercise?.nameEs??''} required /></label><div className="field-grid field-grid--three"><label>Series<input type="number" name={`sets-${row}`} min="1" max="12" defaultValue={imported?.sets??3} required /></label><label>Repeticiones<input type="number" name={`reps-${row}`} min="1" max="200" defaultValue={imported?.repsMin??1} required /></label><label>Descanso (s)<input type="number" name={`rest-${row}`} min="0" max="900" defaultValue={imported?.restSeconds??60} required /></label></div><label>Instrucciones<textarea name={`instructions-${row}`} rows={2} maxLength={600} defaultValue={exercise?.instructionsEs??''} required /></label><label>Alternativa<input name={`alternative-${row}`} maxLength={250} defaultValue={imported?.alternative?.nameEs??''} /></label>{imported?.durationSeconds&&<input type="hidden" name={`duration-${row}`} value={imported.durationSeconds} />}{exercise?.demoMediaId&&<input type="hidden" name={`fitness-media-${row}`} value={exercise.demoMediaId} />}{imported?.targetRpe&&<input type="hidden" name={`effort-${row}`} value={imported.targetRpe} />}{rows.length > 1 && <button type="button" className="link-button danger-text" onClick={() => setRows(rows.filter(value => value !== row))}>Eliminar ejercicio {index + 1}</button>}</div></fieldset>; })}
    <Feedback text={message} /><Feedback text={error} error /><div className="actions"><button type="button" className="button button--outline" onClick={() => { setRows([...rows, key]); setKey(key + 1); }}><Plus size={18} aria-hidden="true" />Añadir ejercicio</button><button className="button button--primary" disabled={!!busy}>{busy ? 'Asignando…' : 'Asignar rutina'}</button></div>
  </form>}</Panel>;
}

