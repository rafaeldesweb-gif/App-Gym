import { randomUUID } from 'node:crypto';
import { seedFitnessState } from './fitness-seed.ts';
import type { FitnessAssignment, FitnessState } from './fitness-types.ts';
export { seedFitnessState } from './fitness-seed.ts';

export const roles = ['Usuario', 'Entrenador', 'Administrativo', 'Superadmin'] as const;
export type Role = typeof roles[number];
export type User = {id:string; name:string; email:string; role:Role; siteId:string; enabled:boolean; specialty?:string; avatarPath?:string; createdAt?:string};
export const editorialImageFields = ['logo','access','hero','training','personalTraining','weekPlan','space','coaching','pricing'] as const;
export type EditorialImageField = typeof editorialImageFields[number];
export const editorialMediaFields = [...editorialImageFields,'spaceSecondary','spaceTertiary','coachingSecondary','coachingTertiary','pricingSecondary','pricingTertiary','video'] as const;
export type EditorialMediaField = typeof editorialMediaFields[number];
export type EditorialCustomCard={id:string;title:string;text:string;alt:string;photos:string[];label?:string;section?:'calorias'|'recetas'|'bebidas'|'energeticos'|'complementos';priceEur?:number;locked?:boolean};
export type EditorialMedia={logo?:string;logoAlt?:string;access?:string;accessAlt?:string;hero?:string;heroAlt?:string;heroTitle?:string;heroText?:string;training?:string;trainingAlt?:string;trainingTitle?:string;trainingText?:string;personalTraining?:string;personalTrainingAlt?:string;personalTrainingTitle?:string;personalTrainingText?:string;weekPlan?:string;weekPlanAlt?:string;weekPlanTitle?:string;weekPlanText?:string;space?:string;spaceSecondary?:string;spaceTertiary?:string;spaceAlt?:string;spaceTitle?:string;spaceText?:string;coaching?:string;coachingSecondary?:string;coachingTertiary?:string;coachingAlt?:string;coachingTitle?:string;coachingText?:string;pricing?:string;pricingSecondary?:string;pricingTertiary?:string;pricingAlt?:string;pricingTitle?:string;pricingText?:string;video?:string;videoAlt?:string;videoTitle?:string;videoText?:string;captions?:string;transcript?:string;customCards?:EditorialCustomCard[]};
export type SiteContact = {phone:string; email:string; responsible:string; bankAccountNumber:string};
export type Site = {id:string; name:string; address:string; timezone:string; currency:string; country:string; openingHours:string; storyHours:number; cancellationHours:number; theme:ThemeId; contact?:SiteContact; editorial?:EditorialMedia; editorialObjects?:Record<string,string>};
export type StaffSchedule = {id:string; userId:string; siteId:string; weekday:number; start:string; end:string};
export type Slot = {id:string; trainerId:string; siteId:string; start:string; end:string};
export type Booking = {id:string; slotId:string; trainerId:string; siteId:string; start:string; end:string; userId:string; status:'pending_trainer'|'pending_member'|'confirmed'|'cancelled'; fitnessAssignmentId?:string};
export type RoutineItem = {id:string; name:string; sets:number; reps:number; rest:number; instructions:string; alternative:string; startImage?:string; endImage?:string; demoImage?:string; fitnessMediaId?:string; duration?:number; effort?:number};
export type Routine = {id:string; trainerId:string; memberId:string; siteId:string; title:string; level:string; objective:string; days:number; items:RoutineItem[]; at:string; version:number; fitnessBundleId?:string};
export type TrainingSession = {id:string; userId:string; routineId:string; at:string; note:string; routineTitle?:string; sets:{itemId:string; itemName?:string; reps:number; load:number; duration:number}[]};
export type Progress = {id:string; userId:string; at:string; weight:number|null; waist:number|null; height:number|null};
export type ThemeId = 'void-purple' | 'gym-green' | 'azul-neon' | 'ambar-fuego';
export type Preferences = {meals:boolean; email:boolean; push:boolean; progress:boolean; theme:ThemeId};
export type Ingredient = {name:string; amount:number; unit:string; fdcId?:number};
export type Recipe = {id:string; siteId:string; title:string; description:string; servings:number; prep:number; cook:number; kcal:number; protein:number; carbs:number; fat:number; image:string; allergens:string[]; ingredients:Ingredient[]; steps:string[]; stepsMedia?:string[]; utensils?:string[]; substitutions?:string[]; routineIds?:string[]; source?:string};
export type Meal = {id:string; userId:string; day:string; label:string; time:string; recipeId:string};
export type Notice = {id:string; userId:string; title:string; body:string; at:string; read:boolean; key:string; bookingId?:string};
export type Message = {id:string; siteId:string; senderId:string; recipientId:string; kind:'text'|'image'|'audio'; text:string; at:string; delivered:boolean; read:boolean; objectPath?:string; contentType?:string; fileName?:string};
export type Story = {id:string; userId:string; siteId:string; caption:string; at:string; expiresAt:string; kind:'image'|'video'|'text'; objectPath:string; contentType:string; hidden:boolean; deleted:boolean};
export type Plan = {id:string; siteId:string; name:string; amount:number; currency:string; interval:'month'|'year'|'once'; stripePrice?:string; published:boolean; validFrom?:string; validUntil?:string};
export type Membership = {userId:string; siteId:string; status:string; planId:string; renewal:string|null; providerId?:string};
export type Payment = {id:string; userId:string; siteId:string; amount:number; currency:string; status:string; at:string; receipt?:string; providerIntent?:string};
export type Invoice = {id:string; userId:string; siteId:string; amount:number; paid:number; currency:string; status:string; at:string; receipt?:string};
export type Audit = {id:string; actorId:string; siteId:string; action:string; targetId:string; at:string};
export type AppActivity = {id:string; userId:string; siteId:string; event:'entrada'|'salida'; at:string};
export type AccessCredential = {id:string; userId:string; siteId:string; label:string; active:boolean; createdAt:string; revokedAt?:string};
export type AccessEventKind = 'member_entry'|'member_exit'|'staff_entry'|'staff_exit';
export type AccessEvent = {id:string; userId:string; siteId:string; kind:AccessEventKind; method:'qr'|'manual'; credentialId?:string; deviceId?:string; at:string; actorId?:string; note?:string; idempotencyKey?:string};
export type AttendanceRecord = {id:string; userId:string; siteId:string; entryAt:string; exitAt?:string; entryMethod:'qr'|'manual'; exitMethod?:'qr'|'manual'; correctedBy?:string; correctionReason?:string; updatedAt:string};
export type StoryReport = {id:string; storyId:string; userId:string; reason:string; status:'open'|'dismissed'|'resolved'; createdAt:string; updatedAt:string};
export type Job = {id:string; key:string; kind:string; payload:Record<string,string>; due:number; attempts:number; lease:number; claim:string|null; status:'ready'|'done'|'dead'};
export type WebPush = {endpoint:string; keys:{auth:string; p256dh:string}};
export type State = {
  demo:boolean; demoRevokedSessions:string[]; sites:Site[]; users:User[]; staffSchedules:StaffSchedule[]; slots:Slot[]; bookings:Booking[];
  assignments:{trainerId:string; memberId:string; siteId:string}[]; routines:Routine[];
  fitness:FitnessState; fitnessAssignments:FitnessAssignment[];
  sessions:TrainingSession[]; progress:Progress[]; preferences:Record<string,Preferences>;
  consent:{userId:string; allowed:boolean; version:string; at:string}[];
  recipes:Recipe[]; recipePreferences:Record<string,{saved:boolean; rating:number}>;
  meals:Meal[]; notices:Notice[]; messages:Message[]; stories:Story[]; reports:StoryReport[];
  plans:Plan[]; memberships:Membership[]; payments:Payment[]; invoices:Invoice[];
  audit:Audit[]; appActivity:AppActivity[]; accessCredentials:AccessCredential[]; accessEvents:AccessEvent[]; attendance:AttendanceRecord[]; jobs:Job[]; stripeEvents:Record<string,{type:string;at:string;created?:string;processed?:string}>;
  stripeCustomers:{userId:string; siteId:string; id:string}[];
  privacy:{id:string; userId:string; type:string; detail:string; at:string; status:string}[];
  webPush:{userId:string; subscription:WebPush}[];
  blackouts:{id:string; trainerId:string; siteId:string; start:string; end:string; reason:string}[];
};

