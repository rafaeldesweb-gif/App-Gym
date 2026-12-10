import {useState,type FormEvent} from 'react';
import {useAction,type Refresh} from './actions';
import {write} from './api';
import type {Recipe} from './types';
import {Feedback,Panel,StyledSelect} from './ui';

export function RecipeEditor({recipes,refresh}:{recipes:Recipe[];refresh:Refresh}) {
  const [selected,setSelected]=useState('');
  const recipe=recipes.find(item=>item.id===selected);
  const {busy,error,message,run,setError}=useAction(refresh);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const value=(key:string)=>String(form.get(key)??'').trim();
    const lines=(key:string)=>value(key).split('\n').map(line=>line.trim()).filter(Boolean);
    const ingredients=lines('ingredients').map(line=>{
      const [name,quantity,unit,fdc]=line.split(';').map(part=>part.trim());
      return {name,amount:Number(quantity?.replace(',','.')),unit,...(fdc?{fdcId:Number(fdc)}:{})};
    });
    if(!ingredients.length||ingredients.some(item=>!item.name||!item.amount||!['g','ml','uds'].includes(item.unit)||('fdcId' in item&&!Number.isInteger(item.fdcId)))) {
      setError('Revisa el formato y las cantidades de los ingredientes.');
      return;
    }
    const body={
      title:value('title'),description:value('description'),servings:Number(value('servings')),prep:Number(value('prep')),cook:Number(value('cook')),
      allergens:lines('allergens').length?lines('allergens'):['Información pendiente de revisión'],
      ingredients,steps:lines('steps'),utensils:lines('utensils'),substitutions:lines('substitutions'),
      ...(value('image')?{image:value('image')}:{}),
    };
    await run('recipe',()=>write(recipe?`/recipes/${recipe.id}`:'/recipes',body,recipe?'PATCH':'POST'),recipe?'Receta actualizada.':'Receta publicada.');
  }
  return <Panel title="Recetario editorial">
    <label className="field-narrow">Receta<StyledSelect value={selected} onChange={event=>setSelected(event.target.value)}><option value="">Nueva receta</option>{recipes.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</StyledSelect></label>
    <form className="form" key={selected} onSubmit={save}>
      <label>Título<input name="title" defaultValue={recipe?.title} maxLength={110} required/></label>
      <label>Descripción<textarea name="description" rows={2} defaultValue={recipe?.description} maxLength={300} required/></label>
      <div className="form-grid"><label>Raciones<input name="servings" type="number" min={1} max={24} defaultValue={recipe?.servings??2} required/></label><label>Preparación (min)<input name="prep" type="number" min={0} defaultValue={recipe?.prep??10} required/></label><label>Cocción (min)<input name="cook" type="number" min={0} defaultValue={recipe?.cook??15} required/></label></div>
      <label>Ingredientes <small>Un ingrediente por línea. Escribe nombre; cantidad; unidad (g, ml o uds); ID FDC si está disponible.</small><textarea name="ingredients" rows={4} defaultValue={recipe?.ingredients.map(item=>[item.name,item.amount,item.unit,item.fdcId??''].join('; ')).join('\n')} required/></label>
      <label>Preparación <small>Escribe un paso por línea.</small><textarea name="steps" rows={4} defaultValue={recipe?.steps.join('\n')} required/></label>
      <label>Alérgenos revisados <small>Escribe uno por línea. Si faltan datos, el estado quedará pendiente de revisión.</small><textarea name="allergens" rows={2} defaultValue={Array.isArray(recipe?.allergens)?recipe.allergens.join('\n'):recipe?.allergens??''}/></label>
      <div className="form-grid"><label>Utensilios (uno por línea)<textarea name="utensils" rows={2} defaultValue={recipe?.utensils?.join('\n')}/></label><label>Sustituciones (una por línea)<textarea name="substitutions" rows={2} defaultValue={recipe?.substitutions?.join('\n')}/></label></div>
      <label>Ruta de imagen editorial<input name="image" placeholder="/media/editorial/nombre.webp" defaultValue={recipe?.image.startsWith('/media/editorial/')?recipe.image:''}/></label>
      <Feedback text={message}/><Feedback text={error} error/><button className="button button--primary" disabled={!!busy}>{recipe?'Guardar cambios':'Publicar receta'}</button>
    </form>
  </Panel>;
}
