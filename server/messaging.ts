import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Router} from 'express';
import multer from 'multer';
import sharp from 'sharp';
import {z} from 'zod';
import type {Auth} from './auth.ts';
import type {Config} from './config.ts';
import {ApiError,forbidden,missing,scopedUser,text,unavailable} from './http.ts';
import {audit,now} from './model.ts';
import type {Message,Role,State,User} from './model.ts';
import type {Store} from './store.ts';

const bucket='gym-private';
const limit=12*1024*1024;
const staffRoles:Role[]=['Entrenador','Administrativo','Superadmin'];
const objectPattern=/^messages\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(webp|webm|ogg|mp3|m4a|wav)$/;
const mediaError=()=>new ApiError(422,'Adjunta una imagen JPEG, PNG o WebP, o un audio compatible de hasta 12 MB','VALIDATION');

function canContact(actor:User,target:User) {
  return actor.id!==target.id&&actor.siteId===target.siteId&&target.enabled&&(actor.role!=='Usuario'||staffRoles.includes(target.role));
}

function targetUser(state:State,actor:User,recipientId:string) {
  const target=state.users.find(item=>item.id===recipientId);
  if (!target||!canContact(actor,target)) throw forbidden();
  return target;
}

function recipientUsers(state:State,actor:User,recipientIds:string[]) {
  const unique=[...new Set(recipientIds)];
  if (!unique.length||unique.length>50||(unique.length>1&&actor.role==='Usuario')) throw forbidden();
  return unique.map(recipientId=>targetUser(state,actor,recipientId));
}

function parseRecipientIds(value:unknown) {
  if (typeof value==='string') {
    try { return z.array(z.uuid()).min(1).max(50).parse(JSON.parse(value)); } catch { throw forbidden(); }
  }
  return z.array(z.uuid()).min(1).max(50).parse(value);
}

function avatarUrl(user:User) {
  return user.avatarPath?`/api/v1/profile/avatar?userId=${encodeURIComponent(user.id)}`:undefined;
}

function messageView(state:State,message:Message) {
  const sender=state.users.find(user=>user.id===message.senderId);
  if (!sender) throw missing();
  return {
    id:message.id,senderId:message.senderId,recipientId:message.recipientId,senderName:sender.name,
    ...(avatarUrl(sender)?{senderAvatarUrl:avatarUrl(sender)}:{}),kind:message.kind,text:message.text,at:message.at,delivered:message.delivered??message.read,read:message.read,
    ...(message.objectPath?{mediaUrl:`/api/v1/messages/media/${message.id}`}:{}),...(message.contentType?{contentType:message.contentType}:{}),
  };
}

async function prepareImage(file:Express.Multer.File) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) throw mediaError();
  try {
    const input=sharp(file.buffer,{limitInputPixels:20_000_000,failOn:'warning'});
    const meta=await input.metadata();
    if (!meta.format||`image/${meta.format}`!==file.mimetype||Number(meta.pages??1)>1) throw mediaError();
    return {data:await input.autoOrient().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer(),mime:'image/webp',extension:'webp',kind:'image'} as const;
  } catch { throw mediaError(); }
}

function prepareAudio(file:Express.Multer.File) {
  const mime=file.mimetype.split(';')[0].toLowerCase();
  const validMime=['audio/webm','audio/ogg','audio/mpeg','audio/mp4','audio/wav'].includes(mime);
  const validSignature=(mime==='audio/webm'&&file.buffer.subarray(0,4).equals(Buffer.from('1a45dfa3','hex')))
    ||(mime==='audio/ogg'&&file.buffer.subarray(0,4).toString('ascii')==='OggS')
    ||(mime==='audio/wav'&&file.buffer.subarray(0,4).toString('ascii')==='RIFF'&&file.buffer.subarray(8,12).toString('ascii')==='WAVE')
    ||(mime==='audio/mpeg'&&(file.buffer.subarray(0,3).toString('ascii')==='ID3'||file.buffer[0]===0xff))
    ||(mime==='audio/mp4'&&file.buffer.subarray(4,8).toString('ascii')==='ftyp');
  if (!validMime||!validSignature) throw mediaError();
  const extension:Record<string,string>={'audio/webm':'webm','audio/ogg':'ogg','audio/mpeg':'mp3','audio/mp4':'m4a','audio/wav':'wav'};
  return {data:file.buffer,mime,extension:extension[mime],kind:'audio'} as const;
}

async function prepareMedia(file:Express.Multer.File) {
  if (file.size>limit) throw mediaError();
  return file.mimetype.startsWith('image/')?prepareImage(file):prepareAudio(file);
}