export const defaults: Preferences = {meals:false,email:false,push:false,progress:false,theme:'void-purple'};
export const now = () => new Date().toISOString();
export function enqueue(state: State, key:string, kind:string, payload:Job['payload'], due=Date.now()) {
  if (!state.jobs.some(job=>job.key===key)) {
    state.jobs.push({id:randomUUID(),key,kind,payload,due,attempts:0,lease:0,claim:null,status:'ready'});
  }
}
export function notify(state:State, userId:string, key:string, title:string, body:string, bookingId?:string) {
  if (state.notices.some(notice=>notice.key===key && notice.userId===userId)) return;
  const id = randomUUID();
  state.notices.push({id,userId,title,body,at:now(),read:false,key,...(bookingId?{bookingId}:{})});
  const settings = state.preferences[userId];
  if (settings?.push) enqueue(state, `push:${id}`, 'push', {userId,id});
  if (settings?.email) enqueue(state, `email:${id}`, 'email', {userId,id});
}

export function audit(state:State, user:User, action:string, targetId:string) {
  state.audit.push({id:randomUUID(),actorId:user.id,siteId:user.siteId,action,targetId,at:now()});
}
export function recordAppActivity(state:State, user:User, event:AppActivity['event']) {
  const recent = state.appActivity.filter(item=>item.userId===user.id&&item.event===event).sort((a,b)=>b.at.localeCompare(a.at))[0];
  if(event==='entrada'&&recent&&Date.now()-Date.parse(recent.at)<5*60_000) return;
  state.appActivity.push({id:randomUUID(),userId:user.id,siteId:user.siteId,event,at:now()});
}

