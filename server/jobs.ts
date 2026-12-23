import {randomUUID} from 'node:crypto';
import {Router} from 'express';
import {Temporal} from '@js-temporal/polyfill';
import * as webpush from 'web-push';
import {z} from 'zod';
import type {Auth} from './auth.ts';
import type {Config} from './config.ts';
import {forbidden,scopedUser,unavailable} from './http.ts';
import {enqueue,notify,now} from './model.ts';
import type {Job,State} from './model.ts';
import type {Store} from './store.ts';

const endpoint=z.url().max(1200).refine(value=>{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&(
    ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname)||
    url.hostname.endsWith('.notify.windows.com')||url.hostname.endsWith('.push.apple.com')
  );
});
const base64=z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);
const subscription=z.strictObject({endpoint,keys:z.strictObject({
  auth:base64.refine(value=>Buffer.from(value,'base64url').length===16),
  p256dh:base64.refine(value=>{
    const point=Buffer.from(value,'base64url');
    return point.length===65&&point[0]===4;
  }),
})});

export function pushRoutes(config:Config,store:Store,auth:Auth) {
  const router=Router();
  router.get('/push/key',async(req,res)=>{
    await auth.access(req,res);
    res.json({publicKey:config.vapidPublic??null});
  });
  router.post('/push',async(req,res)=>{
    const {user}=await auth.access(req,res);
    if(!config.vapidPublic) throw unavailable('Las notificaciones push todavía no están configuradas');
    const info=subscription.parse(req.body);
    await store.mutate(state=>{
      scopedUser(state,user.id);
      if(!state.preferences[user.id]?.push) throw forbidden();
      state.webPush=state.webPush.filter(entry=>entry.subscription.endpoint!==info.endpoint);
      if(state.webPush.filter(entry=>entry.userId===user.id).length>=8) throw forbidden();
      state.webPush.push({userId:user.id,subscription:info});
    });
    res.status(204).end();
  });
  router.delete('/push',async(req,res)=>{
    const {user}=await auth.access(req,res);
    const {endpoint:target}=z.strictObject({endpoint}).parse(req.body);
    await store.mutate(state=>{
      state.webPush=state.webPush.filter(entry=>entry.userId!==user.id||entry.subscription.endpoint!==target);
    });
    res.status(204).end();
  });
  return router;
}
export function prepareRecurring(state:State,epoch=Date.now()) {
  const timestamp=new Date(epoch).toISOString();
  for(const story of state.stories) {
    if(!story.deleted&&story.expiresAt<=timestamp) enqueue(state,`story-expire:${story.id}`,'story-delete',{storyId:story.id,objectPath:story.objectPath},epoch);
  }
  for(const member of state.memberships) {
    if(member.status==='active'&&member.renewal&&member.renewal<=timestamp&&member.providerId?.startsWith('cs_')) member.status='expired';
    if(member.status!=='active'||!member.renewal||!member.providerId?.startsWith('sub_')) continue;
    const remaining=Date.parse(member.renewal)-epoch;
    if(remaining>0&&remaining<=3*86_400_000) {
      notify(state,member.userId,`renewal:${member.providerId}:${member.renewal}`,'Tu cuota se renueva pronto','Consulta la fecha y el importe en tus cuotas.');
    }
  }
  const clockByZone=new Map<string,ReturnType<typeof Temporal.Instant.prototype.toZonedDateTimeISO>>();
  for(const meal of state.meals) {
    if(!state.preferences[meal.userId]?.meals) continue;
    const user=state.users.find(user=>user.id===meal.userId&&user.enabled);
    const site=state.sites.find(site=>site.id===user?.siteId);
    if(!site) continue;
    let local=clockByZone.get(site.timezone);
    if(!local) {local=Temporal.Instant.fromEpochMilliseconds(epoch).toZonedDateTimeISO(site.timezone);clockByZone.set(site.timezone,local);}
    if(['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'][local.dayOfWeek-1]!==meal.day) continue;
    const [hour,minute]=meal.time.split(':').map(Number);
    const distance=(local.hour-hour)*60+local.minute-minute;
    if(distance>=0&&distance<15) notify(state,meal.userId,`meal:${meal.id}:${local.toPlainDate()}`,'Tienes un aviso del plan semanal','Abre la aplicación para consultar tu planificación.');
  }
}
export async function drainJobs(config:Config,store:Store,services:{remove:(path:string,bucket?:string)=>Promise<void>; process:(type:string,id:string)=>Promise<void>; deleteAuth:(id:string)=>Promise<void>},limit=50) {
  await store.mutate(state=>prepareRecurring(state));
  let jobs=0,failures=0;
  for(let n=0;n<limit;n++) {
    const job=await store.mutate(state=>{
      const epoch=Date.now();
      const stripeBusy=state.jobs.some(job=>job.kind==='stripe'&&job.lease>epoch&&job.status==='ready');
      const job=state.jobs.find(job=>job.status==='ready'&&job.due<=epoch&&job.lease<=epoch&&!(stripeBusy&&job.kind==='stripe'));
      if(!job) return null;
      job.lease=epoch+180_000;
      job.claim=randomUUID();
      job.attempts++;
      return job;
    });
    if(!job) break;
    try {
      await execute(job);
      await finish(job,true);
      jobs++;
    } catch {
      await finish(job,false);
      failures++;
    }
  }
  return {jobs,failures};
  async function finish(job:Job,success:boolean) {
    await store.mutate(state=>{
      const prior=state.jobs.find(item=>item.id===job.id&&item.claim===job.claim);
      if(!prior) return;
      prior.status=success?'done':prior.attempts>=8?'dead':'ready';
      prior.due=success?Date.now():Date.now()+Math.min(3_600_000,15_000*2**prior.attempts);
      prior.lease=0;
      prior.claim=null;
      const event=state.stripeEvents[job.payload.eventId];
      if(job.kind==='stripe'&&success&&event) event.processed=now();
    });
  }
  async function execute(job:Job) {
    const info=job.payload;
    if(job.kind==='stripe') return services.process(info.type,info.id);
    if(job.kind==='auth-delete') {
      await services.deleteAuth(info.userId);
      return store.mutate(state=>{
        const request=state.privacy.find(item=>item.id===info.requestId);
        if(request) request.status='completed';
      });
    }
    if(job.kind==='booking-reminder') {
      return store.mutate(state=>{
        const current=state.bookings.find(item=>item.id===info.id&&item.status==='confirmed'&&item.start===info.start&&item.start>now()&&(item.userId===info.userId||item.trainerId===info.userId));
        if(current) notify(state,info.userId,job.key,'Tienes una cita próxima','Consulta el horario en la agenda.');
      });
    }
    const state=await store.read();
    if(job.kind==='story-orphan') {
      if(!state.stories.some(story=>story.id===info.storyId)) await services.remove(info.objectPath);
      return;
    }
    if(job.kind==='story-delete') {
      if(info.objectPath) await services.remove(info.objectPath);
      await store.mutate(state=>{
        const story=state.stories.find(item=>item.id===info.storyId);
        if(story&&(story.deleted||story.expiresAt<=now())) {story.deleted=true;story.caption='';story.objectPath='';}
      });
      return;
    }
    if(job.kind==='avatar-orphan') {
      if(!state.users.some(user=>user.avatarPath===info.objectPath)) await services.remove(info.objectPath,'gym-private');
      return;
    }
    if(job.kind==='avatar-delete') {
      await services.remove(info.objectPath,'gym-private');
      return;
    }
    if(job.kind==='editorial-orphan') {
      const state=await store.read();
      if(!state.sites.some(site=>Object.values(site.editorialObjects??{}).includes(info.objectPath))) await services.remove(info.objectPath,'gym-private');
      return;
    }
    if(job.kind==='editorial-delete') {
      await services.remove(info.objectPath,'gym-private');
      return;
    }
    const user=state.users.find(user=>user.id===info.userId&&user.enabled);
    const settings=state.preferences[info.userId];
    if(!user||!settings) return;
    if(job.kind==='push'&&settings.push&&config.vapidPublic&&config.vapidPrivate&&config.vapidSubject) {
      const options={TTL:3600,timeout:6000,vapidDetails:{subject:config.vapidSubject,publicKey:config.vapidPublic,privateKey:config.vapidPrivate}};
      for(const entry of state.webPush.filter(entry=>entry.userId===user.id)) {
        const parsed=subscription.safeParse(entry.subscription);
        if(!parsed.success) continue;
        try {
          await webpush.sendNotification(parsed.data,JSON.stringify({title:'App-Gym',body:'Tienes un aviso en tu cuenta.',url:'/app/avisos',tag:job.id}),options);
        } catch(error) {
          const status=(error as {statusCode?:number}).statusCode;
          if(status!==410&&status!==404) throw error;
          await store.mutate(state=>{state.webPush=state.webPush.filter(item=>item.subscription.endpoint!==entry.subscription.endpoint);});
        }
      }
    }
    if(job.kind==='email'&&settings.email&&config.emailKey&&config.emailFrom&&!state.demo) {
      const response=await fetch('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
        headers:{Authorization:`Bearer ${config.emailKey}`,'Content-Type':'application/json','Idempotency-Key':job.id},
        body:JSON.stringify({from:config.emailFrom,to:[user.email],subject:'Tienes un aviso en App-Gym',text:`Abre tu bandeja de avisos en ${config.origin}/app/avisos`}),
      });
      if(!response.ok) throw new Error('EMAIL_PROVIDER');
    }
  }
}

