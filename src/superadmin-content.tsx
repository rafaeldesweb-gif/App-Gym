import {Dumbbell,Flame,Search,Timer,Utensils} from 'lucide-react';
import {useMemo,useState} from 'react';
import {formatDate} from './api';
import type {AdminRoutine,DashboardData,Recipe,RoutineItem} from './types';
import {Empty,Panel} from './ui';

function routineMatches(routine:AdminRoutine,query:string) {
  const haystack=[routine.title,routine.level,routine.objective,routine.memberName,routine.trainerName,...routine.items.flatMap(item=>[item.name,item.instructions,item.alternative])].join(' ').toLocaleLowerCase('es-ES');
  return haystack.includes(query.toLocaleLowerCase('es-ES'));
}

function imageFigure(src:string,alt:string,label:string) {
  return <figure key={`${src}:${label}`}><img src={src} alt={alt} loading="lazy"/><figcaption>{label}</figcaption></figure>;
}

function recordedLoads(routine:AdminRoutine,itemId:string) {
  const loads=routine.sessions.flatMap(session=>session.sets.filter(set=>set.itemId===itemId&&set.load>0).map(set=>set.load));
  return [...new Set(loads)].sort((a,b)=>a-b);
}

function RoutineExercise({routine,item}:{routine:AdminRoutine;item:RoutineItem}) {
  const loads=recordedLoads(routine,item.id);
  const media=[item.startImage&&imageFigure(item.startImage,`Posición inicial de ${item.name}`,'Inicio'),item.endImage&&imageFigure(item.endImage,`Posición final de ${item.name}`,'Final'),item.demoImage&&imageFigure(item.demoImage,`Demostración de ${item.name}`,'Demostración / GIF')].filter(Boolean);
  return <article className="admin-exercise"><div><h3>{item.name}</h3><p className="muted">{item.sets} series · {item.reps} repeticiones · {item.rest} s de descanso{item.duration?` · ${item.duration} s de duración`:''}{item.effort?` · esfuerzo ${item.effort}/10`:''}</p></div><p>{item.instructions}</p>{item.alternative&&<p><strong>Alternativa:</strong> {item.alternative}</p>}{loads.length?<p className="admin-loads"><strong>Cargas registradas:</strong> {loads.map(load=>`${load} kg`).join(', ')}</p>:<p className="muted">Cargas registradas: todavía no hay sesiones guardadas.</p>}{media.length>0&&<div className="admin-media-grid">{media}</div>}</article>;
}

export function SuperadminRoutines({data}:{data:DashboardData}) {
  const [query,setQuery]=useState('');
  const routines=data.routines??[];
  const filtered=useMemo(()=>routines.filter(routine=>!query.trim()||routineMatches(routine,query.trim())),[query,routines]);
  return <div className="page-stack"><Panel title="Biblioteca de rutinas" action={<Dumbbell size={22} aria-hidden="true"/>}><div className="library-heading"><p>Consulta las rutinas guardadas en la sede, su planificación, material visual y las cargas registradas por los socios.</p><div className="library-stats"><span><strong>{routines.length}</strong> rutinas</span><span><strong>{routines.reduce((total,routine)=>total+routine.items.length,0)}</strong> ejercicios</span></div></div><label className="library-search"><Search size={18} aria-hidden="true"/><span className="sr-only">Buscar rutinas</span><input aria-label="Buscar rutinas" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar por rutina, objetivo, socio o entrenador" /></label>{filtered.length?<div className="admin-library-grid">{filtered.map(routine=><article className="admin-library-card" key={routine.id}><header><div><h2>{routine.title}</h2><p>{routine.objective}</p></div><span className="pill">{routine.level}</span></header><dl className="library-facts"><div><dt>Socio</dt><dd>{routine.memberName}</dd></div><div><dt>Entrenador</dt><dd>{routine.trainerName}</dd></div><div><dt>Ejercicios</dt><dd>{routine.items.length}</dd></div><div><dt>Sesiones</dt><dd>{routine.sessions.length}</dd></div><div><dt>Calorías</dt><dd>No registradas</dd></div></dl><details><summary>Ver ejercicios, tiempos y material</summary><div className="admin-exercise-list">{routine.items.map(item=><RoutineExercise key={item.id} routine={routine} item={item}/>)}</div></details><p className="admin-card-date">Actualizada {formatDate(routine.at,data.site.timezone,true)}</p></article>)}</div>:<Empty>No hay rutinas que coincidan con la búsqueda.</Empty>}</Panel></div>;
}