export const primarySiteId = 'a4d5eb86-d1cb-4de4-9ade-030eca75151b';
export const editorialBaseCardIds = {
  single: '00000000-0000-4000-8000-000000000001',
  gallery: '00000000-0000-4000-8000-000000000002',
} as const;
export function ensureEditorialBaseCards(site:Site) {
  const existing = site.editorial?.customCards ?? [];
  const base = [
    {id:editorialBaseCardIds.single,title:'Ficha de 1 imagen',text:'Contenido destacado del gimnasio.',alt:'Imagen destacada del gimnasio',photos:['/media/gym-training.webp'],locked:true},
    {id:editorialBaseCardIds.gallery,title:'Ficha de 3 imágenes',text:'Una galería para mostrar el centro.',alt:'Galería de imágenes del gimnasio',photos:['/media/gym-training.webp','/media/gym-coaching.webp','/media/gym-hero.webp'],locked:true},
  ];
  const missing = base.filter(item=>!existing.some(card=>card.id===item.id));
  if(missing.length) site.editorial={...site.editorial,customCards:[...missing,...existing]};
}
export const demoIds = {
  Usuario:'140c5c6e-0673-4f5c-bf4b-6920d3a8b501',
  Entrenador:'140c5c6e-0673-4f5c-bf4b-6920d3a8b502',
  Administrativo:'140c5c6e-0673-4f5c-bf4b-6920d3a8b503',
  Superadmin:'140c5c6e-0673-4f5c-bf4b-6920d3a8b504',
};
const coach2='140c5c6e-0673-4f5c-bf4b-6920d3a8b505';
const member2='140c5c6e-0673-4f5c-bf4b-6920d3a8b506';