export function messagingRoutes(config:Config,store:Store,auth:Auth) {
  const router=Router();
  const receive=multer({storage:multer.memoryStorage(),limits:{fileSize:limit,files:1,fields:2,parts:3,fieldSize:2000}});

  router.get('/messages/contacts',async(req,res)=>{
    const {user}=await auth.access(req,res);
    await store.mutate(current=>{
      const actor=scopedUser(current,user.id);
      for (const message of current.messages) if (message.siteId===actor.siteId&&message.recipientId===actor.id) message.delivered=true;
    });
    const state=await store.read();
    const roleOrder:Record<Role,number>={Superadmin:0,Administrativo:1,Entrenador:2,Usuario:3};
    const contacts=state.users.filter(target=>canContact(user,target)).sort((a,b)=>roleOrder[a.role]-roleOrder[b.role]||a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id))
      .map(target=>({id:target.id,name:target.name,role:target.role,...(avatarUrl(target)?{avatarUrl:avatarUrl(target)}:{}),unread:state.messages.filter(message=>message.senderId===target.id&&message.recipientId===user.id&&!message.read).length}));
    res.json({contacts});
  });

  router.get('/messages',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const recipientId=z.uuid().parse(req.query.with);
    const target=targetUser(state,user,recipientId);
    await store.mutate(current=>{
      const actor=scopedUser(current,user.id);
      targetUser(current,actor,recipientId);
      for (const message of current.messages) if (message.senderId===recipientId&&message.recipientId===actor.id) { message.delivered=true; message.read=true; }
    });
    const current=await store.read();
    const messages=current.messages.filter(message=>(message.senderId===user.id&&message.recipientId===target.id)||(message.senderId===target.id&&message.recipientId===user.id)).sort((a,b)=>a.at.localeCompare(b.at)).map(message=>messageView(current,message));
    res.json({contact:{id:target.id,name:target.name,role:target.role,...(avatarUrl(target)?{avatarUrl:avatarUrl(target)}:{})},messages});
  });

  router.post('/messages',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const body=z.strictObject({recipientId:z.uuid().optional(),recipientIds:z.array(z.uuid()).min(1).max(50).optional(),text:text(2000)}).refine(value=>value.recipientId||value.recipientIds?.length).parse(req.body);
    const actor=scopedUser(state,user.id);
    const targets=recipientUsers(state,actor,body.recipientIds??(body.recipientId?[body.recipientId]:[]));
    const at=now();
    const messages=targets.map(target=>({id:randomUUID(),siteId:user.siteId,senderId:user.id,recipientId:target.id,kind:'text' as const,text:body.text,at,delivered:false,read:false}));
    await store.mutate(current=>{const currentActor=scopedUser(current,user.id);for(const target of targets){targetUser(current,currentActor,target.id);audit(current,currentActor,'message.send',target.id);}current.messages.push(...messages);});
    const views=messages.map(message=>messageView({...state,messages:[...state.messages,...messages]},message));
    res.status(201).json(views.length===1?views[0]:{messages:views});
  });

  router.post('/messages/media',async(req,res,next)=>{
    await auth.access(req,res);
    receive.single('media')(req,res,next);
  },async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    if (!req.file) throw mediaError();
    const recipientIds=req.body.recipientIds!==undefined?parseRecipientIds(req.body.recipientIds):[z.uuid().parse(req.body.recipientId)];
    const caption=z.string().trim().max(2000).parse(req.body.caption??'');
    const actor=scopedUser(state,user.id);
    const targets=recipientUsers(state,actor,recipientIds);
    const clean=await prepareMedia(req.file);
    const mediaId=randomUUID();
    const objectPath=`messages/${user.siteId}/${user.id}/${mediaId}.${clean.extension}`;
    try {
      if (config.demo) {
        const file=resolve(config.mediaPath,objectPath);
        await mkdir(dirname(file),{recursive:true});
        await writeFile(file,clean.data,{flag:'wx'});
      } else {
        const result=await auth.secret!.storage.from(bucket).upload(objectPath,clean.data,{contentType:clean.mime,cacheControl:'0',upsert:false});
        if (result.error) throw unavailable('El almacenamiento privado no está disponible temporalmente');
      }
      const at=now();
      const messages=targets.map(target=>({id:randomUUID(),siteId:user.siteId,senderId:user.id,recipientId:target.id,kind:clean.kind,text:caption,at,delivered:false,read:false,objectPath,contentType:clean.mime,fileName:req.file!.originalname}));
      await store.mutate(current=>{const currentActor=scopedUser(current,user.id);for(const target of targets){targetUser(current,currentActor,target.id);audit(current,currentActor,'message.media.send',target.id);}current.messages.push(...messages);});
      const views=messages.map(message=>messageView({...state,messages:[...state.messages,...messages]},message));
      res.status(201).json(views.length===1?views[0]:{messages:views});
    } catch (error) {
      if (config.demo) await rm(resolve(config.mediaPath,objectPath),{force:true}).catch(()=>{});
      else await auth.secret?.storage.from(bucket).remove([objectPath]).catch(()=>({}));
      throw error;
    }
  });

  router.get('/messages/media/:id',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const id=z.uuid().parse(req.params.id);
    const message=state.messages.find(item=>item.id===id&&item.siteId===user.siteId&&item.objectPath);
    if (!message||!(message.senderId===user.id||message.recipientId===user.id)||!message.contentType||!message.objectPath||!objectPattern.test(message.objectPath)) throw missing();
    res.type(message.contentType).set('Cache-Control','private, no-store');
    if (config.demo) {
      try { return res.send(await readFile(resolve(config.mediaPath,message.objectPath))); }
      catch { throw missing(); }
    }
    const result=await auth.secret!.storage.from(bucket).download(message.objectPath);
    if (result.error) throw unavailable('El archivo del mensaje no está disponible temporalmente');
    res.send(Buffer.from(await result.data.arrayBuffer()));
  });

  return router;
}
