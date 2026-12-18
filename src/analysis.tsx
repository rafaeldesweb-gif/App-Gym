import {BarChart3, CircleDollarSign, ClipboardCheck, LogIn, UserRound, UsersRound} from 'lucide-react';
import {formatMoney} from './api';
import type {DashboardData} from './types';

type AnalysisData=NonNullable<DashboardData['analysis']>;
type SeriesKey='members'|'paidMembers'|'unpaidMembers'|'bookings'|'income';
type ChartProps={title:string;description:string;values:number[];labels:string[];color:string;format?:(value:number)=>string;icon:typeof UsersRound;secondary?:{values:number[];label:string;color:string}};

function Chart({title,description,values,labels,color,format=value=>String(value),icon:Icon,secondary}:ChartProps) {
  const allValues=secondary?[...values,...secondary.values]:values;
  const max=Math.max(1,...allValues);
  const width=640;
  const height=190;
  const pad={top:18,right:16,bottom:28,left:16};
  const x=(index:number)=>pad.left+(width-pad.left-pad.right)*(labels.length<2?0.5:index/(labels.length-1));
  const y=(value:number)=>height-pad.bottom-(height-pad.top-pad.bottom)*(value/max);
  const points=(items:number[])=>items.map((value,index)=>`${x(index)},${y(value)}`).join(' ');
  const grid=[0,.5,1].map(r=>height-pad.bottom-(height-pad.top-pad.bottom)*r);
  return <article className="analysis-card">
    <header className="analysis-card__header"><span className="analysis-card__icon"><Icon size={18} aria-hidden="true"/></span><div><h3>{title}</h3><p>{description}</p></div></header>
    <div className="analysis-chart-wrap">
      <svg className="analysis-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}: ${values.map((value,index)=>`${labels[index]} ${format(value)}`).join(', ')}`}>
        {grid.map((line,index)=><line key={index} x1={pad.left} x2={width-pad.right} y1={line} y2={line} className="analysis-grid-line"/>)}
        <polyline points={points(values)} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
        {values.map((value,index)=><circle key={index} cx={x(index)} cy={y(value)} r="3.5" fill={color}/>) }
        {secondary&&<><polyline points={points(secondary.values)} fill="none" stroke={secondary.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="7 6"/>{secondary.values.map((value,index)=><circle key={index} cx={x(index)} cy={y(value)} r="3" fill={secondary.color}/>)}</>}
        {labels.filter((_,index)=>index===0||index===labels.length-1||index===Math.floor(labels.length/2)).map((label,index,array)=><text key={`${label}-${index}`} x={x(index===0?0:index===array.length-1?labels.length-1:Math.floor(labels.length/2))} y={height-7} textAnchor={index===0?'start':index===array.length-1?'end':'middle'} className="analysis-axis-label">{label}</text>)}
      </svg>
    </div>
    <footer className="analysis-card__footer"><span>Máximo: <strong>{format(max)}</strong></span>{secondary&&<span className="analysis-legend"><i style={{backgroundColor:color}}/> Entradas <i style={{backgroundColor:secondary.color}}/> {secondary.label}</span>}</footer>
  </article>;
}

const definitions:[SeriesKey,string,string,string,typeof UsersRound][]=[
  ['members','Socios registrados','Acumulado de altas por día','var(--theme-chart-accent)',UsersRound],
  ['paidMembers','Cuotas pagadas','Socios con un pago registrado cada día','#24d6a5',ClipboardCheck],
  ['unpaidMembers','Cuotas no pagadas','Socios con saldo pendiente cada día','#ffad7a',UserRound],
  ['bookings','Citas con entrenadores','Solicitudes de cita por día','#7de8ff',BarChart3],
];

export function AnalysisPanel({analysis,currency}:{analysis?:AnalysisData;currency:string}) {
  if(!analysis) return null;
  const money=(value:number)=>formatMoney(value,currency);
  return <section className="analysis-panel" aria-labelledby="analysis-title">
    <header className="analysis-panel__header"><div><p className="eyebrow">Lectura de actividad</p><h2 id="analysis-title">Análisis</h2><p>Indicadores de la sede durante los últimos 14 días.</p></div><BarChart3 size={24} aria-hidden="true"/></header>
    <div className="analysis-grid">{definitions.map(([key,title,description,color,icon])=><Chart key={key} title={title} description={description} values={analysis[key]} labels={analysis.labels} color={color} icon={icon}/>)}<Chart title="Ingresos" description="Dinero cobrado por día" values={analysis.income} labels={analysis.labels} color="var(--theme-chart-accent)" format={money} icon={CircleDollarSign}/><Chart title="Uso de la App" description="Entradas y salidas de socios" values={analysis.appEntries} labels={analysis.labels} color="#24d6a5" icon={LogIn} secondary={{values:analysis.appExits,label:'Salidas',color:'#ffad7a'}}/></div>
  </section>;
}
