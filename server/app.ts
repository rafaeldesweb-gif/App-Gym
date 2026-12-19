import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type {ErrorRequestHandler} from 'express';
import {rateLimit} from 'express-rate-limit';
import helmet from 'helmet';
import {MulterError} from 'multer';
import Stripe from 'stripe';
import {ZodError} from 'zod';
import {authService} from './auth.ts';
import {billingService} from './billing.ts';
import {catalogRoutes} from './catalog.ts';
import type {Config} from './config.ts';
import {domainRoutes} from './domain.ts';
import {ApiError} from './http.ts';
import {drainJobs,pushRoutes} from './jobs.ts';
import {mediaService} from './media.ts';
import {messagingRoutes} from './messaging.ts';
import type {Store} from './store.ts';
import {fitnessRoutes} from './fitness-library.ts';
import {accessRoutes} from './access.ts';

function htmlText(value:string) {
  const special:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  return value.replace(/[&<>"']/g,char=>special[char]);
}
function originMatchesHost(origin:string|undefined,host:string|undefined) {
  if(!origin||!host) return false;
  try {
    const parsed=new URL(origin);
    return (parsed.protocol==='http:'||parsed.protocol==='https:')&&parsed.host===host;
  } catch {
    return false;
  }
}
function isPrivateLanOrigin(origin:string|undefined) {
  if(!origin) return false;
  try {
    const parsed=new URL(origin);
    if(parsed.protocol!=='http:') return false;
    const hostname=parsed.hostname.toLowerCase().replace(/^\[|\]$/g,'');
    if(['localhost','127.0.0.1','0.0.0.0','::1'].includes(hostname)) return true;
    const parts=hostname.split('.').map(Number);
    if(parts.length!==4||parts.some(part=>!Number.isInteger(part)||part<0||part>255)) return false;
    return parts[0]===10||parts[0]===192&&parts[1]===168||parts[0]===172&&parts[1]>=16&&parts[1]<=31||parts[0]===169&&parts[1]===254;
  } catch {
    return false;
  }
}
export function createApp(config:Config,store:Store,stripe?:Stripe) {
  const app=express();
  if(config.trustProxy) app.set('trust proxy',1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy:{directives:{
      defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],connectSrc:["'self'"],
      imgSrc:["'self'",'data:','blob:'],mediaSrc:["'self'",'blob:'],
      objectSrc:["'none'"],frameAncestors:["'none'"],formAction:["'self'"],
      upgradeInsecureRequests:config.secureCookie?[]:null,
    }},
    referrerPolicy:{policy:'no-referrer'},
    strictTransportSecurity:config.secureCookie?undefined:false,
  }));
  const auth=authService(config,store);
  const billing=billingService(config,store,auth,stripe);
  const media=mediaService(config,auth,store);
  app.use('/api/v1',(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    res.set('X-Robots-Tag','noindex, nofollow');
    res.set('X-Request-Id',randomUUID());
    next();
  });
  app.use('/api/v1',billing.webhook);
  app.use('/api/v1',rateLimit({windowMs:60_000,limit:config.demo?420:180,standardHeaders:'draft-8',legacyHeaders:false,message:{message:'Demasiadas solicitudes. Inténtalo en un minuto.'}}));
  /* En demostración el límite se relaja igual que el general de arriba: la
     prueba E2E entra con todos los roles y superaría el tope de producción. */
  app.use('/api/v1/auth',rateLimit({windowMs:15*60_000,limit:config.demo?450:45,standardHeaders:'draft-8',legacyHeaders:false,message:{message:'Demasiados intentos de acceso. Espera unos minutos.'}}));
  app.use('/api/v1',(req,_res,next)=>{
    if(!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const allowed=new Set([config.origin,...config.additionalOrigins]);
      const origin=req.get('origin');
      const site=req.get('sec-fetch-site');
      const sameHost=originMatchesHost(origin,req.get('host'));
      const lanOrigin=config.lanDevelopment&&isPrivateLanOrigin(origin);
      if((origin&&!allowed.has(origin)&&!sameHost&&!lanOrigin)||site&&site!=='same-origin'&&site!=='none') {
        return next(new ApiError(403,'El origen de la solicitud no está autorizado','ORIGIN'));
      }
      if(!origin&&site!=='same-origin'&&req.headers.cookie) return next(new ApiError(403,'Falta el origen de la solicitud','ORIGIN'));
    }
    next();
  });
  app.use('/api/v1',express.json({limit:'80kb'}),cookieParser());
  app.get('/api/v1/health',async(_req,res)=>{
    const state=await store.read();
    res.json({status:'ok',setup:state.sites.length>0,demo:config.demo});
  });
  app.use('/api/v1',auth.router,domainRoutes(store,auth,media.sign),accessRoutes(config,store,auth),messagingRoutes(config,store,auth),media.router,billing.router,pushRoutes(config,store,auth),catalogRoutes(config,auth),fitnessRoutes(config,store,auth));
  app.use('/api',(_req,res)=>{res.status(404).json({message:'Ruta no disponible'});});
  app.get('/robots.txt',(_req,res)=>{
    res.type('text').send(config.indexPublic?`User-agent: *\nDisallow: /api/\nSitemap: ${config.origin}/sitemap.xml\n`:'User-agent: *\nDisallow: /\n');
  });
  app.get('/sitemap.xml',(_req,res)=>{
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${config.indexPublic?['/','/privacidad'].map(path=>`<url><loc>${config.origin}${path}</loc></url>`).join(''):''}</urlset>`);
  });
  app.get('/index.html',(_req,res)=>{res.redirect(308,'/');});
  const dist=resolve('dist');
  app.use(express.static(dist,{index:false,setHeaders:(res,file)=>{
    const relative=file.slice(dist.length).replaceAll('\\','/');
    if(!config.indexPublic) res.setHeader('X-Robots-Tag','noindex, nofollow');
    if(relative.startsWith('/assets/')) res.setHeader('Cache-Control','public, max-age=31536000, immutable');
    else if(relative.startsWith('/media/')||relative.startsWith('/icons/')) res.setHeader('Cache-Control','public, max-age=86400, stale-while-revalidate=604800');
    else if(relative==='/sw.js'||relative.includes('manifest')) res.setHeader('Cache-Control','no-cache');
  }}));
  app.get('/{*path}',async(req,res)=>{
    const publiclyIndexed=config.indexPublic&&['/','/privacidad'].includes(req.path);
    if(!publiclyIndexed) res.setHeader('X-Robots-Tag','noindex, nofollow');
    res.setHeader('Cache-Control','no-cache');
    const entry=resolve(dist,'index.html');
    if(!existsSync(entry)) return res.status(404).send('La interfaz se abre con Vite durante el desarrollo. Ejecuta npm run build para servirla con Express.');
    if(/^\/(assets|media|icons)(\/|$)/.test(req.path)) return res.status(404).end();
    const available=['/','/privacidad','/acceso','/app'].includes(req.path)||req.path.startsWith('/app/');
    const base=readFileSync(entry,'utf8');
    const pageTitle=req.path==='/'?'App-Gym · Entrena a tu ritmo':req.path==='/privacidad'?'Privacidad · App-Gym':req.path==='/acceso'?'Acceso · App-Gym':available?'Mi panel · App-Gym':'Página no disponible · App-Gym';
    let html=base.replace(/<title>.*?<\/title>/,`<title>${pageTitle}</title>`);
    if(!config.demo) html=html.replace(/\s*<meta property="og:image"[^>]+>/,'');
    if(publiclyIndexed) html=html.replace('</head>',`  <link rel="canonical" href="${htmlText(config.origin+req.path)}" />\n  </head>`);
    if(req.path==='/') {
      const site=(await store.read()).sites[0];
      const hero=site?.editorial?.hero;
      if(hero) html=html.replace(/(<link id="hero-preload"[^>]+href=")[^"]+("[^>]*>)/,`$1${htmlText(hero)}$2`);
      if(site) html=html.replace(/<noscript>.*?<\/noscript>/,()=>`<noscript><main><h1>${htmlText(site.name)}</h1><p>${htmlText(site.address)}</p><p>${htmlText(site.openingHours)}</p><a href="/acceso">Mi cuenta</a> · <a href="/privacidad">Privacidad</a></main></noscript>`);
    }
    res.status(available?200:404).type('html').send(html);
  });
  const errors:ErrorRequestHandler=(error,_req,res,_next)=>{
    const requestId=res.get('X-Request-Id');
    if(error instanceof ZodError) {
      res.status(422).json({code:'VALIDATION',message:'Comprueba los datos del formulario',fields:error.issues.map(issue=>issue.path.join('.')),requestId});
    } else if(error instanceof ApiError) {
      res.status(error.status).json({code:error.code,message:error.message,requestId});
    } else if(error instanceof MulterError||error.status===413) {
      res.status(422).json({code:'MEDIA_LIMIT',message:'El archivo o la solicitud supera el tamaño permitido',requestId});
    } else if(error.status===400) {
      res.status(400).json({message:'Solicitud incorrecta',requestId});
    } else {
      console.error(JSON.stringify({requestId,type:error.constructor?.name??'Error'}));
      res.status(error instanceof Stripe.errors.StripeError?502:500).json({message:'La operación no está disponible temporalmente',requestId});
    }
  };
  app.use(errors);
  return {app,work:()=>drainJobs(config,store,{remove:media.remove,process:billing.process,deleteAuth:async(id)=>{
    if(!auth.secret) throw new Error('AUTH_PROVIDER');
    const result=await auth.secret.auth.admin.deleteUser(id);
    if(result.error&&result.error.status!==404) throw new Error('AUTH_DELETE');
  }})};
}
