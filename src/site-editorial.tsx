import {ImagePlus,Trash2,Upload} from 'lucide-react';
import {type ChangeEvent} from 'react';
import {api} from './api';
import {type Refresh,useAction} from './actions';
import type {Site} from './types';
import {Feedback} from './ui';

export const editorialImageFields=[
  {key:'logo',label:'Logo del gimnasio',description:'Se muestra junto al nombre de App-Gym.'},
  {key:'hero',label:'Banner principal',description:'Imagen o vídeo de portada de la página pública.'},
  {key:'training',label:'Sala de entrenamiento',description:'Medio de la tarjeta y del espacio de entrenamiento.'},
  {key:'personalTraining',label:'Entrenamiento personal',description:'Medio de la tarjeta de entrenamiento con entrenador.'},
  {key:'weekPlan',label:'Planifica tu semana',description:'Medio de la tarjeta de agenda, rutinas y recetas.'},
  {key:'space',label:'Tu espacio para moverte',description:'Medio del bloque principal del centro.'},
  {key:'coaching',label:'El equipo que te acompaña',description:'Medio del bloque de entrenadores.'},
  {key:'pricing',label:'Cuotas del gimnasio',description:'Medio del bloque de tarifas.'},
] as const;
const editorialContentFields=[
  {key:'hero',titleKey:'heroTitle',textKey:'heroText'},
  {key:'training',titleKey:'trainingTitle',textKey:'trainingText'},
  {key:'personalTraining',titleKey:'personalTrainingTitle',textKey:'personalTrainingText'},
  {key:'weekPlan',titleKey:'weekPlanTitle',textKey:'weekPlanText'},
  {key:'space',titleKey:'spaceTitle',textKey:'spaceText'},
  {key:'coaching',titleKey:'coachingTitle',textKey:'coachingText'},
  {key:'pricing',titleKey:'pricingTitle',textKey:'pricingText'},
] as const;
type EditorialImageField=typeof editorialImageFields[number]['key'];
type AltField=`${EditorialImageField}Alt`;

function altField(field:EditorialImageField):AltField { return `${field}Alt` as AltField; }
function isVideo(value:string) { return value.includes('type=video'); }

function Preview({value,label}:{value?:string;label:string}) {
  if(!value) return <ImagePlus size={27} aria-hidden="true"/>;
  return isVideo(value)?<video src={value} muted loop playsInline controls aria-label={`Vista previa de ${label}`}/>:<img src={value} alt={`Vista previa de ${label}`} />;
}

export function EditorialMediaEditor({site,refresh}:{site:Site;refresh:Refresh}) {
  const {busy,error,message,run}=useAction(refresh);
  async function upload(field:EditorialImageField,event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file) return;
    const body=new FormData();
    body.append('media',file);
    await run(`editorial:${field}`,()=>api<{url:string}>(`/site/editorial/${field}`,{method:'POST',body}),'Medio editorial actualizado.');
  }
  function remove(field:EditorialImageField) {
    void run(`editorial-remove:${field}`,()=>api(`/site/editorial/${field}`,{method:'DELETE'}),'Medio editorial eliminado.');
  }
  return <div className="editorial-media-editor"><p className="muted">Sube imágenes JPEG, PNG, WebP o GIF, o vídeos MP4 de hasta 15 MB. Los vídeos editoriales deben tener una duración máxima de 30 segundos.</p><Feedback text={message}/><Feedback text={error} error/><div className="editorial-media-grid">{editorialImageFields.map(({key,label,description})=>{const value=site.editorial?.[key];const alt=site.editorial?.[altField(key)];const content=editorialContentFields.find(item=>item.key===key);return <article className="editorial-media-card" key={key}><div className="editorial-media-preview"><Preview value={value} label={label}/></div><div className="editorial-media-card-body"><h3>{label}</h3><p>{description}</p>{content&&<><label>Título<input name={content.titleKey} defaultValue={site.editorial?.[content.titleKey]??''} maxLength={content.titleKey==='heroTitle'||content.titleKey==='spaceTitle'||content.titleKey==='coachingTitle'?120:100} placeholder={label}/></label><label>Texto<textarea name={content.textKey} defaultValue={site.editorial?.[content.textKey]??''} rows={3} maxLength={content.textKey==='heroText'||content.textKey==='spaceText'||content.textKey==='coachingText'?500:300} placeholder="Describe esta sección pública." /></label></>}<label>Texto alternativo<input name={altField(key)} defaultValue={alt??''} maxLength={240} placeholder={label}/></label><div className="editorial-media-actions"><label className="button button--outline button--small"><Upload size={16} aria-hidden="true"/>{value?'Reemplazar archivo':'Subir archivo'}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4" onChange={event=>void upload(key,event)}/></label>{value&&<button type="button" className="button button--outline button--small" disabled={!!busy} onClick={()=>remove(key)}><Trash2 size={16} aria-hidden="true"/>Quitar</button>}</div>{busy===`editorial:${key}`&&<small className="muted">Subiendo…</small>}</div></article>;})}</div></div>;
}
