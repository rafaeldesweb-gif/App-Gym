import {randomUUID} from 'node:crypto';
import {Router} from 'express';
import type {Request,Response} from 'express';
import {z} from 'zod';
import {Temporal} from '@js-temporal/polyfill';
import type {Auth} from './auth.ts';
import {ApiError,conflict,forbidden,id,iso,missing,scopedUser,siteContact,text,uuidParam} from './http.ts';
import {audit,defaults,demoStaffSchedules,editorialMediaFields,enqueue,notify,now,nutrition,roles} from './model.ts';
import type {Booking,Recipe,Role,Site,State,User} from './model.ts';
import type {Store} from './store.ts';

const editorialPath=z.string().regex(/^\/media\/editorial\/[a-z0-9][a-z0-9-]{0,80}\.(?:webp|gif|mp4|jpg|png)$/);
const optionalMedia=(extensions:string)=>z.union([z.literal(''),z.string().regex(new RegExp(`^/media/editorial/[a-z0-9][a-z0-9-]{0,80}\\.(?:${extensions})$`))]).optional();
const editableText=(max:number)=>z.string().trim().max(max).optional();
const customCards=z.array(z.strictObject({id:z.string().regex(/^[a-z0-9-]{8,64}$/),label:z.string().trim().max(80).optional(),section:z.enum(['calorias','recetas','bebidas','energeticos','complementos']).optional(),title:z.string().trim().max(120).default('Nueva ficha'),text:z.string().trim().max(500).default(''),alt:z.string().trim().max(240).default(''),priceEur:z.number().finite().min(0).max(999999).optional(),photos:z.array(z.string().regex(/^(?:\/media\/[a-z0-9][a-z0-9-]{0,80}\.(?:webp|gif|jpg|png)|\/api\/v1\/site\/editorial-cards\/[a-z0-9-]{8,64}\/media\/[0-2]\?siteId=[a-f0-9-]{36}(?:&v=\d+)?$)/)).max(3),locked:z.boolean().optional()})).max(24).optional();
const editorial=z.strictObject({logo:editorialPath.optional(),logoAlt:editableText(240),access:editorialPath.optional(),accessAlt:editableText(240),hero:editorialPath.optional(),heroAlt:editableText(240),heroTitle:editableText(120),heroText:editableText(500),training:editorialPath.optional(),trainingAlt:editableText(240),trainingTitle:editableText(100),trainingText:editableText(300),personalTraining:editorialPath.optional(),personalTrainingAlt:editableText(240),personalTrainingTitle:editableText(100),personalTrainingText:editableText(300),weekPlan:editorialPath.optional(),weekPlanAlt:editableText(240),weekPlanTitle:editableText(100),weekPlanText:editableText(300),space:editorialPath.optional(),spaceSecondary:editorialPath.optional(),spaceTertiary:editorialPath.optional(),spaceAlt:editableText(240),spaceTitle:editableText(120),spaceText:editableText(500),coaching:editorialPath.optional(),coachingSecondary:editorialPath.optional(),coachingTertiary:editorialPath.optional(),coachingAlt:editableText(240),coachingTitle:editableText(120),coachingText:editableText(500),pricing:editorialPath.optional(),pricingSecondary:editorialPath.optional(),pricingTertiary:editorialPath.optional(),pricingAlt:editableText(240),pricingTitle:editableText(120),pricingText:editableText(300),video:optionalMedia('mp4'),videoAlt:editableText(240),videoTitle:editableText(120),videoText:editableText(500),captions:optionalMedia('vtt'),transcript:editableText(1800),customCards}).refine(value=>(!value.training||value.trainingAlt)&&(!value.coaching||value.coachingAlt)&&(!value.video||value.captions&&value.transcript));
const days=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const time=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const calendarDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  try {Temporal.PlainDate.from(value);return true;} catch {return false;}
},'Fecha no válida');
const validZone=z.string().max(80).refine(value=>{
  try {new Intl.DateTimeFormat('es-ES',{timeZone:value});return true;} catch {return false;}
});
function analysisFor(state:State,site:Site) {
  const today=Temporal.Now.zonedDateTimeISO(site.timezone).toPlainDate();
  const dates=Array.from({length:14},(_,index)=>today.subtract({days:13-index}));
  const keys=dates.map(date=>date.toString());
  const dateOf=(value:string)=>Temporal.Instant.from(value).toZonedDateTimeISO(site.timezone).toPlainDate().toString();
  const members=state.users.filter(user=>user.siteId===site.id&&user.enabled&&user.role==='Usuario');
  const bookings=state.bookings.filter(item=>item.siteId===site.id&&item.status!=='cancelled');
  const payments=state.payments.filter(item=>item.siteId===site.id&&item.currency===site.currency&&['paid','partially_refunded'].includes(item.status));
  const invoices=state.invoices.filter(item=>item.siteId===site.id&&item.currency===site.currency&&item.status==='open'&&item.amount>item.paid);
  const activity=state.appActivity.filter(item=>item.siteId===site.id);
  const countByDay=(items:{at:string}[])=>keys.map(key=>items.filter(item=>dateOf(item.at)===key).length);
  const uniqueMembersByDay=(items:{userId:string;at:string}[])=>keys.map(key=>new Set(items.filter(item=>dateOf(item.at)===key).map(item=>item.userId)).size);
  return {
    labels:dates.map(date=>date.toLocaleString('es-ES',{day:'2-digit',month:'short'}).replace('.','')),
    members:keys.map(key=>members.filter(member=>member.createdAt&&dateOf(member.createdAt)<=key).length),
    paidMembers:uniqueMembersByDay(payments),
    unpaidMembers:uniqueMembersByDay(invoices),
    bookings:countByDay(bookings.map(item=>({at:item.start}))),
    income:keys.map(key=>payments.filter(item=>dateOf(item.at)===key).reduce((sum,item)=>sum+item.amount,0)),
    appEntries:countByDay(activity.filter(item=>item.event==='entrada')),
    appExits:countByDay(activity.filter(item=>item.event==='salida')),
  };
}
export const activePlan=(plan:State['plans'][number],siteId:string,date=now())=>plan.published&&plan.siteId===siteId&&(!plan.validFrom||plan.validFrom<=date)&&(!plan.validUntil||plan.validUntil>date);
function siteView(site:State['sites'][number]) {
  const {editorialObjects:_editorialObjects,...safe}=site;
  const editorial={...site.editorial};
  for(const field of editorialMediaFields) if(site.editorialObjects?.[field]) {
    const objectPath=site.editorialObjects[field]??'';
    const kind=objectPath.endsWith('.mp4')?'video':objectPath.endsWith('.gif')?'gif':'image';
    editorial[field]=`/api/v1/site/editorial/${field}?siteId=${encodeURIComponent(site.id)}&type=${kind}`;
  }
  return {...safe,storyHours:24,...(Object.keys(editorial).length?{editorial}: {})};
}
const publicSite=(site:State['sites'][number])=>{const {contact:_contact,...safe}=siteView(site);return safe;};
const planView=(plan:State['plans'][number])=>({id:plan.id,name:plan.name,amount:plan.amount,currency:plan.currency,interval:plan.interval});
const avatarUrl=(userId:string)=>`/api/v1/profile/avatar?userId=${encodeURIComponent(userId)}`;
const trainers=(state:State,siteId:string,includeAvatars=false)=>state.users.filter(user=>user.enabled&&user.siteId===siteId&&user.role==='Entrenador').map(user=>({id:user.id,name:user.name,specialty:user.specialty??'Entrenamiento personal',...(includeAvatars&&user.avatarPath?{avatarUrl:avatarUrl(user.id)}:{})}));
const memberName=(state:State,userId:string)=>state.users.find(user=>user.id===userId)?.name??'Socio';
const dayNames=['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const normalized=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es-ES');
function openingDays(prefix:string) {
  const value=normalized(prefix);
  const found=dayNames.flatMap((day,index)=>{const position=value.indexOf(normalized(day));return position<0?[]:[{index:index+1,position}];}).sort((a,b)=>a.position-b.position);
  if(!found.length) return [];
  if(/\ba\b/.test(value)&&found.length>=2) {
    const result=[found[0].index];
    for(let day=found[0].index;day!==found.at(-1)!.index;) {day=day===7?1:day+1;result.push(day);}
    return result;
  }
  return [...new Set(found.map(item=>item.index))];
}
function openingRanges(hours:Site['openingHours'],weekday:number) {
  const lines=typeof hours==='string'?hours.split(/\r?\n/):Array.isArray(hours)?hours:Object.entries(hours).map(([day,value])=>`${day}: ${value}`);
  return lines.flatMap(line=>{
    const match=/(\d{1,2}):([0-5]\d)\s*[–—-]\s*(\d{1,2}):([0-5]\d)/.exec(line);
    if(!match||!openingDays(line.slice(0,match.index)).includes(weekday)) return [];
    const start=`${String(Number(match[1])).padStart(2,'0')}:${match[2]}`;
    const end=`${String(Number(match[3])).padStart(2,'0')}:${match[4]}`;
    return start<end?[{start,end}]:[];
  });
}
function localTime(value:string,zone:string) {
  return new Intl.DateTimeFormat('es-ES',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
}
function agendaTimeline(opening:{start:string;end:string}[],bookings:{id:string;memberName:string;trainerName:string;start:string;end:string}[],zone:string) {
  const localBookings=bookings.map(booking=>({...booking,start:localTime(booking.start,zone),end:localTime(booking.end,zone)}));
  const boundaries=new Set(['00:00','24:00']);
  for(const range of opening) {boundaries.add(range.start);boundaries.add(range.end);}
  for(const booking of localBookings) {boundaries.add(booking.start);boundaries.add(booking.end);}
  const points=[...boundaries].sort();
  return points.slice(0,-1).flatMap((start,index)=>{
    const end=points[index+1];
    if(start>=end) return [];
    const booking=localBookings.find(item=>item.start<end&&start<item.end);
    const open=opening.some(range=>range.start<=start&&end<=range.end);
    return [{start,end,status:booking?'reserved':open?'available':'closed',...(booking?{bookingId:booking.id,label:`${booking.memberName} · ${booking.trainerName}`}:{})}];
  });
}
const bookingView=(state:State,booking:Booking)=>{
  const member=state.users.find(user=>user.id===booking.userId);
  const trainer=state.users.find(user=>user.id===booking.trainerId);
  return {
    id:booking.id,memberId:booking.userId,trainerId:booking.trainerId,start:booking.start,end:booking.end,status:booking.status,
    trainerName:trainer?.name??'Entrenador',memberName:member?.name??'Socio',
    ...(trainer?.avatarPath?{trainerAvatarUrl:avatarUrl(trainer.id)}:{}),
    ...(member?.avatarPath?{memberAvatarUrl:avatarUrl(member.id)}:{}),
  };
};
function overlaps(first:{start:string;end:string},second:{start:string;end:string}) {
  return first.start<second.end && second.start<first.end;
}
function slotFor(state:State,user:User,slotId:string,interval:{start:string;end:string},bookingId?:string,memberId=user.id) {
  const slot=state.slots.find(slot=>slot.id===slotId&&slot.siteId===user.siteId&&slot.end>now());
  if(!slot) throw missing();
  const site=state.sites.find(site=>site.id===slot.siteId);
  if(!site) throw missing();
  const trainer=state.users.find(trainer=>trainer.id===slot.trainerId&&trainer.enabled&&trainer.role==='Entrenador'&&trainer.siteId===user.siteId);
  if(!trainer) throw missing();
  const duration=(Date.parse(interval.end)-Date.parse(interval.start))/60_000;
  const startMinute=Temporal.Instant.from(interval.start).toZonedDateTimeISO(site.timezone).minute;
  if(!Number.isFinite(duration)||interval.start>=interval.end||interval.start<=now()||interval.start<slot.start||interval.end>slot.end||duration<15||duration>180||duration%15!==0||startMinute!==0) {
    throw new ApiError(422,'El horario solicitado no cabe en la disponibilidad publicada');
  }
  if(state.blackouts.some(block=>block.trainerId===slot.trainerId&&overlaps(block,interval))) throw conflict('Ese horario no está disponible');
  if(state.bookings.some(booking=>booking.id!==bookingId&&booking.status!=='cancelled'&&overlaps(booking,interval)&&(booking.trainerId===slot.trainerId||booking.userId===memberId))) {
    throw conflict('Ese horario ya está reservado');
  }
  return slot;
}
function noticeBooking(state:State,booking:Booking,action:string) {
  const key=`booking:${booking.id}:${action}:${booking.start}`;
  for(const uid of [booking.userId,booking.trainerId]) {
    notify(state,uid,key,action,'Consulta la agenda para ver los detalles de la cita.');
    if (booking.status==='confirmed') {
      enqueue(state,`reminder:${booking.id}:${uid}:${booking.start}`,'booking-reminder',{id:booking.id,userId:uid,start:booking.start},Math.max(Date.now(),Date.parse(booking.start)-3_600_000));
    }
  }
}
function noticeBookingRequest(state:State,booking:Booking,requester:'Usuario'|'Entrenador') {
  const requesterId=requester==='Usuario'?booking.userId:booking.trainerId;
  const recipientId=requester==='Usuario'?booking.trainerId:booking.userId;
  const key=`booking:${booking.id}:request:${booking.start}`;
  notify(state,recipientId,key,requester==='Usuario'?'Nueva solicitud de cita':'Nueva propuesta de cita',
    requester==='Usuario'?'Confirma o rechaza esta cita desde este aviso.':'Tu entrenador te propone una cita. Confirma o cancela desde tu agenda.',booking.id);
  notify(state,requesterId,key,requester==='Usuario'?'Solicitud de cita enviada':'Propuesta de cita enviada','La otra persona debe confirmar la cita.',booking.id);
}

export function domainRoutes(store:Store,auth:Auth,storyToken:(storyId:string,userId:string,expiry:string)=>string) {
  const router=Router();
  async function change<T>(req:Request,res:Response,allowed:Role[]|undefined,fn:(state:State,user:User)=>T) {
    const {user,current}=await auth.access(req,res);
    return store.mutate(state=>{
      const actor=scopedUser(state,user.id,allowed);
      if(actor.role!=='Usuario'&&!current.assured) throw forbidden();
      return fn(state,actor);
    });
  }
  router.get('/public',async(req,res)=>{
    const state=await store.read();
    const siteId=z.uuid().optional().parse(req.query.siteId);
    const site=siteId?state.sites.find(site=>site.id===siteId):state.sites[0];
    res.json({demo:state.demo,site:site?publicSite(site):null,trainers:site?trainers(state,site.id):[],plans:site?state.plans.filter(plan=>activePlan(plan,site.id)).map(planView):[]});
  });
  router.get('/dashboard',async(_req,res)=>{
    const {state,user,site}=await auth.access(_req,res);
    const timestamp=now();
    const siteId=site.id;
    const isMember=user.role==='Usuario';
    const isTrainer=user.role==='Entrenador';
    const staff=!isMember&&!isTrainer;
    const owns=(entry:{userId:string})=>entry.userId===user.id;
    const inScope=(entry:{siteId:string})=>entry.siteId===siteId;
    const membership=state.memberships.find(entry=>owns(entry)&&inScope(entry));
    const bookings=state.bookings.filter(booking=>inScope(booking)&&(staff||booking.userId===user.id||booking.trainerId===user.id));
    const members=state.users.filter(entry=>entry.enabled&&inScope(entry)&&entry.role==='Usuario');
    const routine=state.routines.filter(entry=>inScope(entry)&&entry.memberId===user.id).sort((a,b)=>b.at.localeCompare(a.at))[0]??null;
    const sessionView=(session:State['sessions'][number])=>{
      const sessionRoutine=state.routines.find(entry=>entry.id===session.routineId&&entry.siteId===siteId);
      return {
        ...session,
        ...(sessionRoutine?{routineTitle:sessionRoutine.title}:{}),
        sets:session.sets.map(set=>({...set,itemName:sessionRoutine?.items.find(item=>item.id===set.itemId)?.name??'Ejercicio'})),
      };
    };
    const storyScope=state.stories.filter(story=>inScope(story)&&!story.deleted&&story.expiresAt>timestamp&&(!story.hidden||user.role==='Superadmin'));
    const payments=state.payments.filter(entry=>inScope(entry)&&(staff||owns(entry)));
    const invoices=state.invoices.filter(entry=>inScope(entry)&&(staff||owns(entry)));
    const activeBookings=bookings.filter(entry=>entry.status==='confirmed');
    const definitions=state.preferences[user.id]??defaults;
    res.json({
      site:user.role==='Superadmin'?siteView(site):publicSite(site),trainers:trainers(state,siteId,true),plans:state.plans.filter(plan=>activePlan(plan,siteId)).map(planView),
      bookings:bookings.map(booking=>bookingView(state,booking)),routine,
      routines:user.role==='Superadmin'
        ? state.routines.filter(inScope).map(entry=>({...entry,memberName:memberName(state,entry.memberId),trainerName:memberName(state,entry.trainerId),siteName:site.name,sessions:state.sessions.filter(session=>session.routineId===entry.id)}))
        : isTrainer?state.routines.filter(entry=>inScope(entry)&&entry.trainerId===user.id):[],
      recipes:state.recipes.filter(inScope).map(recipe=>({...recipe,nutritionSource:recipe.source,...(state.recipePreferences[`${user.id}:${recipe.id}`]??{saved:false,rating:0})})),
      meals:state.meals.filter(owns), notices:state.notices.filter(owns).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,100).map(({id,title,body,at,read,bookingId})=>({id,title,body,at,read,...(bookingId?{bookingId}:{})})),
      stories:storyScope.map(story=>({id:story.id,at:story.at,authorId:story.userId,author:memberName(state,story.userId),caption:story.caption,expiresAt:story.expiresAt,kind:story.kind,mine:owns(story),hidden:story.hidden,...(story.kind!=='text'?{mediaUrl:`/api/v1/stories/${story.id}/media?grant=${encodeURIComponent(storyToken(story.id,user.id,story.expiresAt))}`}:{})})),
      membership:membership?{status:membership.status,planId:membership.planId,renewal:membership.renewal}:null,
      payments:payments.sort((a,b)=>b.at.localeCompare(a.at)).map(({id,amount,currency,status,at,receipt})=>({id,amount,currency,status,at,receipt})),
      invoices:invoices.sort((a,b)=>b.at.localeCompare(a.at)).map(({id,amount,paid,currency,status,at,receipt})=>({id,amount,paid,currency,status,at,receipt})),
      progress:definitions.progress?state.progress.filter(owns):[],sessions:state.sessions.filter(owns).sort((a,b)=>b.at.localeCompare(a.at)).map(sessionView),
      messagesUnread:state.messages.filter(message=>message.siteId===siteId&&message.recipientId===user.id&&!message.read).length,
      members:(staff?members:isTrainer?members.filter(entry=>state.assignments.some(link=>link.siteId===siteId&&link.trainerId===user.id&&link.memberId===entry.id)):[]).map(entry=>({id:entry.id,name:entry.name,...(entry.avatarPath?{avatarUrl:avatarUrl(entry.id)}:{})})),
      users:user.role==='Superadmin'?state.users.filter(inScope).map(entry=>({id:entry.id,name:entry.name,role:entry.role,enabled:entry.enabled,...(entry.avatarPath?{avatarUrl:avatarUrl(entry.id)}:{})})):[],
      reports:user.role==='Superadmin'?state.reports.filter(report=>storyScope.some(story=>story.id===report.storyId)).map(({id,storyId,reason,status,createdAt,updatedAt})=>({id,storyId,reason,status,createdAt,updatedAt})):[],
      audit:user.role==='Superadmin'?state.audit.filter(inScope).slice(-30).reverse().map(({id,action,at})=>({id,action,at})):[],
      metrics:{
        members:staff?members.length:0,
        bookings:activeBookings.length,
        income:staff?payments.filter(entry=>entry.currency===site.currency&&['paid','partially_refunded'].includes(entry.status)).reduce((sum,entry)=>sum+entry.amount,0):0,
        pending:staff?invoices.filter(entry=>entry.currency===site.currency&&entry.status==='open').reduce((sum,entry)=>sum+Math.max(0,entry.amount-entry.paid),0):0,
      },
      analysis:staff?analysisFor(state,site):undefined,
    });
  });
  router.get('/agenda',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    if(user.role!=='Superadmin') throw forbidden();
    const date=calendarDate.parse(req.query.date);
    const requestedSite=z.uuid().optional().parse(req.query.siteId);
    const selectedSite=state.sites.find(site=>site.id===(requestedSite??user.siteId));
    if(!selectedSite) throw missing();
    const plainDate=Temporal.PlainDate.from(date);
    const dayStart=Temporal.PlainDateTime.from(`${date}T00:00`).toZonedDateTime(selectedSite.timezone).toInstant().toString();
    const nextDate=plainDate.add({days:1}).toString();
    const dayEnd=Temporal.PlainDateTime.from(`${nextDate}T00:00`).toZonedDateTime(selectedSite.timezone).toInstant().toString();
    const schedules=state.staffSchedules.length?state.staffSchedules:state.demo?demoStaffSchedules(selectedSite.id):[];
    const selectedUsers=state.users.filter(entry=>entry.enabled&&entry.siteId===selectedSite.id&&entry.role!=='Usuario');
    const rangesFor=(staff:User)=>{
      const scheduled=schedules.filter(schedule=>schedule.userId===staff.id&&schedule.siteId===selectedSite.id&&schedule.weekday===plainDate.dayOfWeek);
      if(scheduled.length) return scheduled.map(({start,end})=>({start,end}));
      if(staff.role!=='Entrenador') return [];
      return state.slots.filter(slot=>slot.siteId===selectedSite.id&&slot.trainerId===staff.id&&slot.start<dayEnd&&slot.end>dayStart)
        .map(slot=>({start:localTime(slot.start,selectedSite.timezone),end:localTime(slot.end,selectedSite.timezone)}));
    };
    const trainersForDay=selectedUsers.filter(entry=>entry.role==='Entrenador').flatMap(entry=>{
      const ranges=rangesFor(entry);
      return ranges.length?[{id:entry.id,name:entry.name,specialty:entry.specialty??'Entrenamiento personal',avatarUrl:entry.avatarPath?avatarUrl(entry.id):undefined,siteId:selectedSite.id,siteName:selectedSite.name,ranges}]:[];
    });
    const administratorsForDay=selectedUsers.filter(entry=>entry.role==='Administrativo').flatMap(entry=>{
      const ranges=rangesFor(entry);
      return ranges.length?[{id:entry.id,name:entry.name,avatarUrl:entry.avatarPath?avatarUrl(entry.id):undefined,siteId:selectedSite.id,siteName:selectedSite.name,ranges}]:[];
    });
    const bookings=state.bookings.filter(booking=>booking.siteId===selectedSite.id&&booking.status!=='cancelled'&&booking.start<dayEnd&&booking.end>dayStart)
      .sort((a,b)=>a.start.localeCompare(b.start))
      .map(booking=>bookingView(state,booking));
    const opening=openingRanges(selectedSite.openingHours,plainDate.dayOfWeek);
    res.json({
      date,site:{id:selectedSite.id,name:selectedSite.name,timezone:selectedSite.timezone,openingHours:selectedSite.openingHours},
      sites:state.sites.map(site=>({id:site.id,name:site.name,timezone:site.timezone})),
      opening,trainers:trainersForDay,administrators:administratorsForDay,bookings,timeline:agendaTimeline(opening,bookings,selectedSite.timezone),
    });
  });
  router.get('/slots',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const trainerId=z.uuid().optional().parse(req.query.trainerId);
    const memberId=z.uuid().optional().parse(req.query.memberId);
    if(user.role==='Entrenador'&&trainerId&&trainerId!==user.id) throw missing();
    if(memberId&&user.role!=='Entrenador') throw forbidden();
    if(memberId&&(!state.users.some(member=>member.id===memberId&&member.siteId===user.siteId&&member.enabled&&member.role==='Usuario')||
      !state.assignments.some(link=>link.siteId===user.siteId&&link.trainerId===user.id&&link.memberId===memberId))) throw missing();
    const targetTrainerId=user.role==='Entrenador'?user.id:trainerId;
    const slots=state.slots.filter(slot=>slot.siteId===user.siteId&&slot.end>now()&&(!targetTrainerId||slot.trainerId===targetTrainerId)&&
      state.users.some(trainer=>trainer.id===slot.trainerId&&trainer.enabled&&trainer.role==='Entrenador'));
    res.json(slots.sort((a,b)=>a.start.localeCompare(b.start)).map(slot=>({
      ...slot,
      occupied:state.bookings.filter(booking=>booking.slotId===slot.id&&booking.status!=='cancelled').map(({start,end,status})=>({start,end,status})),
      blocked:state.blackouts.filter(block=>block.trainerId===slot.trainerId&&overlaps(block,slot)).map(({start,end})=>({start,end})),
    })));
  });
  const slotInput=z.union([
    z.strictObject({start:iso,end:iso}),
    z.strictObject({localStart:z.string().regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/),minutes:z.number().int().min(15).max(24*60).refine(value=>value%15===0)}),
  ]);
  router.post('/slots',async(req,res)=>{
    const body=slotInput.parse(req.body);
    const slot=await change(req,res,['Entrenador'],(state,actor)=>{
      const site=state.sites.find(site=>site.id===actor.siteId);
      if(!site) throw missing();
      let interval:{start:string;end:string};
      try {
        if('start' in body) {
          interval={start:body.start,end:body.end};
        } else {
          const startLocal=Temporal.PlainDateTime.from(`${body.localStart}:00`);
          const endLocal=startLocal.add({minutes:body.minutes});
          interval={
            start:startLocal.toZonedDateTime(site.timezone,{disambiguation:'reject'}).toInstant().toString(),
            end:endLocal.toZonedDateTime(site.timezone,{disambiguation:'reject'}).toInstant().toString(),
          };
        }
      } catch {
        throw new ApiError(422,'La hora local no existe o es ambigua por el cambio horario');
      }
      const duration=(Date.parse(interval.end)-Date.parse(interval.start))/60_000;
      if(!Number.isFinite(duration)||interval.start>=interval.end||interval.start<=now()||duration<15||duration>24*60||duration%15!==0||
        Date.parse(interval.start)>Date.now()+180*86_400_000) {
        throw new ApiError(422,'La franja debe ser futura, durar entre 15 minutos y 24 horas y estar dentro de los próximos 180 días');
      }
      if(state.slots.some(existing=>existing.trainerId===actor.id&&overlaps(existing,interval))||
        state.blackouts.some(block=>block.trainerId===actor.id&&overlaps(block,interval))) throw conflict('Una de las franjas se superpone con tu disponibilidad');
      const created={id:randomUUID(),siteId:actor.siteId,trainerId:actor.id,...interval};
      state.slots.push(created);
      return created;
    });
    res.status(201).json(slot);
  });
  router.post('/blackouts',async(req,res)=>{
    const body=z.strictObject({start:iso,end:iso,reason:text(140)}).parse(req.body);
    if(body.start>=body.end||body.end<=now()) throw new ApiError(422,'Revisa el intervalo');
    const item=await change(req,res,['Entrenador'],(state,actor)=>{
      if(state.bookings.some(booking=>booking.trainerId===actor.id&&booking.status!=='cancelled'&&overlaps(booking,body))) throw conflict('Primero resuelve las citas que coinciden');
      const blackout={...body,id:randomUUID(),trainerId:actor.id,siteId:actor.siteId};
      state.blackouts.push(blackout);
      return blackout;
    });
    res.status(201).json(item);
  });
  router.post('/bookings',async(req,res)=>{
    const body=z.strictObject({slotId:id,start:iso,end:iso}).parse(req.body);
    const item=await change(req,res,['Usuario'],(state,user)=>{
      const interval={start:body.start,end:body.end};
      const slot=slotFor(state,user,body.slotId,interval);
      const booking:Booking={...interval,id:randomUUID(),slotId:slot.id,trainerId:slot.trainerId,siteId:slot.siteId,userId:user.id,status:'pending_trainer'};
      state.bookings.push(booking);
      noticeBookingRequest(state,booking,'Usuario');
      return bookingView(state,booking);
    });
    res.status(201).json(item);
  });
  router.post('/bookings/proposals',async(req,res)=>{
    const body=z.strictObject({slotId:id,memberId:id,start:iso,end:iso}).parse(req.body);
    const item=await change(req,res,['Entrenador'],(state,trainer)=>{
      const member=state.users.find(user=>user.id===body.memberId&&user.siteId===trainer.siteId&&user.enabled&&user.role==='Usuario');
      if(!member||!state.assignments.some(link=>link.siteId===trainer.siteId&&link.trainerId===trainer.id&&link.memberId===member.id)) throw missing();
      const interval={start:body.start,end:body.end};
      const slot=slotFor(state,trainer,body.slotId,interval,undefined,member.id);
      if(slot.trainerId!==trainer.id) throw missing();
      const booking:Booking={...interval,id:randomUUID(),slotId:slot.id,trainerId:slot.trainerId,siteId:slot.siteId,userId:member.id,status:'pending_member'};
      state.bookings.push(booking);
      noticeBookingRequest(state,booking,'Entrenador');
      return bookingView(state,booking);
    });
    res.status(201).json(item);
  });
  router.patch('/bookings/:id/confirmation',async(req,res)=>{
    const bookingId=uuidParam(req);
    const item=await change(req,res,['Usuario','Entrenador'],(state,actor)=>{
      const booking=state.bookings.find(item=>item.id===bookingId&&item.siteId===actor.siteId&&
        (actor.role==='Usuario'?item.userId===actor.id:item.trainerId===actor.id));
      if(!booking) throw missing();
      const mayConfirm=booking.status==='pending_trainer'&&actor.role==='Entrenador'||
        booking.status==='pending_member'&&actor.role==='Usuario';
      if(!mayConfirm) throw conflict('No hay una cita pendiente de confirmar para tu cuenta');
      booking.status='confirmed';
      noticeBooking(state,booking,'Reserva confirmada');
      return bookingView(state,booking);
    });
    res.json(item);
  });
  function editableBooking(state:State,user:User,bookingId:string) {
    const booking=state.bookings.find(item=>item.id===bookingId&&item.siteId===user.siteId&&item.userId===user.id);
    if(!booking) throw missing();
    const site=state.sites.find(site=>site.id===user.siteId);
    if(booking.status==='confirmed'&&Date.parse(booking.start)-Date.now()<(site?.cancellationHours??2)*3_600_000) throw conflict('Ya pasó el plazo de cambio de esta cita');
    return booking;
  }
  router.patch('/bookings/:id',async(req,res)=>{
    const body=z.strictObject({slotId:id,start:iso,end:iso}).parse(req.body);
    const bookingId=uuidParam(req);
    const item=await change(req,res,['Usuario'],(state,user)=>{
      const booking=editableBooking(state,user,bookingId);
      if(booking.status!=='confirmed') throw conflict('Solo se pueden reprogramar citas confirmadas');
       if(booking.slotId===body.slotId&&booking.start===body.start&&booking.end===body.end) return bookingView(state,booking);
      const oldTrainer=booking.trainerId;
       const interval={start:body.start,end:body.end};
       const slot=slotFor(state,user,body.slotId,interval,booking.id);
       Object.assign(booking,{slotId:slot.id,trainerId:slot.trainerId,siteId:slot.siteId,...interval});
      noticeBooking(state,booking,'Reserva reprogramada');
      if(oldTrainer!==slot.trainerId) notify(state,oldTrainer,`move:${booking.id}:${slot.id}`,'Reserva reprogramada','Una de tus citas ha cambiado. Consulta la agenda.');
      return bookingView(state,booking);
    });
    res.json(item);
  });
  router.delete('/bookings/:id',async(req,res)=>{
    const bookingId=uuidParam(req);
    await change(req,res,['Usuario','Entrenador'],(state,actor)=>{
      const booking=state.bookings.find(item=>item.id===bookingId&&item.siteId===actor.siteId&&
        (actor.role==='Usuario'?item.userId===actor.id:item.trainerId===actor.id));
      if(!booking) throw missing();
      if(booking.status==='cancelled') return;
      if(booking.status==='confirmed') {
        if(actor.role!=='Usuario') throw forbidden();
        const site=state.sites.find(site=>site.id===actor.siteId);
        if(Date.parse(booking.start)-Date.now()<(site?.cancellationHours??2)*3_600_000) throw conflict('Ya pasó el plazo de cambio de esta cita');
      }
      const previousStatus=booking.status;
      booking.status='cancelled';
      const action=previousStatus==='pending_trainer'&&actor.role==='Entrenador'?'Solicitud de cita rechazada'
        :previousStatus==='pending_member'&&actor.role==='Usuario'?'Propuesta de cita rechazada':'Reserva cancelada';
      noticeBooking(state,booking,action);
    });
    res.status(204).end();
  });

  const routineItem=z.strictObject({name:text(120),sets:z.number().int().min(1).max(12),reps:z.number().int().min(1).max(1000),rest:z.number().int().min(0).max(1200),instructions:text(700),alternative:z.string().trim().max(250),fitnessMediaId:z.string().regex(/^media-[a-z0-9-]+$/).optional(),duration:z.number().int().min(1).max(3600).optional(),effort:z.number().int().min(1).max(10).optional()});
  router.post('/routines',async(req,res)=>{
    const body=z.strictObject({memberId:id,title:text(100),level:text(60),objective:text(120),days:z.number().int().min(1).max(7).default(1),fitnessBundleId:z.string().regex(/^matrix-[a-z0-9-]+$/).optional(),items:z.array(routineItem).min(1).max(30)}).parse(req.body);
    const routine=await change(req,res,['Entrenador'],(state,user)=>{
      if(!state.assignments.some(link=>link.siteId===user.siteId&&link.trainerId===user.id&&link.memberId===body.memberId)||
        !state.users.some(member=>member.id===body.memberId&&member.siteId===user.siteId&&member.enabled&&member.role==='Usuario')) throw forbidden();
      const previous=state.routines.filter(item=>item.memberId===body.memberId&&item.siteId===user.siteId&&item.title===body.title);
      const routine={...body,id:randomUUID(),trainerId:user.id,siteId:user.siteId,items:body.items.map(item=>({...item,id:randomUUID()})),at:now(),version:Math.max(0,...previous.map(item=>item.version))+1};
      state.routines.push(routine);
      notify(state,body.memberId,`routine:${routine.id}`,'Nueva rutina disponible','Consulta tu ficha de entrenamiento desde Inicio.');
      return routine;
    });
    res.status(201).json(routine);
  });
  router.post('/training',async(req,res)=>{
    const body=z.strictObject({routineId:id,note:z.string().trim().max(1000).default(''),sets:z.array(z.strictObject({itemId:id,reps:z.number().int().min(0).max(1000),load:z.number().min(0).max(2000),duration:z.number().int().min(0).max(86_400)})).min(1).max(360)}).parse(req.body);
    const session=await change(req,res,['Usuario'],(state,user)=>{
      const routine=state.routines.find(entry=>entry.id===body.routineId&&entry.memberId===user.id&&entry.siteId===user.siteId);
      if(!routine) throw missing();
      if(body.sets.some(set=>!routine.items.some(item=>item.id===set.itemId))) throw new ApiError(422,'La sesión contiene ejercicios ajenos a la rutina');
      if(routine.items.some(item=>body.sets.filter(set=>set.itemId===item.id).length>item.sets)) throw new ApiError(422,'Revisa la cantidad de series por ejercicio');
      const session={...body,id:randomUUID(),userId:user.id,at:now()};
      state.sessions.push(session);
      return session;
    });
    res.status(201).json(session);
  });
  router.delete('/training/:id',async(req,res)=>{
    const itemId=uuidParam(req);
    await change(req,res,['Usuario'],(state,user)=>{
      if(!state.sessions.some(entry=>entry.id===itemId&&entry.userId===user.id)) throw missing();
      state.sessions=state.sessions.filter(entry=>entry.id!==itemId);
      audit(state,user,'training.remove',itemId);
    });
    res.status(204).end();
  });
  const measures=z.strictObject({weight:z.number().min(20).max(500).nullish(),waist:z.number().min(25).max(400).nullish(),height:z.number().min(50).max(300).nullish()}).refine(value=>value.weight!=null||value.waist!=null||value.height!=null);
  router.post('/progress',async(req,res)=>{
    const body=measures.parse(req.body);
    const item=await change(req,res,['Usuario'],(state,user)=>{
      if(!state.preferences[user.id]?.progress) throw forbidden();
      const item={id:randomUUID(),userId:user.id,at:now(),weight:body.weight??null,waist:body.waist??null,height:body.height??null};
      state.progress.push(item);
      return item;
    });
    res.status(201).json(item);
  });
  router.patch('/progress/:id',async(req,res)=>{
    const body=measures.parse(req.body);
    const itemId=uuidParam(req);
    const item=await change(req,res,['Usuario'],(state,user)=>{
      if(!state.preferences[user.id]?.progress) throw forbidden();
      const entry=state.progress.find(item=>item.id===itemId&&item.userId===user.id);
      if(!entry) throw missing();
      if(body.weight!==undefined) entry.weight=body.weight;
      if(body.waist!==undefined) entry.waist=body.waist;
      if(body.height!==undefined) entry.height=body.height;
      audit(state,user,'progress.correct',itemId);
      return entry;
    });
    res.json(item);
  });
  router.delete('/progress/:id',async(req,res)=>{
    const itemId=uuidParam(req);
    await change(req,res,['Usuario'],(state,user)=>{
      if(!state.progress.some(entry=>entry.id===itemId&&entry.userId===user.id)) throw missing();
      state.progress=state.progress.filter(entry=>entry.id!==itemId);
      audit(state,user,'progress.remove',itemId);
    });
    res.status(204).end();
  });

  const recipeInput=z.strictObject({title:text(110),description:text(300),servings:z.number().int().min(1).max(24),prep:z.number().int().min(0).max(2880),cook:z.number().int().min(0).max(2880),allergens:z.array(text(90)).min(1).max(30),ingredients:z.array(z.strictObject({name:text(90),amount:z.number().positive().max(10000),unit:z.enum(['g','ml','uds']),fdcId:z.number().int().positive().optional()})).min(1).max(40),steps:z.array(text(500)).min(1).max(30),utensils:z.array(text(100)).max(25).optional(),substitutions:z.array(text(250)).max(20).optional(),routineIds:z.array(id).max(20).optional(),image:editorialPath.or(z.literal('')).optional(),stepsMedia:z.array(editorialPath.or(z.literal(''))).max(30).optional()});
  router.post('/recipes',async(req,res)=>{
    const body=recipeInput.parse(req.body);
    const item=await change(req,res,['Superadmin'],(state,user)=>{
      if(body.routineIds?.some(routineId=>!state.routines.some(routine=>routine.id===routineId&&routine.siteId===user.siteId))) throw forbidden();
      const recipe:Recipe={...body,id:randomUUID(),siteId:user.siteId,image:body.image??'',source:'USDA FoodData Central · estimación parcial si faltan referencias',...nutrition(body.ingredients,body.servings)};
      state.recipes.push(recipe);
      audit(state,user,'recipe.publish',recipe.id);
      return recipe;
    });
    res.status(201).json(item);
  });
  router.patch('/recipes/:id',async(req,res)=>{
    const recipeId=uuidParam(req);
    const body=recipeInput.partial().parse(req.body);
    const item=await change(req,res,['Superadmin'],(state,user)=>{
      const recipe=state.recipes.find(entry=>entry.id===recipeId&&entry.siteId===user.siteId);
      if(!recipe) throw missing();
      if(body.routineIds?.some(routineId=>!state.routines.some(routine=>routine.id===routineId&&routine.siteId===user.siteId))) throw forbidden();
      Object.assign(recipe,body);
      Object.assign(recipe,nutrition(recipe.ingredients,recipe.servings));
      audit(state,user,'recipe.edit',recipe.id);
      return recipe;
    });
    res.json(item);
  });
  router.post('/recipes/:id/preference',async(req,res)=>{
    const recipeId=uuidParam(req);
    const body=z.strictObject({saved:z.boolean(),rating:z.number().int().min(0).max(5)}).parse(req.body);
    await change(req,res,['Usuario'],(state,user)=>{
      if(!state.recipes.some(recipe=>recipe.id===recipeId&&recipe.siteId===user.siteId)) throw missing();
      state.recipePreferences[`${user.id}:${recipeId}`]=body;
    });
    res.status(204).end();
  });
  router.post('/meals/plan',async(req,res)=>{
    const {goal}=z.strictObject({goal:z.enum(['mantenimiento','aumento','reduccion'])}).parse(req.body);
    const items=await change(req,res,['Usuario'],(state,user)=>{
      const recipes=state.recipes.filter(recipe=>recipe.siteId===user.siteId);
      if(!recipes.length) throw conflict('La sede todavía no ha publicado recetas');
      const previous=state.meals.filter(entry=>entry.userId===user.id);
      state.meals=state.meals.filter(entry=>entry.userId!==user.id);
      const labels:{label:string;time:string}[]=[{label:'Desayuno',time:'08:30'},{label:'Comida',time:'14:00'},{label:'Cena',time:'20:30'}];
      if(goal==='aumento') labels.splice(2,0,{label:'Merienda',time:'17:30'});
      const plan=days.flatMap((day,index)=>labels.map(({label,time},mealIndex)=>({
        id:randomUUID(),userId:user.id,day,label,time:previous.find(item=>item.day===day&&item.label===label)?.time??time,recipeId:recipes[(index+mealIndex)%recipes.length].id,
      })));
      state.meals.push(...plan);
      return plan;
    });
    res.json(items);
  });
  router.patch('/meals/:id',async(req,res)=>{
    const mealId=uuidParam(req);
    const body=z.strictObject({time}).parse(req.body);
    const item=await change(req,res,['Usuario'],(state,user)=>{
      const meal=state.meals.find(entry=>entry.userId===user.id&&entry.id===mealId);
      if(!meal) throw missing();
      meal.time=body.time;
      return meal;
    });
    res.json(item);
  });
  router.post('/notices/:id/read',async(req,res)=>{
    const noticeId=uuidParam(req);
    await change(req,res,undefined,(state,user)=>{
      const notice=state.notices.find(item=>item.id===noticeId&&item.userId===user.id);
      if(!notice) throw missing();
      notice.read=true;
    });
    res.status(204).end();
  });
  router.get('/preferences',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const site=state.sites.find(item=>item.id===user.siteId);
    res.json({...defaults,...state.preferences[user.id],theme:site?.theme??defaults.theme});
  });
  router.patch('/preferences',async(req,res)=>{
    const body=z.strictObject({meals:z.boolean(),email:z.boolean(),push:z.boolean(),progress:z.boolean(),theme:z.enum(['void-purple','gym-green','azul-neon','ambar-fuego'])}).partial().parse(req.body);
    const output=await change(req,res,undefined,(state,user)=>{
      const previous={...defaults,...state.preferences[user.id]};
      if(body.theme!==undefined&&user.role!=='Superadmin') throw forbidden();
      const site=state.sites.find(item=>item.id===user.siteId);
      if(!site) throw missing();
      if(body.progress&&user.role!=='Usuario') throw forbidden();
      if(body.progress!==undefined&&body.progress!==previous.progress) {
        state.consent.push({userId:user.id,allowed:body.progress,version:'2026-12-08',at:now()});
        if(!body.progress) state.progress=state.progress.filter(entry=>entry.userId!==user.id);
      }
      if(body.theme!==undefined) {
        site.theme=body.theme;
        for(const member of state.users.filter(item=>item.siteId===site.id)) state.preferences[member.id]={...defaults,...state.preferences[member.id],theme:body.theme};
      }
      state.preferences[user.id]={...previous,...body,theme:site.theme};
      return state.preferences[user.id];
    });
    res.json(output);
  });
  router.get('/privacy/export',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const own=(entry:{userId:string})=>entry.userId===user.id;
    res.attachment('app-gym-datos.json').json({
      account:{id:user.id,name:user.name,email:user.email,role:user.role,siteId:user.siteId},
      bookings:state.bookings.filter(own),training:state.sessions.filter(own),meals:state.meals.filter(own),
      progress:state.progress.filter(own),consent:state.consent.filter(own),notices:state.notices.filter(own),
      memberships:state.memberships.filter(own),payments:state.payments.filter(own),invoices:state.invoices.filter(own),
      stories:state.stories.filter(own).map(({id,caption,at,kind,expiresAt,deleted})=>({id,caption,at,kind,expiresAt,deleted})),
      requests:state.privacy.filter(own),preferences:state.preferences[user.id]??defaults,
      recipePreferences:Object.entries(state.recipePreferences).filter(([key])=>key.startsWith(`${user.id}:`)).map(([key,value])=>({recipeId:key.split(':')[1],...value})),
    });
  });
  router.post('/privacy/requests',async(req,res)=>{
    const body=z.strictObject({type:z.enum(['rectification','erasure']),detail:text(1000)}).parse(req.body);
    const item=await change(req,res,undefined,(state,user)=>{
      const prior=state.privacy.find(entry=>entry.userId===user.id&&entry.type===body.type&&entry.status==='pending');
      if(prior) return {id:prior.id,status:prior.status};
      const item={...body,id:randomUUID(),userId:user.id,at:now(),status:'pending'};
      state.privacy.push(item);
      audit(state,user,`privacy.${body.type}`,item.id);
      return {id:item.id,status:item.status};
    });
    res.status(202).json(item);
  });
  router.patch('/reports/:id',async(req,res)=>{
    const reportId=uuidParam(req);
    const body=z.strictObject({status:z.enum(['open','dismissed','resolved'])}).parse(req.body);
    const report=await change(req,res,['Superadmin'],(state,user)=>{
      const current=state.reports.find(item=>item.id===reportId);
      const story=current&&state.stories.find(item=>item.id===current.storyId&&item.siteId===user.siteId);
      if(!current||!story) throw missing();
      current.status=body.status;
      current.updatedAt=now();
      audit(state,user,`story.report.${body.status}`,current.id);
      return current;
    });
    res.json(report);
  });
  router.patch('/site',async(req,res)=>{
    const body=z.strictObject({name:text(100),address:text(150),openingHours:text(300),storyHours:z.literal(24),timezone:validZone,currency:z.enum(['EUR','USD','GBP']),country:z.string().regex(/^[A-Z]{2}$/),cancellationHours:z.number().int().min(0).max(48),contact:siteContact.partial(),editorial}).partial().parse(req.body);
    const site=await change(req,res,['Superadmin'],(state,user)=>{
      const site=state.sites.find(site=>site.id===user.siteId);
      if(!site) throw missing();
      const {contact,editorial,...siteChanges}=body;
      Object.assign(site,siteChanges);
      if(contact) site.contact={phone:'',email:'',responsible:'',bankAccountNumber:'',...site.contact,...contact};
      if(editorial) site.editorial={...site.editorial,...editorial};
      audit(state,user,'site.update',site.id);
      return siteView(site);
    });
    res.json(site);
  });
  router.patch('/roles',async(req,res)=>{
    const body=z.strictObject({userId:id,role:z.enum(roles),enabled:z.boolean()}).parse(req.body);
    await change(req,res,['Superadmin'],(state,user)=>{
      if(body.userId===user.id||body.role==='Superadmin') throw forbidden();
      const target=state.users.find(item=>item.id===body.userId&&item.siteId===user.siteId);
      if(!target) throw missing();
      if(target.role==='Superadmin') throw forbidden();
      target.role=body.role;
      target.enabled=body.enabled;
      audit(state,user,'role.update',target.id);
    });
    res.status(204).end();
  });
  router.post('/assignments',async(req,res)=>{
    const body=z.strictObject({trainerId:id,memberId:id}).parse(req.body);
    await change(req,res,['Administrativo','Superadmin'],(state,user)=>{
      if(!state.users.some(entry=>entry.id===body.trainerId&&entry.siteId===user.siteId&&entry.enabled&&entry.role==='Entrenador')||
        !state.users.some(entry=>entry.id===body.memberId&&entry.siteId===user.siteId&&entry.enabled&&entry.role==='Usuario')) throw missing();
      if(!state.assignments.some(entry=>entry.trainerId===body.trainerId&&entry.memberId===body.memberId&&entry.siteId===user.siteId)) state.assignments.push({...body,siteId:user.siteId});
      audit(state,user,'assignment.grant',body.memberId);
    });
    res.status(204).end();
  });
  router.delete('/assignments/:trainerId/:memberId',async(req,res)=>{
    const trainerId=uuidParam(req,'trainerId');
    const memberId=uuidParam(req,'memberId');
    await change(req,res,['Administrativo','Superadmin'],(state,user)=>{
      state.assignments=state.assignments.filter(link=>link.trainerId!==trainerId||link.memberId!==memberId||link.siteId!==user.siteId);
      audit(state,user,'assignment.revoke',memberId);
    });
    res.status(204).end();
  });
  return router;
}
