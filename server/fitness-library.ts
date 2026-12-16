import {randomUUID} from 'node:crypto';
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import type {Request,Response} from 'express';
import type {Auth} from './auth.ts';
import type {Config} from './config.ts';
import {ApiError,forbidden,missing,unavailable} from './http.ts';
import {audit,notify,now} from './model.ts';
import type {Role,State,User} from './model.ts';
import {fitnessGoals,fitnessLevels,fitnessModalities} from './fitness-types.ts';
import type {FitnessAssignment,FitnessLibrary,FitnessMedia,FitnessNutritionBundle,FitnessRecipe,FitnessWorkoutTemplate} from './fitness-types.ts';
import {fitnessSupabaseStore} from './fitness-supabase.ts';
import {beverageCatalogForBundles} from './fitness-seed.ts';
import type {Store} from './store.ts';

const goalEnum=z.enum(fitnessGoals);
const levelEnum=z.enum(fitnessLevels);
const modalityEnum=z.enum(fitnessModalities);
const libraryQuery=z.object({muscleGroup:z.string().trim().max(80).optional(),level:levelEnum.optional(),goal:goalEnum.optional(),modality:modalityEnum.optional(),equipment:z.string().trim().max(80).optional(),durationMax:z.coerce.number().int().min(1).max(600).optional(),kcalMin:z.coerce.number().int().min(0).max(5000).optional(),kcalMax:z.coerce.number().int().min(0).max(5000).optional(),includeMedia:z.enum(['0','1','true','false']).default('0'),page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(24)});
const assignmentBody=z.strictObject({memberId:z.uuid(),bundleId:z.string().regex(/^matrix-[a-z0-9-]+$/),appointmentId:z.uuid().optional(),startsOn:z.iso.date(),endsOn:z.iso.date().optional(),note:z.string().trim().max(500).optional()});
const statusBody=z.strictObject({status:z.enum(['assigned','in_progress','completed','cancelled'])});
const recalculateBody=z.strictObject({kind:z.enum(['session','daily','recipe']),bundleId:z.string().regex(/^matrix-[a-z0-9-]+$/).optional(),recipeId:z.string().regex(/^recipe-[a-z0-9-]+$/).optional(),weightKg:z.number().finite().positive().max(400).optional(),durationMin:z.number().finite().positive().max(600).optional(),age:z.number().int().min(19).max(100).optional(),sex:z.enum(['male','female']).optional(),heightCm:z.number().finite().positive().min(100).max(240).optional(),activity:z.enum(['sedentary','light','active','very_active']).optional(),goal:goalEnum.optional(),servings:z.number().finite().positive().max(30).optional()});
const recommendationsQuery=z.object({muscleGroup:z.string().trim().max(80).optional(),level:levelEnum.optional(),goal:goalEnum.optional(),modality:modalityEnum.optional(),equipment:z.string().trim().max(80).optional(),durationMax:z.coerce.number().int().min(1).max(600).optional()});

type BundleDetail={id:string;variantCode:string;muscleGroup:{id:string;nameEs:string};level:string;goal:string;modality:string;workout:{template:FitnessWorkoutTemplate;items:Array<Record<string,unknown>>};nutrition:FitnessNutritionBundle;recipes:FitnessRecipe[];media:FitnessMedia[];sources:FitnessLibrary['sources'];warnings:string[];trackingRules:string[]};

const fold=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es-ES');
const matchText=(value:string|undefined,query:string|undefined)=>!query||fold(value??'').includes(fold(query));
const canonicalEquipment=(value:string)=>value==='mancuerna'||value==='mancuernas ligeras'?'mancuernas':value;
const roleCanPublish=(role:Role)=>role==='Entrenador'||role==='Administrativo'||role==='Superadmin';
const professionalWarning='Contenido editorial para personas adultas sanas; no es diagnóstico, tratamiento ni dieta clínica.';

