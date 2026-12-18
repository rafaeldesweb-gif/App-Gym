import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {Router} from 'express';
import type {Request,Response} from 'express';
import {createClient} from '@supabase/supabase-js';
import type {Session} from '@supabase/supabase-js';
import {z} from 'zod';
import type {Config} from './config.ts';
import {ApiError,forbidden,scopedUser,text,unavailable} from './http.ts';
import {defaults,demoIds,now,recordAppActivity,roles} from './model.ts';
import type {User} from './model.ts';
import type {Store} from './store.ts';
import {userStatusInput,userStatusService} from './user-state.ts';

const ACCESS='gym_access';
const REFRESH='gym_refresh';
const DEMO='gym_demo';
const demoLifetime=86_400_000;
const email=z.email().max(254).transform(value=>value.toLowerCase());
const password=z.string().min(12).max(128);
const options={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
function unauthenticated() {return new ApiError(401,'Accede a tu cuenta para continuar','UNAUTHENTICATED');}

function demoCookieValue(userId:string,expires:number,nonce:string,key:string) {
  const payload=`${userId}.${expires}.${nonce}`;
  const signature=createHmac('sha256',key).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function readDemoCookie(value:unknown,key:string) {
  if(typeof value!=='string') return undefined;
  const match=/^([0-9a-f-]{36})\.(\d{13})\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if(!match||!z.uuid().safeParse(match[1]).success) return undefined;
  const expires=Number(match[2]);
  if(!Number.isSafeInteger(expires)||expires<=Date.now()) return undefined;
  const expected=Buffer.from(createHmac('sha256',key).update(`${match[1]}.${expires}.${match[3]}`).digest('base64url'));
  const supplied=Buffer.from(match[4]);
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected)
    ? {id:match[1],expires}
    : undefined;
}

function revokeDemoCookie(state:Awaited<ReturnType<Store['read']>>,value:string) {
  state.demoRevokedSessions=state.demoRevokedSessions.filter(item=>item!==value);
  state.demoRevokedSessions.push(value);
  if(state.demoRevokedSessions.length>500) state.demoRevokedSessions.splice(0,state.demoRevokedSessions.length-500);
}

export function authService(config:Config,store:Store) {
  const provider=()=> {
    if (!config.supabaseUrl || !config.supabasePublicKey) throw unavailable('El acceso por correo requiere configurar Supabase');
    return createClient(config.supabaseUrl,config.supabasePublicKey,options);
  };
  // Las claves sb_secret_* son opacas, no JWT: Supabase las recibe en apikey.
  // Un Authorization Bearer automático provoca "Invalid Compact JWS" en Storage.
  const secretOptions=config.supabaseSecret?.startsWith('sb_secret_')
    ? {...options,global:{headers:{Authorization:''}}}
    : options;
  const secret=config.supabaseUrl&&config.supabaseSecret ? createClient(config.supabaseUrl,config.supabaseSecret,secretOptions) : undefined;
  // La demo no debe depender del proyecto Supabase configurado en el entorno
  // del desarrollador; en producción los estados sí permanecen en Supabase.
  const statuses=userStatusService(config.demo?undefined:secret);
  const cookies={httpOnly:true,secure:config.secureCookie,sameSite:'lax' as const,path:'/api/v1'};
  const clear=(response:Response)=> {
    for (const name of [ACCESS,REFRESH,DEMO]) response.clearCookie(name,cookies);
  };
  const save=(response:Response,session:Session)=> {
    response.clearCookie(DEMO,cookies);
    response.cookie(ACCESS,session.access_token,{...cookies,maxAge:session.expires_in*1000});
    response.cookie(REFRESH,session.refresh_token,{...cookies,maxAge:7*86_400_000});
  };
  const demoSessions=new Map<string,{id:string;expires:number}>();
  async function identity(request:Request,response:Response) {
    if (config.demo && request.cookies[DEMO]) {
      const cookie=request.cookies[DEMO];
      const session=demoSessions.get(cookie)??readDemoCookie(cookie,config.accessQrSigningKey);
      if (session && (await store.read()).demoRevokedSessions.includes(cookie)) return null;
      if (session && session.expires>Date.now()) return {id:session.id,assured:true,token:null};
      return null;
    }
    const token=request.cookies[ACCESS] as string|undefined;
    const refresh=request.cookies[REFRESH] as string|undefined;
    if (!token && !refresh) return null;
    const client=provider();
    const current=token ? await client.auth.getUser(token) : null;
    if (current?.data.user && token) {
      const claims=await client.auth.getClaims(token);
      return {id:current.data.user.id,assured:claims.data?.claims.aal==='aal2',token};
    }
    if (current?.error && ![400,401,403].includes(current.error.status??0)) throw unavailable('No se pudo validar la sesión con Supabase');
    if (!refresh) {
      clear(response);
      return null;
    }
    const renewed=await client.auth.refreshSession({refresh_token:refresh});
    if (renewed.error && ![400,401,403].includes(renewed.error.status??0)) throw unavailable('No se pudo renovar la sesión');
    if (!renewed.data.session || !renewed.data.user) {
      clear(response);
      return null;
    }
    save(response,renewed.data.session);
    const claims=await client.auth.getClaims(renewed.data.session.access_token);
    return {id:renewed.data.user.id,assured:claims.data?.claims.aal==='aal2',token:renewed.data.session.access_token};
  }
  async function viewer(request:Request,response:Response) {
    const current=await identity(request,response);
    if (!current) return null;
    const state=await store.read();
    const user=state.users.find(user=>user.id===current.id && user.enabled);
    const site=state.sites.find(site=>site.id===user?.siteId);
    return user&&site ? {current,state,user,site} : null;
  }
  async function requireUser(request:Request,response:Response) {
    const view=await viewer(request,response);
    if (!view) throw unauthenticated();
    if (view.user.role!=='Usuario' && !view.current.assured) throw new ApiError(403,'Completa la verificación en dos pasos','MFA_REQUIRED');
    return view;
  }
  function access(req:Request,res:Response) {
    return requireUser(req,res);
  }
  const sessionUser=(user:User,siteName:string,assured:boolean)=>({
    id:user.id,name:user.name,email:user.email,role:user.role,siteId:user.siteId,siteName,
    ...(user.avatarPath?{avatarUrl:`/api/v1/profile/avatar?userId=${encodeURIComponent(user.id)}`}:{}),
    mfaRequired:user.role!=='Usuario'&&!assured,
  });
  async function link(session:Session) {
    const authUser=session.user;
    const address=email.parse(authUser.email);
    const state=await store.read();
    const existing=state.users.find(user=>user.id===authUser.id);
    if (existing&&!existing.enabled) throw forbidden();
    if (existing) return existing;
    const defaultSite=state.sites[0];
    if (!defaultSite) throw new ApiError(503,'El centro todavía no admite altas','SETUP_REQUIRED');
    const proposedName=text(80).safeParse(authUser.user_metadata.display_name);
    const name=proposedName.success ? proposedName.data : 'Socio';
    if (!secret) throw unavailable('El enlace de perfiles requiere Supabase');
    const result=await secret.from('profiles').upsert({id:authUser.id,display_name:name,updated_at:now()},{onConflict:'id'});
    if (result.error) throw unavailable('No se ha podido enlazar el perfil. Inténtalo de nuevo');
    await statuses.upsert(authUser.id,{status:'active',metadata:{source:'auth'}});
    return store.mutate(draft=>{
      const found=draft.users.find(user=>user.id===authUser.id);
      if (found) return scopedUser(draft,found.id);
      const user:User={id:authUser.id,name,email:address,siteId:defaultSite.id,role:'Usuario',enabled:true,createdAt:now()};
      draft.users.push(user);
      draft.preferences[user.id]={...defaults};
      return user;
    });
  }

  const router=Router();
  router.get('/session',async(req,res)=>{
    const view=await viewer(req,res);
    if (view) {
      await statuses.upsert(view.user.id,{status:'active',metadata:{source:'session'}});
      await store.mutate(state=>recordAppActivity(state,state.users.find(user=>user.id===view.user.id)!, 'entrada'));
    }
    res.json({user:view ? sessionUser(view.user,view.site.name,view.current.assured) : null});
  });
  router.get('/user-status',async(req,res)=>{
    const {user}=await access(req,res);
    res.json({status:await statuses.get(user.id)});
  });
  router.put('/user-status',async(req,res)=>{
    const {user}=await access(req,res);
    const input=userStatusInput.parse(req.body);
    await statuses.upsert(user.id,input);
    res.status(204).end();
  });
  router.delete('/user-status',async(req,res)=>{
    const {user}=await access(req,res);
    await statuses.remove(user.id);
    res.status(204).end();
  });
  router.post('/auth/demo',async(req,res)=>{
    if (!config.demo) throw new ApiError(404,'Ruta no disponible');
    const {role}=z.strictObject({role:z.enum(roles)}).parse(req.body);
    const state=await store.read();
    const user=scopedUser(state,demoIds[role]);
    const old=req.cookies[DEMO] as string|undefined;
    if (old) demoSessions.delete(old);
    for (const [key,value] of demoSessions) if (value.expires<=Date.now()) demoSessions.delete(key);
    const expires=Date.now()+demoLifetime;
    const key=demoCookieValue(user.id,expires,randomUUID(),config.accessQrSigningKey);
    demoSessions.set(key,{id:user.id,expires});
    await store.mutate(draft=>{
      if(old) revokeDemoCookie(draft,old);
      recordAppActivity(draft,scopedUser(draft,user.id),'entrada');
    });
    res.clearCookie(ACCESS,cookies);
    res.clearCookie(REFRESH,cookies);
    res.cookie(DEMO,key,{...cookies,maxAge:demoLifetime});
    res.json({user:sessionUser(user,state.sites.find(site=>site.id===user.siteId)?.name??'',true)});
  });
  router.post('/auth/signup',async(req,res)=>{
    const body=z.strictObject({email,password,name:text(80)}).parse(req.body);
    if (!secret) throw unavailable('El registro requiere configurar Supabase en el servidor');
    const created=await secret.auth.admin.createUser({
      email:body.email,
      password:body.password,
      email_confirm:true,
      user_metadata:{display_name:body.name},
    });
    if (created.error) {
      const code=(created.error.code??'').toLowerCase();
      const detail=created.error.message.toLowerCase();
      if (code.includes('already')||code.includes('exists')||detail.includes('already registered')||detail.includes('already exists')) throw new ApiError(409,'Ese correo ya está registrado','EMAIL_EXISTS');
      if (code.includes('password')||detail.includes('password')) throw new ApiError(422,'La contraseña no cumple los requisitos de Supabase','WEAK_PASSWORD');
      if (code.includes('email')&&detail.includes('invalid')) throw new ApiError(422,'El correo electrónico no es válido','INVALID_EMAIL');
      throw new ApiError(422,'No se ha podido completar el alta. Comprueba el correo y la contraseña','SIGNUP_FAILED');
    }
    const createdUser=created.data.user;
    if (!createdUser) throw unavailable('No se ha podido completar el alta');
    const signedIn=await provider().auth.signInWithPassword({email:body.email,password:body.password});
    if (signedIn.error||!signedIn.data.session) {
      await secret.auth.admin.deleteUser(createdUser.id);
      throw unavailable('No se ha podido abrir la sesión después del alta');
    }
    try {
      const user=await link(signedIn.data.session);
      save(res,signedIn.data.session);
      const state=await store.read();
      res.status(201).json({user:sessionUser(user,state.sites.find(site=>site.id===user.siteId)?.name??'',false)});
    } catch (issue) {
      await secret.auth.admin.deleteUser(createdUser.id);
      throw issue;
    }
  });
  router.post('/auth/login',async(req,res)=>{
    const body=z.strictObject({email,password:z.string().min(1).max(128)}).parse(req.body);
    const {data,error}=await provider().auth.signInWithPassword(body);
    if (error || !data.session) throw new ApiError(401,'Revisa el correo, la contraseña y la verificación de tu cuenta','INVALID_LOGIN');
    const user=await link(data.session);
    save(res,data.session);
    const state=await store.read();
    res.json({user:sessionUser(user,state.sites.find(site=>site.id===user.siteId)?.name??'',false)});
  });
  router.post('/auth/recover',async(req,res)=>{
    const body=z.strictObject({email}).parse(req.body);
    const {error}=await provider().auth.resetPasswordForEmail(body.email,{redirectTo:`${config.origin}/api/v1/auth/confirm`});
    if (error && (error.status??0)>=500) throw unavailable('La recuperación de cuenta no está disponible temporalmente');
    res.status(202).json({message:'Si el correo está registrado recibirás un enlace de recuperación.'});
  });
  router.get('/auth/confirm',async(req,res)=>{
    const params=z.object({token_hash:z.string().min(12).max(512),type:z.literal('recovery')}).safeParse(req.query);
    if (!params.success) return res.redirect(303,'/acceso?confirmacion=error');
    const {data,error}=await provider().auth.verifyOtp(params.data);
    if (error||!data.session) return res.redirect(303,'/acceso?confirmacion=error');
    try {
      await link(data.session);
    } catch (issue) {
      // El token ya queda consumido por verifyOtp. No dejamos una excepción
      // técnica en el navegador: el usuario necesita una indicación accionable.
      if (issue instanceof ApiError && issue.code==='SETUP_REQUIRED') {
        return res.redirect(303,'/acceso?confirmacion=centro');
      }
      return res.redirect(303,'/acceso?confirmacion=error');
    }
    save(res,data.session);
    res.redirect(303,params.data.type==='recovery'?'/acceso?recuperar=1':'/app');
  });
  async function currentClient(req:Request,res:Response) {
    const view=await viewer(req,res);
    const refresh=req.cookies[REFRESH] as string|undefined;
    if (!view?.current.token || !refresh) throw unauthenticated();
    const client=provider();
    const {error}=await client.auth.setSession({access_token:view.current.token,refresh_token:refresh});
    if (error) throw unauthenticated();
    return {client,view};
  }
  router.post('/auth/password',async(req,res)=>{
    const body=z.strictObject({password}).parse(req.body);
    const {client,view}=await currentClient(req,res);
    if(view.user.role!=='Usuario'&&!view.current.assured) throw new ApiError(403,'Completa la verificación en dos pasos','MFA_REQUIRED');
    const {error}=await client.auth.updateUser(body);
    if(error) throw new ApiError(422,'No se ha podido actualizar la contraseña');
    res.status(204).end();
  });
  router.get('/auth/mfa',async(req,res)=>{
    const {client,view}=await currentClient(req,res);
    const {data,error}=await client.auth.mfa.listFactors();
    if(error) throw unavailable('No se pudo cargar la verificación en dos pasos');
    res.json({required:view.user.role!=='Usuario'&&!view.current.assured,factors:data.all.filter(factor=>factor.factor_type==='totp').map(factor=>({id:factor.id,name:factor.friendly_name,status:factor.status}))});
  });
  router.post('/auth/mfa/enroll',async(req,res)=>{
    const {client}=await currentClient(req,res);
    const current=await client.auth.mfa.listFactors();
    if(current.error) throw unavailable('No se pudo cargar la verificación en dos pasos');
    if(current.data.totp.some(factor=>factor.status==='verified')) throw new ApiError(409,'Ya tienes un autenticador configurado');
    for (const factor of current.data.all) {
      if(factor.status==='unverified'&&factor.factor_type==='totp') await client.auth.mfa.unenroll({factorId:factor.id});
    }
    const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'App-Gym'});
    if(error) throw unavailable('No se pudo configurar el autenticador');
    res.json({factorId:data.id,secret:data.totp.secret,uri:data.totp.uri});
  });
  router.post('/auth/mfa/verify',async(req,res)=>{
    const {factorId,code}=z.strictObject({factorId:z.uuid(),code:z.string().regex(/^\d{6}$/)}).parse(req.body);
    const {client}=await currentClient(req,res);
    const {data,error}=await client.auth.mfa.challengeAndVerify({factorId,code});
    if(error) throw new ApiError(422,'El código del autenticador es incorrecto o ha caducado');
    res.cookie(ACCESS,data.access_token,{...cookies,maxAge:data.expires_in*1000});
    res.cookie(REFRESH,data.refresh_token,{...cookies,maxAge:7*86_400_000});
    res.status(204).end();
  });
  router.post('/auth/logout',async(req,res)=>{
    try {
      const demoCookie=req.cookies[DEMO] as string|undefined;
      const current=await identity(req,res);
      if (current) await store.mutate(state=>{
        const user=state.users.find(item=>item.id===current.id&&item.enabled);
        if (user) recordAppActivity(state,user,'salida');
      });
      if (demoCookie) {
        demoSessions.delete(demoCookie);
        await store.mutate(state=>revokeDemoCookie(state,demoCookie));
      }
      if (current?.token && secret) await secret.auth.admin.signOut(current.token,'local');
    } finally {clear(res);}
    res.status(204).end();
  });
  return {router,access,secret};
}

export type Auth = ReturnType<typeof authService>;
