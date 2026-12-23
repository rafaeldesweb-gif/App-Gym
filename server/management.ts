import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {loadConfig} from './config.ts';
import {id,iso,siteContact,text} from './http.ts';
import {audit,enqueue,roles} from './model.ts';
import {createStore} from './store.ts';

const config=loadConfig();
const store=await createStore(config);
try {
  const [kind,argument,...rest]=process.argv.slice(2);
  const usage='Uso: npm run manage -- site|account|plan|erasure archivo.json | bootstrap-superadmin UUID_USUARIO UUID_SEDE [NOMBRE]';
  if(!kind) throw new Error(usage);
  const input:unknown=kind==='bootstrap-superadmin'
    ? {id:argument,siteId:rest.shift(),name:rest.join(' ').trim()||'Superadmin',role:'Superadmin'}
    : argument ? JSON.parse(await readFile(argument,'utf8')) : undefined;
  if(!['site','account','plan','erasure','bootstrap-superadmin'].includes(kind)||!input) throw new Error(usage);
  if(kind==='site') {
    const site=z.strictObject({
      id,name:text(100),address:text(150),timezone:text(80),currency:z.enum(['EUR','USD','GBP']),
      country:z.string().regex(/^[A-Z]{2}$/),openingHours:text(300),storyHours:z.literal(24).default(24),theme:z.enum(['void-purple','gym-green','azul-neon','ambar-fuego']).default('void-purple'),
      cancellationHours:z.number().int().min(0).max(48).default(2),contact:siteContact.optional(),
    }).parse(input);
    new Intl.DateTimeFormat('es-ES',{timeZone:site.timezone});
    await store.mutate(state=>{
      const prior=state.sites.find(item=>item.id===site.id);
      if(prior) Object.assign(prior,site);
      else state.sites.push(site);
    });
  } else if(kind==='plan') {
    const plan=z.strictObject({
      id,siteId:id,name:text(90),currency:z.enum(['EUR','USD','GBP']),amount:z.number().int().min(50).max(5_000_000),
      interval:z.enum(['month','year','once']),stripePrice:z.string().regex(/^price_[a-zA-Z0-9]+$/).optional(),published:z.boolean(),
      validFrom:iso.optional(),validUntil:iso.optional(),
    }).parse(input);
    if(plan.validFrom&&plan.validUntil&&plan.validFrom>=plan.validUntil) throw new Error('Periodo de vigencia inválido');
    await store.mutate(state=>{
      if(!state.sites.some(item=>item.id===plan.siteId&&item.currency===plan.currency)) throw new Error('Revisa la sede y moneda');
      const prior=state.plans.find(item=>item.id===plan.id);
      if(prior) {
        if(prior.siteId!==plan.siteId) throw new Error('Tarifa de otra sede');
        Object.assign(prior,plan);
      } else state.plans.push(plan);
    });
  } else if(kind==='account'||kind==='bootstrap-superadmin') {
    const account=z.strictObject({id,siteId:id,name:text(80),role:z.enum(roles),specialty:text(100).optional()}).parse(input);
    if(kind==='bootstrap-superadmin'&&account.role!=='Superadmin') throw new Error('El bootstrap solo puede crear Superadmin');
    if(config.demo||!config.supabaseUrl||!config.supabaseSecret) throw new Error('La vinculación requiere un entorno con Supabase');
    const supabase=createClient(config.supabaseUrl,config.supabaseSecret,{auth:{persistSession:false,autoRefreshToken:false}});
    if(!(await store.read()).sites.some(item=>item.id===account.siteId)) throw new Error('La sede debe estar configurada');
    const user=await supabase.auth.admin.getUserById(account.id);
    const email=user.data.user?.email;
    if(user.error||!email||!user.data.user?.email_confirmed_at) throw new Error('Se requiere una cuenta con correo verificado');
    const profile=await supabase.from('profiles').upsert({id:account.id,display_name:account.name},{onConflict:'id'});
    if(profile.error) throw new Error('No se pudo guardar el perfil');
    await store.mutate(state=>{
      const existing=state.users.find(item=>item.id===account.id);
      if(existing&&existing.siteId!==account.siteId) throw new Error('La cuenta está configurada en otra sede');
      if(existing?.role==='Superadmin'&&account.role!=='Superadmin'&&state.users.filter(item=>item.enabled&&item.role==='Superadmin').length<=1) {
        throw new Error('No se puede degradar al último Superadmin');
      }
      const user={...account,email,enabled:true};
      const changed=!existing||existing.role!==user.role||existing.siteId!==user.siteId||!existing.enabled||existing.name!==user.name;
      if(existing) Object.assign(existing,user);
      else state.users.push(user);
      if(changed) audit(state,user,kind==='bootstrap-superadmin'?'operator.bootstrap_superadmin':'operator.account.link',account.id);
    });
    await store.reconcileUser(account.id);
  } else {
    const {requestId,operatorId}=z.strictObject({requestId:id,operatorId:id}).parse(input);
    await store.mutate(state=>{
      const request=state.privacy.find(item=>item.id===requestId&&item.type==='erasure'&&item.status==='pending');
      const user=state.users.find(item=>item.id===request?.userId);
      const operator=state.users.find(item=>item.id===operatorId&&item.role==='Superadmin'&&item.enabled&&item.siteId===user?.siteId);
      if(!request||!user||!operator||user.id===operator.id) throw new Error('Solicitud o responsable fuera de alcance');
      if(state.memberships.some(item=>item.userId===user.id&&item.providerId?.startsWith('sub_')&&item.status!=='canceled'&&item.status!=='incomplete_expired')) throw new Error('Primero resuelve la suscripción con el proveedor');
      user.enabled=false;
      user.name='Cuenta eliminada';
      user.email=`eliminada-${randomUUID()}@example.invalid`;
      delete state.preferences[user.id];
      state.progress=state.progress.filter(item=>item.userId!==user.id);
      state.consent=state.consent.filter(item=>item.userId!==user.id);
      state.sessions=state.sessions.filter(item=>item.userId!==user.id);
      state.meals=state.meals.filter(item=>item.userId!==user.id);
      state.notices=state.notices.filter(item=>item.userId!==user.id);
      state.webPush=state.webPush.filter(item=>item.userId!==user.id);
      state.reports=state.reports.filter(item=>item.userId!==user.id);
      state.assignments=state.assignments.filter(item=>item.memberId!==user.id&&item.trainerId!==user.id);
      state.routines=state.routines.filter(item=>item.memberId!==user.id&&item.trainerId!==user.id);
      for(const booking of state.bookings) {
        if((booking.userId===user.id||booking.trainerId===user.id)&&Date.parse(booking.start)>Date.now()) booking.status='cancelled';
      }
      for(const key of Object.keys(state.recipePreferences)) if(key.startsWith(`${user.id}:`)) delete state.recipePreferences[key];
      for(const story of state.stories.filter(item=>item.userId===user.id&&!item.deleted)) {
        story.deleted=true;
        story.caption='';
        enqueue(state,`story-remove:${story.id}`,'story-delete',{storyId:story.id,objectPath:story.objectPath});
      }
      for(const item of state.privacy.filter(item=>item.userId===user.id)) item.detail='';
      request.status='processing';
      if(config.demo) request.status='completed';
      else enqueue(state,`auth-delete:${user.id}`,'auth-delete',{userId:user.id,requestId});
      audit(state,operator,'privacy.erasure.execute',requestId);
    });
  }
  console.log('Operación guardada.');
} finally {
  await store.close();
}