function caloriesForSession(metMin:number,metMax:number,weightKg:number,durationMin:number) {
  const factor=3.5*weightKg/200*durationMin;
  return {kcalMin:Math.round(metMin*factor),kcalMax:Math.round(metMax*factor),referenceWeightKg:weightKg,durationMin,metMin,metMax,calculationMethod:'MET × 3,5 × peso en kg / 200 × minutos',uncertaintyNote:'Es una estimación de la sesión completa; cambia con masa corporal, intensidad, pausas, técnica y condición individual.'};
}

function mifflin(input:{age:number;sex:'male'|'female';weightKg:number;heightCm:number;activity:'sedentary'|'light'|'active'|'very_active';goal?:string}) {
  const resting=9.99*input.weightKg+6.25*input.heightCm-4.92*input.age+(input.sex==='male'?5:-161);
  const factors={sedentary:1,light:1.12,active:1.27,very_active:1.45};
  const maintenance=resting*factors[input.activity];
  const adjustment=input.goal==='bajar de peso'?[-600,-250]:input.goal==='subir de peso'?[150,300]:[0,0];
  const round25=(value:number)=>Math.round(value/25)*25;
  return {equation:'Mifflin-St Jeor',restingKcal:Math.round(resting),maintenanceKcal:round25(maintenance),targetKcalMin:round25(maintenance+adjustment[0]),targetKcalMax:round25(maintenance+adjustment[1]),activityFactor:factors[input.activity],inputDate:new Date().toISOString(),uncertaintyNote:'Estimación orientativa, editable y no equivalente a una medición clínica.'};
}

function recalculateRecipe(recipe:FitnessRecipe,servings:number) {
  const values:Record<number,{kcal:number;protein:number;carbs:number;fat:number}>={173757:{kcal:164,protein:8.86,carbs:27.42,fat:2.59},168878:{kcal:130,protein:2.69,carbs:28.17,fat:.28},170108:{kcal:26,protein:.99,carbs:6.03,fat:.30}};
  const total={kcal:0,protein:0,carbs:0,fat:0};
  let review=false;
  for(const item of recipe.ingredients) {
    const food=item.fdcId?values[item.fdcId]:undefined;
    if(!food) {review=true;continue;}
    for(const key of Object.keys(total) as (keyof typeof total)[]) total[key]+=food[key]*item.grams/100/servings;
  }
  return {servings,kcal:Math.round(total.kcal),protein:Math.round(total.protein*10)/10,carbs:Math.round(total.carbs*10)/10,fat:Math.round(total.fat*10)/10,nutritionStatus:review?'review':'published',energyCheck:Math.abs(total.kcal-(total.protein*4+total.carbs*4+total.fat*9))<total.kcal*.25?'ok':'review'};
}

function detailFor(library:FitnessLibrary,bundleId:string):BundleDetail {
  const row=library.matrix.find(item=>item.id===bundleId&&item.isPublished);
  if(!row) throw missing();
  const group=library.muscleGroups.find(item=>item.id===row.muscleGroupId);
  const template=library.workoutTemplates.find(item=>item.id===row.workoutTemplateId&&item.status==='published');
  const nutrition=library.nutritionBundles.find(item=>item.id===row.nutritionBundleId&&item.status==='published');
  if(!group||!template||!nutrition) throw new ApiError(500,'La variante editorial está incompleta','FITNESS_INCOMPLETE');
  const exercises=new Map(library.exercises.map(item=>[item.id,item]));
  const items=template.items.map(item=>({ ...item,exercise:exercises.get(item.exerciseId),alternative:exercises.get(item.alternativeExerciseId)}));
  const recipes=library.recipes.filter((_,index)=>index%8===row.priority-1).slice(0,3);
  const mediaIds=new Set<string>();
  for(const item of items) { if(item.exercise) mediaIds.add(item.exercise.posterMediaId); }
  for(const recipe of recipes) {mediaIds.add(recipe.heroMediaId);for(const id of recipe.stepMediaIds) mediaIds.add(id);}
  const sources=library.sources.filter(source=>[...nutrition.sourceIds,template.nutritionBundleId].includes(source.id)||source.sourceType==='editorial'||source.sourceType==='met');
  const warnings=[professionalWarning,'Las kcal corresponden a la sesión y el rango usa un peso de referencia de 70 kg.',template.safetyNote,nutrition.eventNoteEs];
  if(template.requiresProfessionalReview||nutrition.requiresProfessionalReview) warnings.unshift('Requiere revisión profesional antes de asignar por su nivel, volumen o contexto.');
  return {id:row.id,variantCode:row.variantCode,muscleGroup:{id:group.id,nameEs:group.nameEs},level:row.level,goal:row.goal,modality:row.modality,workout:{template,items},nutrition,recipes,media:library.media.filter(media=>media.status==='published'&&mediaIds.has(media.id)),sources,warnings,trackingRules:['Calentamiento y vuelta a la calma en cada sesión.','Progresa una variable cada vez y registra esfuerzo, descanso y molestias.','Detén la sesión y busca orientación si aparecen dolor, síntomas o lesión.']};
}

