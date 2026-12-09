import {useState,type FormEvent} from 'react';
import {api,messageOf} from './api';
import {Feedback,Panel} from './ui';

type Result={
  editorial:{id:string;name:string;category:string}[];
  external:{id:number;name:string;license:string;author?:string;licenseUrl?:string}[];
  next:number|null;status:string;
};
export function ExerciseCatalog() {
  const [results,setResults]=useState<Result>();
  const [query,setQuery]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function search(q:string,offset=0) {
    setBusy(true);setError('');setQuery(q);
    try {setResults(await api<Result>(`/catalog/exercises?offset=${offset}${q?`&q=${encodeURIComponent(q)}`:''}`));}
    catch(issue){setError(messageOf(issue));}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(String(new FormData(event.currentTarget).get('query')??'').trim());
  }
  return <Panel title="Catálogo de ejercicios">
    <form className="form" onSubmit={submit}><label>Nombre o categoría<input name="query" maxLength={70} type="search" placeholder="Fuerza, movilidad…"/></label><button className="button button--outline" disabled={busy}>{busy?'Consultando…':'Consultar catálogo'}</button></form>
    <Feedback text={error} error/>
    {results&&<div className="page-stack">
      <section><h3>Ejercicios editoriales</h3>{results.editorial.length?<ul>{results.editorial.map(item=><li key={item.id}>{item.name} · {item.category}</li>)}</ul>:<p>Sin coincidencias.</p>}</section>
      <section><h3>Fichas en español de wger</h3>{results.status==='offline'?<p>Catálogo externo temporalmente no disponible.</p>:results.external.length?<ul>{results.external.map(item=><li key={item.id}>{item.name}{item.author?` · ${item.author}`:''} · {item.license}</li>)}</ul>:<p>Sin coincidencias en esta página.</p>}{results.next!==null&&<button className="button button--outline" disabled={busy} onClick={()=>void search(query,results.next??0)}>Página siguiente</button>}</section>
    </div>}
  </Panel>;
}