export function demoStaffSchedules(siteId:string): StaffSchedule[] {
  return [
    ...[1,2,3,4,5].map(weekday=>({id:randomUUID(),userId:demoIds.Administrativo,siteId,weekday,start:'08:00',end:'16:00'})),
    ...[1,2,3,4,5].map(weekday=>({id:randomUUID(),userId:demoIds.Entrenador,siteId,weekday,start:'06:30',end:'14:30'})),
    ...[2,4,6].map(weekday=>({id:randomUUID(),userId:coach2,siteId,weekday,start:'14:00',end:'20:00'})),
  ];
}

export const foods = [
  {id:173757,name:'Garbanzos cocidos',kcal:164,protein:8.86,carbs:27.42,fat:2.59},
  {id:168878,name:'Arroz blanco cocido',kcal:130,protein:2.69,carbs:28.17,fat:0.28},
  {id:170108,name:'Pimiento rojo crudo',kcal:26,protein:0.99,carbs:6.03,fat:0.3},
];
export function nutrition(items:Ingredient[], servings:number) {
  const values = {kcal:0,protein:0,carbs:0,fat:0};
  for (const item of items) {
    const food = foods.find(food=>food.id===item.fdcId);
    if (!food || item.unit !== 'g') continue;
    for (const key of ['kcal','protein','carbs','fat'] as const) values[key] += food[key]*item.amount/100/servings;
  }
  return {kcal:Math.round(values.kcal),protein:Math.round(values.protein*10)/10,carbs:Math.round(values.carbs*10)/10,fat:Math.round(values.fat*10)/10};
}