function rowView(library:FitnessLibrary,row:FitnessLibrary['matrix'][number]) {
  const template=library.workoutTemplates.find(item=>item.id===row.workoutTemplateId);
  const group=library.muscleGroups.find(item=>item.id===row.muscleGroupId);
  return {...row,muscleGroupName:group?.nameEs??'Grupo no disponible',durationMin:template?.sessionMinutes??0,kcalMin:template?.estimatedKcalMin??0,kcalMax:template?.estimatedKcalMax??0,equipment:[...new Set((template?.items??[]).flatMap(item=>library.exercises.find(exercise=>exercise.id===item.exerciseId)?.equipment.map(canonicalEquipment)??[]))],requiresProfessionalReview:Boolean(template?.requiresProfessionalReview)};
}

function nutritionView(library:FitnessLibrary) {
  const beverages=library.beverages?.length===30?library.beverages:beverageCatalogForBundles(library.nutritionBundles);
  return {
    bundles:library.nutritionBundles.filter(bundle=>bundle.status==='published'),
    recipes:library.recipes.filter(recipe=>recipe.status==='published'),
    beverages:beverages.filter(beverage=>beverage.status==='published'),
    categories:[
      {id:'calorias',label:'Calorías',description:'Rangos energéticos y distribución diaria para elegir una base orientativa.',count:library.nutritionBundles.filter(bundle=>bundle.status==='published').length},
      {id:'recetas',label:'Recetas',description:'Platos con energía y macronutrientes por ración.',count:library.recipes.filter(recipe=>recipe.status==='published').length},
      {id:'bebidas',label:'Bebidas',description:'Fichas de bebidas con ingredientes, preparación, calorías y características de uso.',count:beverages.filter(beverage=>beverage.status==='published').length},
      {id:'energeticos',label:'Energéticos',description:'Orientaciones pre y post-entreno para organizar la energía.',count:library.nutritionBundles.filter(bundle=>bundle.status==='published'&&(bundle.preTrainingNoteEs||bundle.postTrainingNoteEs)).length},
      {id:'complementos',label:'Complementos',description:'Proteína, hidratos, grasa y notas de seguimiento para completar el plan.',count:library.nutritionBundles.filter(bundle=>bundle.status==='published').length},
    ],
  };
}

