import { Bookmark, ChefHat, Clock3, Save, Search, ShoppingBasket, Star } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { type Refresh, useAction } from './actions';
import { write } from './api';
import type { DashboardData, Meal, Recipe } from './types';
import { Empty, Feedback, Panel, StyledSelect } from './ui';

const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function dayName(value: Meal['day']) {
  if (/^[1-7]$/.test(String(value))) return weekdays[Number(value) - 1];
  return String(value);
}

function RecipeDetails({ recipe, refresh }: { recipe: Recipe; refresh: Refresh }) {
  const [servings, setServings] = useState(recipe.servings);
  const { busy, message, error, run } = useAction(refresh);
  const allergens = Array.isArray(recipe.allergens) ? recipe.allergens.join(', ') : recipe.allergens;
  return <article className="recipe-detail">
    <div className="recipe-detail-main"><div><h3>{recipe.title}</h3><p>{recipe.description}</p><p className="recipe-time"><Clock3 size={17} aria-hidden="true" />{recipe.prep} min de preparación · {recipe.cook} min de cocción</p></div>{recipe.image && <img src={recipe.image} alt={`Plato terminado de ${recipe.title}`} loading="lazy" width={768} height={512} />}</div>
    <div className="recipe-ingredients"><div><h4>Ingredientes</h4><label className="standalone-label portion-control">Raciones<input type="number" min="1" max="30" value={servings} onChange={event => setServings(event.target.valueAsNumber || 1)} /></label><ul>{recipe.ingredients.map((item, index) => <li key={`${item.name}-${index}`}>{decimal.format(item.amount * servings / Math.max(recipe.servings, 1))} {item.unit} de {item.name}</li>)}</ul>{recipe.utensils?.length ? <p><strong>Utensilios</strong> {recipe.utensils.join(', ')}</p> : null}{recipe.substitutions?.length ? <p><strong>Sustituciones</strong> {recipe.substitutions.join(', ')}</p> : null}</div><div><h4>Nutrición estimada por ración</h4><dl className="recipe-nutrition"><div><dt>Energía</dt><dd>{decimal.format(recipe.kcal)} kcal</dd></div><div><dt>Proteína</dt><dd>{decimal.format(recipe.protein)} g</dd></div><div><dt>Hidratos</dt><dd>{decimal.format(recipe.carbs)} g</dd></div><div><dt>Grasa</dt><dd>{decimal.format(recipe.fat)} g</dd></div></dl>{recipe.nutritionSource && <p className="muted">Fuente de cálculo: {recipe.nutritionSource}</p>}<p><strong>Alérgenos</strong> {allergens || 'Información pendiente de revisión.'}</p></div></div>
    <h4>Preparación</h4><ol className="recipe-steps">{recipe.steps.map((step, index) => <li key={`${index}-${step}`}><p>{step}</p>{recipe.stepsMedia?.[index] && <img src={recipe.stepsMedia[index]} loading="lazy" width={768} height={512} alt={`Ilustración del paso ${index + 1} de ${recipe.title}`} />}</li>)}</ol>
    <div className="recipe-preference"><button className="button button--outline" type="button" aria-pressed={recipe.saved} disabled={!!busy} onClick={() => void run('save', () => write(`/recipes/${recipe.id}/preference`, { saved: !recipe.saved, rating: recipe.rating }), recipe.saved ? 'Receta eliminada de guardadas.' : 'Receta guardada.')}><Bookmark size={18} aria-hidden="true" />{recipe.saved ? 'Quitar de guardadas' : 'Guardar receta'}</button><label className="standalone-label"><span><Star size={16} aria-hidden="true" /> Valorar receta</span><StyledSelect value={recipe.rating || ''} disabled={!!busy} onChange={event => { if (event.target.value) void run('rate', () => write(`/recipes/${recipe.id}/preference`, { saved: recipe.saved, rating: Number(event.target.value) }), 'Valoración guardada.'); }}><option value="" disabled>Sin valorar</option>{[1, 2, 3, 4, 5].map(value => <option value={value} key={value}>{value} de 5</option>)}</StyledSelect></label></div>
    <Feedback text={message} /><Feedback text={error} error />
  </article>;
}

function MealTime({ meal, refresh }: { meal: Meal; refresh: Refresh }) {
  const { busy, error, message, run } = useAction(refresh);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const time = String(new FormData(event.currentTarget).get('time'));
    await run('time', () => write(`/meals/${meal.id}`, { time }, 'PATCH'), 'Hora guardada.');
  }
  return <form className="meal-time" onSubmit={save}><label><span className="sr-only">Hora de {meal.label} del {dayName(meal.day)}</span><input type="time" name="time" defaultValue={meal.time.slice(0, 5)} required /></label><button className="button button--outline button--small meal-time-save" aria-label={busy ? 'Guardando hora' : 'Guardar hora'} title={busy ? 'Guardando hora' : 'Guardar hora'} aria-busy={!!busy} disabled={!!busy}><Save size={19} aria-hidden="true" /><span className="sr-only">{busy ? 'Guardando hora' : 'Guardar hora'}</span></button><Feedback text={error} error /><Feedback text={message} /></form>;
}