export function seedState(demo:boolean):State {
  const state:State = {
    demo, demoRevokedSessions:[], sites:[], users:[], staffSchedules:[], slots:[], bookings:[], assignments:[], routines:[],sessions:[],progress:[],
    fitness:seedFitnessState(), fitnessAssignments:[],
    preferences:{},consent:[],recipes:[],recipePreferences:{},meals:[],notices:[],messages:[],stories:[],reports:[],
    plans:[],memberships:[],payments:[],invoices:[],audit:[],appActivity:[],accessCredentials:[],accessEvents:[],attendance:[],jobs:[],stripeEvents:{},stripeCustomers:[],
    privacy:[],webPush:[],blackouts:[],
  };
  if (!demo) return state;
  const siteId = primarySiteId;
  state.sites.push({id:siteId,name:'App-Gym · Madrid',address:'Madrid, España', timezone:'Europe/Madrid', currency:'EUR', country:'ES', openingHours:'Lunes a viernes · 06:30–22:00\nSábados y domingos · 08:00–15:00',storyHours:24,cancellationHours:2,theme:'void-purple'});
  const day = 86_400_000;
  const roster: [string, string, Role, string?][] = [
    [demoIds.Usuario,'Lucía Martín','Usuario'],
    [demoIds.Entrenador,'Marcos Vega','Entrenador','Fuerza y técnica'],
    [demoIds.Administrativo,'Elena Ruiz','Administrativo'],
    [demoIds.Superadmin,'Álex Serra','Superadmin'],
    [coach2,'Sara Torres','Entrenador','Movilidad y bienestar'],
    [member2,'Nora Díaz','Usuario'],
  ];
  state.users = roster.map(([id,name,role,specialty],index)=>({id,name,role,specialty,siteId,enabled:true,email:`demo-${id.slice(-2)}@example.invalid`,createdAt:new Date(Date.now()-(roster.length-index)*day).toISOString()}));
  for (const [index, person] of state.users.entries()) {
    const entry = new Date(Date.now() - (index + 1) * day); entry.setUTCHours(8, 0, 0, 0);
    const exit = new Date(entry); exit.setUTCHours(17, 0, 0, 0);
    const staff = person.role !== 'Usuario';
    state.accessEvents.push({id:randomUUID(),userId:person.id,siteId,kind:staff?'staff_entry':'member_entry',method:'qr',at:entry.toISOString()});
    state.accessEvents.push({id:randomUUID(),userId:person.id,siteId,kind:staff?'staff_exit':'member_exit',method:'qr',at:exit.toISOString()});
    if (staff) state.attendance.push({id:randomUUID(),userId:person.id,siteId,entryAt:entry.toISOString(),exitAt:exit.toISOString(),entryMethod:'qr',exitMethod:'qr',updatedAt:exit.toISOString()});
  }
  state.staffSchedules.push(...demoStaffSchedules(siteId));
  for (const memberId of [demoIds.Usuario,member2]) state.assignments.push({trainerId:demoIds.Entrenador,memberId,siteId});
  const next = new Date();
  next.setUTCMinutes(0,0,0);
  next.setUTCHours(9);
  for (let index=1;index<=14;index++) {
    for (const trainerId of [demoIds.Entrenador,coach2]) {
      for (const hour of [0,2,7]) {
        const start = next.getTime()+index*day+hour*3_600_000;
        state.slots.push({id:randomUUID(),trainerId,siteId,start:new Date(start).toISOString(),end:new Date(start+45*60_000).toISOString()});
      }
    }
  }
  const firstSlot = state.slots[2];
  state.bookings.push({...firstSlot,id:randomUUID(),slotId:firstSlot.id,userId:demoIds.Usuario,status:'confirmed'});
  for (let index=0;index<14;index++) {
    const date = new Date(Date.now()-(13-index)*day);
    for (const [memberIndex,memberId] of [demoIds.Usuario,member2].entries()) {
      const entry = new Date(date); entry.setUTCHours(8+memberIndex,15,0,0);
      const exit = new Date(date); exit.setUTCHours(17+memberIndex,45,0,0);
      state.appActivity.push({id:randomUUID(),userId:memberId,siteId,event:'entrada',at:entry.toISOString()});
      state.appActivity.push({id:randomUUID(),userId:memberId,siteId,event:'salida',at:exit.toISOString()});
    }
  }
  const item = (name:string, sets:number, reps:number, rest:number, instructions:string, alternative:string, asset?:string):RoutineItem => ({
    id:randomUUID(),name,sets,reps,rest,instructions,alternative,
    ...(asset ? {startImage:`/media/${asset}-inicio.webp`,endImage:`/media/${asset}-final.webp`,demoImage:`/media/exercises/${asset}.gif`} : {}),
  });
  const workout:Routine = {id:randomUUID(),trainerId:demoIds.Entrenador,memberId:demoIds.Usuario,siteId,title:'Fuerza de cuerpo completo',level:'Principiante',objective:'Fuerza general',days:3,at:now(),version:1,items:[
    item('Sentadilla a banco',3,10,60,'Flexiona cadera y rodillas hasta tocar suavemente el banco. Empuja el suelo para volver a levantarte.','Usa un banco más alto.','sentadilla'),
    item('Remo con mancuerna',3,10,60,'Apoya una mano, mantén la espalda neutra y lleva el codo hacia la cadera. Baja con control.','Remo con banda elástica.','remo'),
    item('Plancha',3,1,45,'Apoya antebrazos, mantén la pelvis estable y respira durante 20 segundos.','Apoya las rodillas.','plancha'),
  ]};
  state.routines.push(workout,{...workout,id:randomUUID(),memberId:member2,title:'Movilidad y control',level:'Inicial',objective:'Movilidad y coordinación',items:[item('Sentadilla a banco alto',2,6,75,'Siéntate con control, apoya ambos pies y vuelve a levantarte.','Reduce el recorrido.','sentadilla')]});
  const demoFitnessBundle=state.fitness.library.matrix.find(entry=>entry.muscleGroupId===state.fitness.library.muscleGroups[0]?.id&&entry.level==='Principiante'&&entry.goal==='ganar fuerza'&&entry.isPublished);
  if(demoFitnessBundle) state.fitnessAssignments.push({id:'fitness-assignment-demo',siteId,memberId:demoIds.Usuario,trainerId:demoIds.Entrenador,bundleId:demoFitnessBundle.id,workoutVersionSnapshot:JSON.stringify({workoutTemplateId:demoFitnessBundle.workoutTemplateId,version:1}),nutritionVersionSnapshot:JSON.stringify({nutritionBundleId:demoFitnessBundle.nutritionBundleId,version:1}),startsOn:new Date().toISOString().slice(0,10),status:'assigned',assignedAt:now(),note:'Paquete editorial de demostración; revisa las alternativas antes de entrenar.'});
  state.preferences[demoIds.Usuario]={...defaults,progress:true};
  state.consent.push({userId:demoIds.Usuario,allowed:true,version:'2026-12-08',at:now()});
  const demoWeights = [71.9, 71.5, 71.5, 71.1];
  const demoWaists = [88.4, 87.8, 87.8, 86.9];
  state.progress.push(...demoWeights.map((weight,index)=>({id:randomUUID(),userId:demoIds.Usuario,weight,waist:demoWaists[index],height:null,at:new Date(Date.now()-(28-index*7)*day).toISOString()})));
  const ingredients = foods.map((food,index)=>({name:food.name,amount:[220,180,120][index],unit:'g',fdcId:food.id}));
  const recipe = {id:randomUUID(),siteId,title:'Bowl de arroz y garbanzos',description:'Un plato templado con legumbres, arroz y pimiento, fácil de preparar con antelación.',servings:2,prep:10,cook:15,image:'/media/recipe-cover.webp',allergens:['Revisar trazas de los ingredientes envasados'],ingredients,routineIds:[workout.id],
    steps:['Enjuaga los garbanzos y corta el pimiento en dados pequeños.','Saltea el pimiento hasta que esté tierno y añade los garbanzos.','Reparte el arroz templado y sirve con el salteado.'],
    stepsMedia:['/media/recipe-prep.webp'],utensils:['Tabla','Cuchillo','Sartén'],substitutions:['Si cambias el arroz por quinoa, vuelve a calcular los valores por ración.'],source:'USDA FoodData Central · SR Legacy (2019-04-01) · valores por 100 g',...nutrition(ingredients,2),
  };
  state.recipes.push(recipe);
  for (const [index,day] of ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'].entries()) {
    if (index % 2===0) state.meals.push({id:randomUUID(),userId:demoIds.Usuario,day,label:'Comida',time:'14:00',recipeId:recipe.id});
  }
  state.plans.push(
    {id:'678e0a57-66b2-4c12-8d26-aa84e33950fa',siteId,name:'Esencial',amount:3990,currency:'EUR',interval:'month',published:true},
    {id:'678e0a57-66b2-4c12-8d26-aa84e33950fb',siteId,name:'Anual',amount:39900,currency:'EUR',interval:'year',published:true},
    {id:'678e0a57-66b2-4c12-8d26-aa84e33950fc',siteId,name:'Pase de un día',amount:1200,currency:'EUR',interval:'once',published:true},
  );
  notify(state,demoIds.Usuario,'welcome','¡Bienvenida a App-Gym!','Tu centro y tu plan de entrenamiento están listos.');
  notify(state,demoIds.Usuario,'routine-initial','Ya tienes una rutina asignada','Consulta los ejercicios y registra tu primera sesión.');
  state.stories.push({id:randomUUID(),userId:demoIds.Entrenador,siteId,caption:'Nuestro espacio de fuerza',at:now(),expiresAt:new Date(Date.now()+day).toISOString(),kind:'image',objectPath:'demo/gym-training.webp',contentType:'image/webp',hidden:false,deleted:false});
  return state;
}