function csvCell(value:unknown) { const text=Array.isArray(value)?value.join(' | '):typeof value==='object'&&value!==null?JSON.stringify(value):String(value??'');return `"${text.replaceAll('"','""')}"`; }
export function exportFitnessCsv(library:FitnessLibrary) {
  const lines=['seccion,id,nombre,grupo,nivel,objetivo,modalidad,duracion_min,kcal_min,kcal_max,fuente,licencia,estado'];
  for(const row of library.matrix) {const view=rowView(library,row);lines.push([csvCell('matriz'),csvCell(row.id),csvCell(row.variantCode),csvCell(view.muscleGroupName),csvCell(row.level),csvCell(row.goal),csvCell(row.modality),csvCell(view.durationMin),csvCell(view.kcalMin),csvCell(view.kcalMax),csvCell('App-Gym'),csvCell('APP-GYM-OWN'),csvCell(row.isPublished?'publicada':'borrador')].join(','));}
  for(const template of library.workoutTemplates) lines.push([csvCell('rutina'),csvCell(template.id),csvCell(template.nameEs),csvCell(template.muscleGroup),csvCell(template.level),csvCell(template.goal),csvCell(template.modality),csvCell(template.sessionMinutes),csvCell(template.estimatedKcalMin),csvCell(template.estimatedKcalMax),csvCell('App-Gym'),csvCell('APP-GYM-OWN'),csvCell(template.status)].join(','));
  for(const exercise of library.exercises) lines.push([csvCell('ejercicio'),csvCell(exercise.id),csvCell(exercise.nameEs),csvCell(exercise.primaryMuscleGroup),csvCell(exercise.levelMin),csvCell(''),csvCell(exercise.modality),csvCell(''),csvCell(''),csvCell(''),csvCell(exercise.sourceName),csvCell(exercise.licenseCode),csvCell(exercise.isPublished?'publicado':'borrador')].join(','));
  for(const bundle of library.nutritionBundles) lines.push([csvCell('nutricion'),csvCell(bundle.id),csvCell(bundle.nameEs),csvCell(''),csvCell(bundle.level),csvCell(bundle.goal),csvCell(bundle.trainingContext),csvCell(''),csvCell(''),csvCell(''),csvCell(bundle.sourceIds),csvCell(''),csvCell(bundle.status)].join(','));
  for(const recipe of library.recipes) lines.push([csvCell('receta'),csvCell(recipe.id),csvCell(recipe.titleEs),csvCell(''),csvCell(''),csvCell(''),csvCell(recipe.mealType),csvCell(recipe.prepMinutes+recipe.cookMinutes),csvCell(recipe.kcalPerServing),csvCell(recipe.kcalPerServing),csvCell(recipe.nutritionSource),csvCell('CC0'),csvCell(recipe.status)].join(','));
  for(const recipe of library.recipes) for(const [index,ingredient] of recipe.ingredients.entries()) lines.push([csvCell('receta-ingrediente'),csvCell(`${recipe.id}-${index+1}`),csvCell(ingredient.name),csvCell(''),csvCell(''),csvCell(''),csvCell(ingredient.unit),csvCell(''),csvCell(''),csvCell(''),csvCell(ingredient.fdcId??''),csvCell('CC0'),csvCell(recipe.nutritionStatus)].join(','));
  for(const recipe of library.recipes) for(const step of recipe.steps) lines.push([csvCell('receta-paso'),csvCell(`${recipe.id}-${step.number}`),csvCell(step.preparationEs),csvCell(''),csvCell(''),csvCell(''),csvCell(step.utensil??''),csvCell(step.minutes),csvCell(''),csvCell(''),csvCell('App-Gym'),csvCell('APP-GYM-OWN'),csvCell(recipe.status)].join(','));
  for(const media of library.media) lines.push([csvCell('medio'),csvCell(media.id),csvCell(media.altTextEs),csvCell(''),csvCell(''),csvCell(''),csvCell(media.kind),csvCell(''),csvCell(''),csvCell(''),csvCell(media.sourceUrl),csvCell(media.licenseCode),csvCell(media.status)].join(','));
  for(const source of library.sources) lines.push([csvCell('fuente'),csvCell(source.id),csvCell(source.title),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(source.url),csvCell(source.licenseCode),csvCell('comprobada')].join(','));
  const checks=[['grupos',library.muscleGroups.length,10],['ejercicios',library.exercises.length,30],['rutinas',library.workoutTemplates.length,24],['nutricion',library.nutritionBundles.length,6],['recetas',library.recipes.length,375],['variantes',library.matrix.length,960],['medios',library.media.length,31]];
  for(const [name,actual,expected] of checks) lines.push([csvCell('check'),csvCell(String(name)),csvCell(`actual=${actual}; esperado=${expected}`),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(''),csvCell(actual===expected?'ok':'revisar')].join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function canAccessAssignment(state:State,user:User,item:FitnessAssignment) {
  if(item.siteId!==user.siteId) return false;
  if(user.role==='Usuario') return item.memberId===user.id;
  if(user.role==='Entrenador') return item.trainerId===user.id&&state.assignments.some(link=>link.siteId===user.siteId&&link.trainerId===user.id&&link.memberId===item.memberId);
  return user.role==='Administrativo'||user.role==='Superadmin';
}

export function fitnessRoutes(config:Config,store:Store,auth:Auth) {
  const router=Router();
  const remote=fitnessSupabaseStore(config.supabaseUrl,config.supabaseSecret);
  const recommendationLimit=rateLimit({windowMs:60_000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,message:{message:'Demasiadas recomendaciones. Espera un minuto.'}});
  const exportLimit=rateLimit({windowMs:60_000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,message:{message:'Demasiadas exportaciones. Espera un minuto.'}});
  async function load(state:State) {
    if(!config.demo&&remote) {
      try {const library=await remote.readCatalog();if(library&&library.recipes.length>=375) return {library,source:'supabase' as const};}
      catch { /* La semilla local permite una lectura degradada sin romper la interfaz. */ }
    }
    return {library:state.fitness.library,source:'local-fallback' as const};
  }
  async function assignments(state:State,user:User) {
    if(!config.demo&&remote) {
      if(user.role==='Usuario') return remote.listAssignments(user.siteId,user.id);
      if(user.role==='Entrenador') return remote.listAssignments(user.siteId,undefined,user.id);
      return remote.listAssignments(user.siteId);
    }
    return state.fitnessAssignments.filter(item=>canAccessAssignment(state,user,item));
  }
  async function access(req:Request,res:Response) { return auth.access(req,res); }

  router.get('/fitness/library',async(req,res)=>{
    const filters=libraryQuery.parse(req.query);
    const {state,user}=await access(req,res);
    const {library,source}=await load(state);
    const filtered=library.matrix.filter(row=>{
      if(!row.isPublished||filters.level&&row.level!==filters.level||filters.goal&&row.goal!==filters.goal||filters.modality&&row.modality!==filters.modality) return false;
      if(filters.muscleGroup&&row.muscleGroupId!==filters.muscleGroup&&library.muscleGroups.find(group=>group.id===row.muscleGroupId)?.slug!==filters.muscleGroup) return false;
      const template=library.workoutTemplates.find(item=>item.id===row.workoutTemplateId);
      return Boolean(template&&(!filters.durationMax||template.sessionMinutes<=filters.durationMax)&&(!filters.kcalMin||template.estimatedKcalMax>=filters.kcalMin)&&(!filters.kcalMax||template.estimatedKcalMin<=filters.kcalMax)&&(!filters.equipment||template.items.some(item=>library.exercises.find(exercise=>exercise.id===item.exerciseId)?.equipment.some(equipment=>matchText(canonicalEquipment(equipment),filters.equipment)))));
    });
    const start=(filters.page-1)*filters.pageSize;
    const rows=filtered.slice(start,start+filters.pageSize).map(row=>rowView(library,row));
    const response={source,items:rows,matrix:rows,catalogs:{muscleGroups:library.muscleGroups.filter(group=>group.isActive),levels:fitnessLevels,goals:fitnessGoals,modalities:fitnessModalities,equipment:[...new Set(library.exercises.flatMap(exercise=>exercise.equipment.map(canonicalEquipment)))]},sources:library.sources,pagination:{page:filters.page,pageSize:filters.pageSize,total:filtered.length,totalPages:Math.max(1,Math.ceil(filtered.length/filters.pageSize))},counts:{groups:library.muscleGroups.length,exercises:library.exercises.length,workoutTemplates:library.workoutTemplates.length,nutritionBundles:library.nutritionBundles.length,recipes:library.recipes.length,media:library.media.length,variants:library.matrix.length},...(filters.includeMedia==='1'||filters.includeMedia==='true'?{media:library.media.filter(media=>media.status==='published')}:{}),...(user.role==='Usuario'?{notice:'Las recomendaciones son editoriales y no sustituyen la valoración de un profesional.'}:{})};
    res.json(response);
  });

  router.get('/fitness/nutrition',async(req,res)=>{
    const {state,user}=await access(req,res);
    const {library,source}=await load(state);
    res.json({...nutritionView(library),source,notice:user.role==='Usuario'?'Las recomendaciones son orientativas y no sustituyen la valoración de un profesional.':undefined});
  });

  router.get('/fitness/library/:bundleId',async(req,res)=>{
    const bundleId=z.string().regex(/^matrix-[a-z0-9-]+$/).parse(req.params.bundleId);
    const {state}=await access(req,res);
    const {library,source}=await load(state);
    res.json({...detailFor(library,bundleId),source});
  });

  router.get('/fitness/recommendations',recommendationLimit,async(req,res)=>{
    const filters=recommendationsQuery.parse(req.query);
    const {state,user}=await access(req,res);
    const {library,source}=await load(state);
    const results=library.matrix.filter(row=>row.isPublished).map(row=>{
      const view=rowView(library,row);let score=0;const reasons:string[]=[];
      if(filters.level){if(row.level===filters.level){score+=5;reasons.push('coincide el nivel');}else score-=2;}
      if(filters.goal){if(row.goal===filters.goal){score+=5;reasons.push('coincide el objetivo');}else score-=1;}
      if(filters.modality){if(row.modality===filters.modality){score+=4;reasons.push('coincide la modalidad');}else score-=1;}
      if(filters.muscleGroup&&(row.muscleGroupId===filters.muscleGroup||library.muscleGroups.find(group=>group.id===row.muscleGroupId)?.slug===filters.muscleGroup)){score+=4;reasons.push('coincide el grupo o capacidad');}
      if(filters.durationMax&&view.durationMin<=filters.durationMax){score+=2;reasons.push('cabe en la duración indicada');}
      if(filters.equipment&&view.equipment.some(item=>matchText(item,filters.equipment))){score+=2;reasons.push('usa el equipamiento disponible');}
      return {...view,score,criteria:reasons.length?reasons:['variante editorial publicada compatible con adultos sanos']};
    }).sort((a,b)=>b.score-a.score||a.priority-b.priority).slice(0,3);
    const consent=state.consent.some(item=>item.userId===user.id&&item.allowed);
    res.json({source,status:consent?'editorial':'requiere_datos_para_personalizar',message:consent?'Se han ordenado por coincidencias explicables.':'Faltan datos autorizados para personalizar calorías; estas variantes son editoriales.',results,personalization:{requiresData:!consent,fields:['edad','sexo usado por la ecuación','peso','altura','actividad habitual']}});
  });

  router.get('/fitness/export',exportLimit,async(req,res)=>{
    const format=z.enum(['json','csv']).default('json').parse(req.query.format);
    const {state,user,current}=await access(req,res);
    if(!roleCanPublish(user.role)||!current.assured) throw forbidden();
    const {library}=await load(state);
    audit(state,user,'fitness.export','catalog');
    if(format==='csv') return res.type('text/csv; charset=utf-8').send(exportFitnessCsv(library));
    res.json({library,personalDataIncluded:false});
  });

  router.post('/fitness/assignments',async(req,res)=>{
    const body=assignmentBody.parse(req.body);
    const {state,user,current}=await access(req,res);
    if(user.role!=='Entrenador'&&user.role!=='Administrativo'&&user.role!=='Superadmin') throw forbidden();
    if(!current.assured) throw forbidden();
    const member=state.users.find(item=>item.id===body.memberId&&item.siteId===user.siteId&&item.enabled&&item.role==='Usuario');
    if(!member) throw missing();
    if(user.role==='Entrenador'&&!state.assignments.some(link=>link.siteId===user.siteId&&link.trainerId===user.id&&link.memberId===member.id)) throw forbidden();
    if(!state.consent.some(item=>item.userId===member.id&&item.allowed)) throw new ApiError(403,'El socio debe autorizar el uso de datos para asignar un plan','FITNESS_CONSENT');
    if(body.endsOn&&body.endsOn<body.startsOn) throw new ApiError(422,'La fecha final no puede ser anterior a la inicial');
    const {library}=await load(state);
    const detail=detailFor(library,body.bundleId);
    const booking=body.appointmentId?state.bookings.find(item=>item.id===body.appointmentId&&item.siteId===user.siteId&&item.userId===member.id&&item.status!=='cancelled'):undefined;
    if(body.appointmentId&&!booking) throw missing();
    if(detail.warnings.some(warning=>warning.startsWith('Requiere revisión'))&&user.role==='Entrenador'&&!state.users.some(item=>item.id===user.id&&item.specialty)) throw new ApiError(409,'Esta variante requiere revisión profesional antes de asignarla','FITNESS_REVIEW_REQUIRED');
    const assignment:FitnessAssignment={id:randomUUID(),siteId:user.siteId,memberId:member.id,trainerId:user.role==='Entrenador'?user.id:(booking?.trainerId??user.id),...(body.appointmentId?{appointmentId:body.appointmentId}:{}),bundleId:body.bundleId,workoutVersionSnapshot:JSON.stringify({version:detail.workout.template.version,template:detail.workout.template,items:detail.workout.items}),nutritionVersionSnapshot:JSON.stringify({version:detail.nutrition.version,nutrition:detail.nutrition,recipes:detail.recipes}),startsOn:body.startsOn,...(body.endsOn?{endsOn:body.endsOn}:{}),status:'assigned',assignedAt:now(),...(body.note?{note:body.note}:{})};
    const saved=remote&&!config.demo?await remote.insertAssignment(assignment):assignment;
    await store.mutate(draft=>{
      if(config.demo||!remote) draft.fitnessAssignments.push(saved);
      const linked=body.appointmentId?draft.bookings.find(item=>item.id===body.appointmentId):undefined;
      if(linked) linked.fitnessAssignmentId=saved.id;
      notify(draft,member.id,`fitness-assignment:${saved.id}`,'Nuevo plan Fitness disponible','Consulta tu rutina, nutrición, recetas y alternativas desde tu panel.');
      audit(draft,user,'fitness.assignment.create',saved.id);
    });
    res.status(201).json(saved);
  });

  router.get('/fitness/assignments',async(req,res)=>{
    const {state,user}=await access(req,res);
    const items=await assignments(state,user);
    res.json({items:items.map(item=>({...item,workoutVersionSnapshot:undefined,nutritionVersionSnapshot:undefined})),total:items.length});
  });

  router.patch('/fitness/assignments/:id/status',async(req,res)=>{
    const id=z.uuid().parse(req.params.id);const body=statusBody.parse(req.body);
    const {state,user,current}=await access(req,res);
    if(user.role!=='Usuario'&&!current.assured) throw forbidden();
    const available=await assignments(state,user);const item=available.find(entry=>entry.id===id);
    if(!item) throw missing();
    if(user.role==='Usuario'&&body.status!=='in_progress'&&body.status!=='completed'&&body.status!=='cancelled') throw forbidden();
    const saved=remote&&!config.demo?await remote.updateAssignment(id,user.siteId,body.status,user.role==='Usuario'?undefined:user.id):{...item,status:body.status,...(user.role!=='Usuario'?{reviewedBy:user.id,reviewedAt:now()}: {})};
    await store.mutate(draft=>{if(config.demo||!remote){const local=draft.fitnessAssignments.find(entry=>entry.id===id);if(local) Object.assign(local,saved);}audit(draft,user,`fitness.assignment.${body.status}`,id);});
    res.json(saved);
  });

  router.post('/fitness/recalculate',rateLimit({windowMs:60_000,limit:20,standardHeaders:'draft-8',legacyHeaders:false,message:{message:'Demasiados recálculos. Espera un minuto.'}}),async(req,res)=>{
    const body=recalculateBody.parse(req.body);const {state,user}=await access(req,res);const {library}=await load(state);
    if(body.kind==='recipe') {
      const recipe=library.recipes.find(item=>item.id===body.recipeId);if(!recipe) throw missing();
      return res.json({kind:'recipe',recipeId:recipe.id,...recalculateRecipe(recipe,body.servings??recipe.servings),sourceIds:library.sources.filter(source=>source.sourceType==='nutrition').map(source=>source.id)});
    }
    if(body.kind==='session'&&!body.weightKg||body.kind==='session'&&!body.durationMin) return res.json({kind:'session',status:'requiere_datos_para_personalizar',editorial:body.bundleId?detailFor(library,body.bundleId).workout.template:null});
    if(body.kind==='daily'&&!body.weightKg) return res.json({kind:'daily',status:'requiere_datos_para_personalizar',message:'Introduce el peso con autorización para calcular una estimación diaria.'});
    const template=body.bundleId?detailFor(library,body.bundleId).workout.template:null;
    if(body.kind==='session') {
      const base=template??library.workoutTemplates[0];return res.json({kind:'session',status:'personalizada',...caloriesForSession(base.metMin,base.metMax,body.weightKg!,body.durationMin!),sourceId:'adult-compendium-2024'});
    }
    const consent=state.consent.some(item=>item.userId===user.id&&item.allowed);
    if(!consent||!body.age||!body.sex||!body.heightCm||!body.activity) return res.json({kind:'daily',status:'requiere_datos_para_personalizar',message:'Autoriza y completa edad, sexo usado por la ecuación, peso, altura y actividad habitual.'});
    res.json({kind:'daily',status:'personalizada',...mifflin({age:body.age,sex:body.sex,weightKg:body.weightKg!,heightCm:body.heightCm,activity:body.activity,goal:body.goal})});
  });

  router.get('/fitness/media/:id',async(req,res)=>{
    const mediaId=z.string().regex(/^media-[a-z0-9-]+$/).parse(req.params.id);const {state}=await access(req,res);
    let media=state.fitness.library.media.find(item=>item.id===mediaId&&item.status==='published');
    if(!config.demo&&remote) {
      try { media=await remote.readMedia(mediaId)??undefined; }
      catch { /* La semilla local permite servir el medio si el catálogo remoto no responde. */ }
    }
    if(!media) throw missing();
    if(remote&&!config.demo&&media.pathOrUrl.startsWith('fitness/')) return res.redirect(302,await remote.signedMediaUrl(media.pathOrUrl,300));
    if(!media.pathOrUrl.startsWith('/media/')) throw unavailable('El medio no tiene una ruta autorizada');
    const bundledExerciseAnimation=/^\/media\/exercises\/(remo|sentadilla|plancha)\.gif$/.test(media.pathOrUrl);
    const acceptsWebp=/(?:^|,)\s*image\/webp\s*(?=,|$)/i.test(req.get('Accept')??'');
    if(bundledExerciseAnimation) res.vary('Accept');
    res.redirect(302,bundledExerciseAnimation&&acceptsWebp?media.pathOrUrl.replace(/\.gif$/,'.webp'):media.pathOrUrl);
  });
  return router;
}