export function Nutrition({ data, refresh }: { data: DashboardData; refresh: Refresh }) {
  const [selectedRecipe, setSelectedRecipe] = useState('');
  const [query, setQuery] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const { busy, error, message, run } = useAction(refresh);
  const recipe = data.recipes.find(item => item.id === selectedRecipe);
  const recipes = data.recipes.filter(item => (!savedOnly || item.saved) && `${item.title} ${item.ingredients.map(ingredient => ingredient.name).join(' ')}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es').trim()));
  const meals = data.meals.filter(meal => data.recipes.some(item => item.id === meal.recipeId));
  const shopping = new Map<string, { name: string; unit: string; amount: number }>();
  for (const meal of meals) {
    for (const ingredient of data.recipes.find(item => item.id === meal.recipeId)?.ingredients ?? []) {
      const key = `${ingredient.name} ${ingredient.unit}`;
      shopping.set(key, { ...ingredient, amount: ingredient.amount + (shopping.get(key)?.amount ?? 0) });
    }
  }

  async function plan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const goal = new FormData(event.currentTarget).get('goal');
    await run('plan', () => write('/meals/plan', { goal }), 'Plan semanal guardado.');
  }

  function showRecipe(id: string) {
    setSelectedRecipe(id);
    window.requestAnimationFrame(() => { document.getElementById('recetario')?.scrollIntoView(); document.getElementById('recetario')?.focus(); });
  }

  return <div className="page-stack"><Panel title="Plan semanal" action={<ChefHat size={22} aria-hidden="true" />}>
    <p className="muted">Ejemplos generales para adultos. Las horas de las comidas siguen la zona {data.site.timezone}.</p>
    <form className="form" onSubmit={plan}><label className="field-narrow">Objetivo<StyledSelect name="goal"><option value="mantenimiento">Mantenimiento</option><option value="aumento">Aumento de peso</option><option value="reduccion">Reducción de peso</option></StyledSelect></label><button className="button button--primary" disabled={!!busy}>{busy ? 'Guardando…' : 'Crear plan semanal'}</button></form><Feedback text={message} /><Feedback text={error} error />
    {meals.length ? <ul className="data-list meal-list">{meals.map(meal => <li key={meal.id}><div><strong>{dayName(meal.day)} · {meal.label}</strong><button className="link-button" type="button" onClick={() => showRecipe(meal.recipeId)}>{data.recipes.find(item => item.id === meal.recipeId)?.title}</button></div><MealTime meal={meal} refresh={refresh} /></li>)}</ul> : <Empty>Todavía no tienes comidas programadas.</Empty>}
    {shopping.size > 0 && <details className="shopping-list"><summary><ShoppingBasket size={18} aria-hidden="true" /> Lista de compra</summary><ul className="plain-list">{[...shopping.values()].map(item => <li key={`${item.name}-${item.unit}`}><label className="check-label"><input type="checkbox" />{decimal.format(item.amount)} {item.unit} de {item.name}</label></li>)}</ul></details>}
  </Panel><div id="recetario" tabIndex={-1}><Panel title="Recetario" action={<ChefHat size={22} aria-hidden="true" />}>
    <div className="recipe-filters"><label className="standalone-label"><span><Search size={16} aria-hidden="true" /> Buscar recetas o ingredientes</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label><label className="check-label"><input type="checkbox" checked={savedOnly} onChange={event => setSavedOnly(event.target.checked)} /> Solo guardadas</label></div>
    {recipes.length ? <div className="recipe-cards">{recipes.map(item => <article key={item.id}>{item.image ? <img src={item.image} alt="" loading="lazy" /> : <div className="recipe-placeholder"><ChefHat size={28} aria-hidden="true" /></div>}<div><h3>{item.title}</h3><p>{item.prep + item.cook} min · {decimal.format(item.kcal)} kcal por ración</p><button className="link-button" type="button" aria-expanded={selectedRecipe === item.id} onClick={() => setSelectedRecipe(selectedRecipe === item.id ? '' : item.id)}>{selectedRecipe === item.id ? 'Cerrar receta' : 'Ver receta'}<span className="sr-only"> {item.title}</span></button></div></article>)}</div> : <Empty>No hay recetas que coincidan con el filtro.</Empty>}
    {recipe && <RecipeDetails key={recipe.id} recipe={recipe} refresh={refresh} />}
  </Panel></div></div>;
}
