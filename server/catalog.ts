import {Router} from 'express';
import {z} from 'zod';
import type {Config} from './config.ts';
import type {Auth} from './auth.ts';
import {text} from './http.ts';
import {foods} from './model.ts';

const local=[
  {id:'local-fuerza',name:'Sentadilla a banco',category:'Fuerza',license:'Editorial App-Gym'},
  {id:'local-movilidad',name:'Rotación torácica',category:'Movilidad',license:'Editorial App-Gym'},
  {id:'local-resistencia',name:'Caminata a paso activo',category:'Resistencia',license:'Editorial App-Gym'},
  {id:'local-general',name:'Plancha de antebrazos',category:'Entrenamiento general',license:'Editorial App-Gym'},
];
const exercise=z.object({id:z.number().int(),translations:z.array(z.object({language:z.number(),name:z.string().max(160)})),license:z.object({full_name:z.string(),url:z.url().nullish()}),license_author:z.string().nullish()});
const page=z.object({next:z.string().nullable(),results:z.array(exercise).max(25)});
export function catalogRoutes(config:Config,auth:Auth) {
  const router=Router();
  const cached=new Map<number,{until:number; data:z.infer<typeof page>}>();
  router.get('/catalog/exercises',async(req,res)=>{
    await auth.access(req,res);
    const offset=z.coerce.number().int().min(0).max(1000).default(0).parse(req.query.offset);
    const query=text(70).optional().parse(req.query.q)?.toLocaleLowerCase('es')??'';
    const editorial=local.filter(item=>`${item.name} ${item.category}`.toLocaleLowerCase('es').includes(query));
    try {
      let entry=cached.get(offset);
      if(!entry||entry.until<Date.now()) {
        const response=await fetch(`https://wger.de/api/v2/exerciseinfo/?language=4&limit=20&offset=${offset}`,{redirect:'error',signal:AbortSignal.timeout(3500)});
        if(!response.ok) throw new Error('WGER_RESPONSE');
        const data=page.parse(await response.json());
        entry={until:Date.now()+3_600_000,data};
        if(cached.size>=20) cached.delete(cached.keys().next().value!);
        cached.set(offset,entry);
      }
      const external=entry.data.results.flatMap(item=>item.translations.filter(trans=>trans.language===4&&trans.name.toLocaleLowerCase('es').includes(query)).map(trans=>({id:item.id,name:trans.name,license:item.license.full_name,author:item.license_author,licenseUrl:item.license.url})));
      res.json({editorial,external,next:entry.data.next?offset+20:null,status:'available'});
    } catch {
      res.json({editorial,external:[],next:null,status:'offline'});
    }
  });
  router.get('/catalog/foods',async(req,res)=>{
    await auth.access(req,res);
    const q=text(70).optional().parse(req.query.q)?.toLocaleLowerCase('es')??'';
    const foodId=z.coerce.number().int().positive().max(99_999_999).optional().parse(req.query.id);
    const editorial=foods.filter(food=>food.name.toLocaleLowerCase('es').includes(q)&&(!foodId||food.id===foodId));
    if(!foodId||!config.foodApiKey||editorial.length) return res.json({foods:editorial,source:'USDA FoodData Central · SR Legacy'});
    try {
      const url=new URL(`https://api.nal.usda.gov/fdc/v1/food/${foodId}`);
      url.searchParams.set('api_key',config.foodApiKey);
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3500)});
      if(!response.ok) throw new Error('USDA_RESPONSE');
      const item=z.object({fdcId:z.number(),description:z.string().max(350),publicationDate:z.string().optional(),foodNutrients:z.array(z.object({amount:z.number().nonnegative(),nutrient:z.object({number:z.string(),unitName:z.string()})})).max(500)}).parse(await response.json());
      res.json({foods:[item],source:'USDA FoodData Central'});
    } catch {
      res.json({foods:editorial,source:'USDA FoodData Central · SR Legacy',status:'offline'});
    }
  });
  return router;
}