function recipeMatches(recipe:Recipe,query:string,related:string[]) {
  const haystack=[recipe.title,recipe.description,recipe.nutritionSource??'',...recipe.ingredients.map(item=>item.name),...related].join(' ').toLocaleLowerCase('es-ES');
  return haystack.includes(query.toLocaleLowerCase('es-ES'));
}

function RecipeCatalogCard({recipe,data}:{recipe:Recipe;data:DashboardData}) {
  const related=(recipe.routineIds??[]).map(id=>data.routines?.find(routine=>routine.id===id)).filter((routine):routine is AdminRoutine=>!!routine);
  return <article className="admin-library-card admin-recipe-card">{recipe.image?<img className="admin-recipe-image" src={recipe.image} alt="" loading="lazy"/>:<div className="admin-recipe-placeholder"><Utensils size={30} aria-hidden="true"/></div>}<div className="admin-recipe-body"><header><div><h2>{recipe.title}</h2><p>{recipe.description}</p></div><span className="pill"><Flame size={15} aria-hidden="true"/>{recipe.kcal} kcal</span></header><div className="recipe-time"><Timer size={17} aria-hidden="true"/><span>Preparación {recipe.prep} min · cocción {recipe.cook} min · {recipe.servings} raciones</span></div><p className="admin-recipe-links"><strong>Rutinas relacionadas:</strong> {related.length?related.map(routine=><span className="tag" key={routine.id}>{routine.title} · {routine.objective}</span>):'Sin rutina relacionada'}</p><details><summary>Ver ingredientes, preparación e información nutricional</summary><div className="admin-recipe-details"><section><h3>Ingredientes</h3><ul>{recipe.ingredients.map((item,index)=><li key={`${item.name}:${index}`}>{item.name}: {item.amount} {item.unit}</li>)}</ul>{recipe.utensils?.length?<><h3>Utensilios</h3><p>{recipe.utensils.join(' · ')}</p></>:null}</section><section><h3>Información nutricional por ración</h3><dl className="recipe-nutrition"><div><dt>Calorías</dt><dd>{recipe.kcal} kcal</dd></div><div><dt>Proteínas</dt><dd>{recipe.protein} g</dd></div><div><dt>Carbohidratos</dt><dd>{recipe.carbs} g</dd></div><div><dt>Grasas</dt><dd>{recipe.fat} g</dd></div></dl>{recipe.nutritionSource&&<p className="muted">Fuente: {recipe.nutritionSource}</p>}</section></div><section><h3>Preparación</h3><ol className="recipe-steps">{recipe.steps.map((step,index)=><li key={`${step}:${index}`}>{step}{recipe.stepsMedia?.[index]&&<img src={recipe.stepsMedia[index]} alt="" loading="lazy"/>}</li>)}</ol></section>{recipe.allergens&&<p><strong>Alérgenos:</strong> {Array.isArray(recipe.allergens)?recipe.allergens.join(' · '):recipe.allergens}</p>}{recipe.substitutions?.length?<p><strong>Sustituciones:</strong> {recipe.substitutions.join(' · ')}</p>:null}</details></div></article>;
}

export function SuperadminNutrition({data}:{data:DashboardData}) {
  const [query,setQuery]=useState('');
  const recipes=data.recipes;
  const filtered=useMemo(()=>recipes.filter(recipe=>{const related=(recipe.routineIds??[]).map(id=>data.routines?.find(routine=>routine.id===id)?.title??'');return !query.trim()||recipeMatches(recipe,query.trim(),related);}),[data.routines,query,recipes]);
  return <div className="page-stack"><Panel title="Biblioteca de nutrición" action={<Utensils size={22} aria-hidden="true"/>}><div className="library-heading"><p>Consulta las recetas publicadas, sus cantidades, preparación, imágenes, calorías y rutinas relacionadas.</p><div className="library-stats"><span><strong>{recipes.length}</strong> recetas</span><span><strong>{recipes.reduce((total,recipe)=>total+recipe.ingredients.length,0)}</strong> ingredientes</span></div></div><label className="library-search"><Search size={18} aria-hidden="true"/><span className="sr-only">Buscar recetas</span><input aria-label="Buscar recetas" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar por receta, ingrediente o rutina" /></label>{filtered.length?<div className="admin-library-grid">{filtered.map(recipe=><RecipeCatalogCard key={recipe.id} recipe={recipe} data={data}/>)}</div>:<Empty>No hay recetas que coincidan con la búsqueda.</Empty>}</Panel></div>;
}
