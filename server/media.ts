import {createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {Router} from 'express';
import multer from 'multer';
import sharp from 'sharp';
import {z} from 'zod';
import type {Auth} from './auth.ts';
import type {Config} from './config.ts';
import {ApiError,forbidden,missing,scopedUser,unavailable,uuidParam} from './http.ts';
import {audit,editorialMediaFields,enqueue,now} from './model.ts';
import type {Story} from './model.ts';
import type {Store} from './store.ts';

const exec=promisify(execFile);
const limit=15*1024*1024;
const storyUploadLimit=100*1024*1024;
const bucket='gym-stories';
const avatarBucket='gym-private';
// Los medios editoriales se sirven mediante el backend; comparten el bucket
// privado ya existente y nunca se expone la clave secreta al navegador.
const editorialBucket=avatarBucket;
const objectPattern=/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(webp|gif|mp4|mov)$/;
const avatarPattern=/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/;
const imageError=()=>new ApiError(422,'Usa una imagen JPEG, PNG o WebP válida, o un vídeo MP4 o WebM de hasta 30 segundos');
const storyError=()=>new ApiError(422,'Usa una foto JPEG, PNG, WebP, GIF, HEIC, HEIF o AVIF, o un vídeo MP4/MOV/WebM válido de hasta 10 segundos');
const editorialError=()=>new ApiError(422,'Usa una imagen JPEG, PNG, WebP o GIF, o un vídeo MP4 de hasta 15 MB');
const storyDurationMs=24*60*60_000;
let processing=0;

type Mp4Box={start:number;end:number;header:number;type:string};

function readMp4Boxes(data:Buffer,start:number,end:number):Mp4Box[] {
  const boxes:Mp4Box[]=[];
  let offset=start;
  while(offset+8<=end) {
    const size32=data.readUInt32BE(offset);
    const type=data.toString('ascii',offset+4,offset+8);
    const header=size32===1?16:8;
    const size=size32===1?Number(data.readBigUInt64BE(offset+8)):size32===0?end-offset:size32;
    if(!Number.isSafeInteger(size)||size<header||offset+size>end) throw new Error('MP4_INVALID_BOX');
    boxes.push({start:offset,end:offset+size,header,type});
    offset+=size;
  }
  if(offset!==end) throw new Error('MP4_INVALID_BOX');
  return boxes;
}

function mp4DurationSeconds(data:Buffer) {
  const top=readMp4Boxes(data,0,data.length);
  const moov=top.find(box=>box.type==='moov');
  if(!moov) throw new Error('MP4_MISSING_MOVIE');
  const children=readMp4Boxes(data,moov.start+moov.header,moov.end);
  const mvhd=children.find(box=>box.type==='mvhd');
  if(!mvhd) throw new Error('MP4_MISSING_HEADER');
  const payload=mvhd.start+mvhd.header;
  const version=data[payload];
  const timescaleOffset=version===1?payload+20:payload+12;
  const durationOffset=version===1?payload+24:payload+16;
  if(version!==0&&version!==1||durationOffset+8>mvhd.end) throw new Error('MP4_INVALID_HEADER');
  const timescale=data.readUInt32BE(timescaleOffset);
  const duration=version===1?Number(data.readBigUInt64BE(durationOffset)):data.readUInt32BE(durationOffset);
  if(!timescale||!Number.isFinite(duration)||duration<=0) throw new Error('MP4_INVALID_DURATION');
  let hasVideo=false;
  for(const trak of children.filter(box=>box.type==='trak')) {
    const trakChildren=readMp4Boxes(data,trak.start+trak.header,trak.end);
    const mdia=trakChildren.find(box=>box.type==='mdia');
    if(!mdia) continue;
    const mdiaChildren=readMp4Boxes(data,mdia.start+mdia.header,mdia.end);
    const handler=mdiaChildren.find(box=>box.type==='hdlr');
    if(!handler) continue;
    const handlerPayload=handler.start+handler.header;
    if(handlerPayload+12<=handler.end&&data.toString('ascii',handlerPayload+8,handlerPayload+12)==='vide') hasVideo=true;
  }
  if(!hasVideo) throw new Error('MP4_MISSING_VIDEO');
  return duration/timescale;
}

export function mediaService(config:Config,auth:Auth,store:Store) {
  const grantKey=config.mediaSigningKey || randomBytes(32).toString('hex');
  function sign(storyId:string,userId:string,expiry:string) {
    const until=Math.min(Date.parse(expiry),Date.now()+60_000);
    const signature=createHmac('sha256',grantKey).update(`${storyId}:${userId}:${until}`).digest('hex');
    return `${until}.${signature}`;
  }
  function validGrant(grant:unknown,storyId:string,userId:string) {
    if(typeof grant!=='string'||!/^\d{13}\.[a-f0-9]{64}$/.test(grant)) return false;
    const [until,signature]=grant.split('.');
    if(Number(until)<Date.now()||Number(until)>Date.now()+60_000) return false;
    const digest=createHmac('sha256',grantKey).update(`${storyId}:${userId}:${until}`).digest();
    return timingSafeEqual(digest,Buffer.from(signature,'hex'));
  }
  async function sanitize(file:Express.Multer.File,maxVideoSeconds=30,allowWebm=true,error=imageError,allowUnprocessedMp4=false) {
    if(file.mimetype==='image/gif') {
      if(!file.buffer.subarray(0,6).equals(Buffer.from('GIF89a'))&&!file.buffer.subarray(0,6).equals(Buffer.from('GIF87a'))) throw error();
      try {
        const meta=await sharp(file.buffer,{limitInputPixels:20_000_000,failOn:'warning',animated:true}).metadata();
        if(meta.format!=='gif'||!meta.width||!meta.height||meta.width*meta.height>20_000_000||Number(meta.pages??1)>120) throw error();
        return {data:file.buffer,mime:'image/gif',extension:'gif',kind:'image'} as const;
      } catch {throw error();}
    }
    const imageMimes=['image/jpeg','image/png','image/webp','image/heic','image/heif','image/avif'];
    if(imageMimes.includes(file.mimetype)) {
      try {
        const input=sharp(file.buffer,{limitInputPixels:20_000_000,failOn:'warning'});
        const meta=await input.metadata();
        const formats=file.mimetype==='image/heic'||file.mimetype==='image/heif'?['heic','heif']: [file.mimetype.slice('image/'.length)];
        if(!meta.format||!formats.includes(meta.format)||Number(meta.pages??1)>1) throw error();
        const data=await input.autoOrient().resize({width:1440,height:1440,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
        return {data,mime:'image/webp',extension:'webp',kind:'image'} as const;
      } catch {throw error();}
    }
    const isoBmff=file.buffer.length>=12&&file.buffer.subarray(4,8).toString('ascii')==='ftyp';
    const mp4=isoBmff&&file.mimetype==='video/mp4';
    const mov=isoBmff&&file.mimetype==='video/quicktime';
    const webm=file.buffer.subarray(0,4).equals(Buffer.from('1a45dfa3','hex'));
    if(!((file.mimetype==='video/mp4'&&mp4)||(file.mimetype==='video/quicktime'&&mov)||(allowWebm&&file.mimetype==='video/webm'&&webm))) throw error();
    if(!config.ffmpeg||!config.ffprobe) {
      if(webm) throw error();
      if(!allowUnprocessedMp4||(!mp4&&!mov)) throw unavailable('La carga de vídeo requiere habilitar el procesamiento en el servidor');
      try {
        if(mp4DurationSeconds(file.buffer)>maxVideoSeconds) throw error();
        return {data:file.buffer,mime:file.mimetype,extension:mov?'mov':'mp4',kind:'video'} as const;
      } catch {throw error();}
    }
    const folder=await mkdtemp(join(tmpdir(),'app-gym-media-'));
    const input=join(folder,'input');
    const output=join(folder,'story.mp4');
    const limits={timeout:30_000,windowsHide:true,maxBuffer:500_000};
    try {
      await writeFile(input,file.buffer);
      const {stdout}=await exec(config.ffprobe,['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,width,height','-of','json',input],limits);
      const info=z.object({format:z.object({duration:z.coerce.number().positive().max(maxVideoSeconds)}),streams:z.array(z.object({codec_type:z.string(),width:z.number().max(3840).optional(),height:z.number().max(3840).optional()})).max(4)}).parse(JSON.parse(stdout));
      if(!info.streams.some(stream=>stream.codec_type==='video')) throw error();
      await exec(config.ffmpeg,['-nostdin','-v','error','-protocol_whitelist','file,pipe','-threads','2','-i',input,'-map','0:v:0','-map','0:a:0?','-sn','-dn','-map_metadata','-1','-t',String(maxVideoSeconds),'-vf','scale=720:720:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p','-b:v','1600k','-c:a','aac','-b:a','128k','-ac','2','-ar','48000','-fs',String(limit),'-movflags','+faststart',output],limits);
      const data=await readFile(output);
      if(!data.length||data.length>=limit) throw error();
      return {data,mime:'video/mp4',extension:'mp4',kind:'video'} as const;
    } catch {throw error();}
    finally {await rm(folder,{recursive:true,force:true});}
  }
  async function sanitizeAvatar(file:Express.Multer.File) {
    if(!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) throw imageError();
    try {
      const input=sharp(file.buffer,{limitInputPixels:20_000_000,failOn:'warning'});
      const meta=await input.metadata();
      if(!meta.format||`image/${meta.format}`!==file.mimetype||Number(meta.pages??1)>1) throw imageError();
      const data=await input.autoOrient().resize({width:512,height:512,fit:'cover',position:'centre'}).webp({quality:84}).toBuffer();
      return {data,mime:'image/webp'} as const;
    } catch {throw imageError();}
  }
  function disk(path:string,pattern=objectPattern) {
    if(!pattern.test(path)) throw missing();
    return join(config.mediaPath,path);
  }
  async function upload(path:string,data:Buffer,contentType:string,bucketName=bucket) {
    if(config.demo) {
      const file=disk(path);
      await mkdir(resolve(file,'..'),{recursive:true});
      await writeFile(file,data,{flag:'wx'});
    } else {
      const result=await auth.secret!.storage.from(bucketName).upload(path,data,{contentType,upsert:false,cacheControl:'0'});
      if(result.error) throw unavailable('El almacenamiento no está disponible temporalmente');
    }
  }
  async function remove(path:string,bucketName=bucket) {
    if(path==='demo/gym-training.webp') return;
    if(!objectPattern.test(path)) throw missing();
    if(config.demo) await rm(disk(path),{force:true});
    else if((await auth.secret!.storage.from(bucketName).remove([path])).error) throw new Error('STORAGE_DELETE');
  }
  const receive=multer({storage:multer.memoryStorage(),limits:{fileSize:limit,files:1,fields:1,parts:3,fieldSize:900}});
  const receiveStory=multer({storage:multer.memoryStorage(),limits:{fileSize:storyUploadLimit,files:1,fields:1,parts:3,fieldSize:900}});
  const receiveEditorial=multer({storage:multer.memoryStorage(),limits:{fileSize:limit,files:1,fields:0,parts:2}});
  const router=Router();
  router.post('/stories',async(req,res,next)=>{
    await auth.access(req,res);
    if(processing>=2) throw unavailable('Espera unos segundos antes de subir otro archivo');
    processing++;
    res.once('finish',()=>{processing--;});
    res.once('close',()=>{if(!res.writableFinished) processing--;});
    receiveStory.single('media')(req,res,next);
  },async(req,res)=>{
    const {user}=await auth.access(req,res);
    if(!req.file) throw storyError();
    const caption=z.string().trim().max(240).parse(req.body.caption??'');
    const clean=await sanitize(req.file,10,true,storyError,true);
    const storyId=randomUUID();
    const objectPath=`${user.siteId}/${user.id}/${storyId}.${clean.extension}`;
    await store.mutate(state=>{
      enqueue(state,`orphan:${storyId}`,'story-orphan',{storyId,objectPath},Date.now()+3_600_000);
    });
    try {
      await upload(objectPath,clean.data,clean.mime);
      const story=await store.mutate(state=>{
        const current=scopedUser(state,user.id);
        const site=state.sites.find(site=>site.id===current.siteId);
        if(!site||site.id!==user.siteId) throw forbidden();
        if(state.stories.filter(story=>story.userId===user.id&&!story.deleted&&story.expiresAt>now()).length>=8) throw new ApiError(409,'Solo puedes tener ocho historias activas');
        const expiresAt=new Date(Date.now()+storyDurationMs).toISOString();
        const story:Story={id:storyId,userId:user.id,siteId:site.id,caption,at:now(),expiresAt,objectPath,contentType:clean.mime,kind:clean.kind,hidden:false,deleted:false};
        state.stories.push(story);
        enqueue(state,`story-expire:${storyId}`,'story-delete',{storyId,objectPath},Date.parse(expiresAt));
        return story;
      });
      res.status(201).json({id:story.id,expiresAt:story.expiresAt});
    } catch(error) {
      await remove(objectPath).catch(()=>{});
      throw error;
    }
  });
  router.post('/stories/text',async(req,res)=>{
    const {user}=await auth.access(req,res);
    const {text}=z.strictObject({text:z.string().trim().min(1).max(240)}).parse(req.body);
    const story=await store.mutate(state=>{
      const current=scopedUser(state,user.id);
      const site=state.sites.find(item=>item.id===current.siteId);
      if(!site||site.id!==user.siteId) throw forbidden();
      if(state.stories.filter(item=>item.userId===user.id&&!item.deleted&&item.expiresAt>now()).length>=8) throw new ApiError(409,'Solo puedes tener ocho historias activas');
      const id=randomUUID();
      const at=now();
      const expiresAt=new Date(Date.now()+storyDurationMs).toISOString();
      const item:Story={id,userId:user.id,siteId:site.id,caption:text,at,expiresAt,objectPath:'',contentType:'text/plain',kind:'text',hidden:false,deleted:false};
      state.stories.push(item);
      enqueue(state,`story-expire:${id}`,'story-delete',{storyId:id,objectPath:''},Date.parse(expiresAt));
      return item;
    });
    res.status(201).json({id:story.id,expiresAt:story.expiresAt});
  });
  router.post('/profile/avatar',async(req,res,next)=>{
    await auth.access(req,res);
    receive.single('avatar')(req,res,next);
  },async(req,res)=>{
    const {user}=await auth.access(req,res);
    if(!req.file) throw new ApiError(422,'Selecciona una imagen para tu avatar');
    if(req.file.size>5*1024*1024) throw new ApiError(422,'El avatar no puede superar 5 MB');
    const clean=await sanitizeAvatar(req.file);
    const avatarId=randomUUID();
    const objectPath=`${user.siteId}/${user.id}/${avatarId}.webp`;
    const previousPath=(await store.read()).users.find(item=>item.id===user.id)?.avatarPath;
    await store.mutate(state=>enqueue(state,`avatar-orphan:${avatarId}`,'avatar-orphan',{userId:user.id,objectPath},Date.now()+3_600_000));
    try {
      await upload(objectPath,clean.data,clean.mime,avatarBucket);
      await store.mutate(state=>{
        const current=scopedUser(state,user.id);
        current.avatarPath=objectPath;
        if(previousPath&&previousPath!==objectPath) enqueue(state,`avatar-delete:${previousPath}`,'avatar-delete',{objectPath:previousPath});
      });
      res.json({url:`/api/v1/profile/avatar?userId=${encodeURIComponent(user.id)}`});
    } catch(error) {
      await remove(objectPath,avatarBucket).catch(()=>{});
      throw error;
    }
  });
  router.get('/profile/avatar',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const requestedId=z.uuid().optional().parse(req.query.userId);
    const target=state.users.find(item=>item.id===(requestedId??user.id)&&item.enabled);
    if(!target||target.siteId!==user.siteId&&user.role!=='Superadmin') throw missing();
    const path=target.avatarPath;
    if(!path||!avatarPattern.test(path)) throw missing();
    res.type('image/webp').set('Cache-Control','private, no-store');
    if(config.demo) {
      const data=await readFile(disk(path,avatarPattern)).catch(()=>{throw missing();});
      return res.send(data);
    }
    const result=await auth.secret!.storage.from(avatarBucket).download(path);
    if(result.error) throw unavailable('No se pudo cargar el avatar');
    res.send(Buffer.from(await result.data.arrayBuffer()));
  });
  router.delete('/profile/avatar',async(req,res)=>{
    const {user}=await auth.access(req,res);
    await store.mutate(state=>{
      const current=scopedUser(state,user.id);
      if(current.avatarPath) {
        enqueue(state,`avatar-delete:${current.avatarPath}`,'avatar-delete',{objectPath:current.avatarPath});
        delete current.avatarPath;
      }
    });
    res.status(204).end();
  });
  router.post('/site/editorial/:field',async(req,res,next)=>{
    const {user}=await auth.access(req,res);
    if(user.role!=='Superadmin') throw forbidden();
    receiveEditorial.single('media')(req,res,next);
  },async(req,res)=>{
    const {user}=await auth.access(req,res);
    if(user.role!=='Superadmin') throw forbidden();
    const field= z.enum(editorialMediaFields).parse(req.params.field);
    if(!req.file||req.file.size>limit) throw editorialError();
    if(field==='video'&&req.file.mimetype!=='video/mp4') throw editorialError();
    if(field!=='video'&&req.file.mimetype==='video/mp4'&&field!=='hero') throw editorialError();
    const clean=await sanitizeEditorial(req.file);
    const objectPath=`${user.siteId}/${user.id}/${randomUUID()}.${clean.extension}`;
    const previousPath=(await store.read()).sites.find(site=>site.id===user.siteId)?.editorialObjects?.[field];
    await store.mutate(state=>enqueue(state,`editorial-orphan:${objectPath}`,'editorial-orphan',{objectPath},Date.now()+3_600_000));
    try {
      await upload(objectPath,clean.data,clean.mime,editorialBucket);
      await store.mutate(state=>{
        const actor=scopedUser(state,user.id,['Superadmin']);
        const site=state.sites.find(site=>site.id===actor.siteId);
        if(!site) throw missing();
        site.editorialObjects={...site.editorialObjects,[field]:objectPath};
        site.editorial={...site.editorial,[field]:`/api/v1/site/editorial/${field}?siteId=${encodeURIComponent(site.id)}`};
        if(previousPath&&previousPath!==objectPath) enqueue(state,`editorial-delete:${previousPath}`,'editorial-delete',{objectPath:previousPath});
        audit(state,actor,`site.editorial.${field}`,site.id);
      });
      res.json({url:`/api/v1/site/editorial/${field}?siteId=${encodeURIComponent(user.siteId)}&type=${clean.kind}`});
    } catch(error) {
      await remove(objectPath,editorialBucket).catch(()=>{});
      throw error;
    }
  });
  router.delete('/site/editorial/:field',async(req,res)=>{
    const {user}=await auth.access(req,res);
    if(user.role!=='Superadmin') throw forbidden();
    const field=z.enum(editorialMediaFields).parse(req.params.field);
    await store.mutate(state=>{
      const actor=scopedUser(state,user.id,['Superadmin']);
      const site=state.sites.find(site=>site.id===actor.siteId);
      if(!site) throw missing();
      const objectPath=site.editorialObjects?.[field];
      if(site.editorialObjects) {
        delete site.editorialObjects[field];
        if(!Object.keys(site.editorialObjects).length) delete site.editorialObjects;
      }
      if(site.editorial) delete site.editorial[field];
      if(objectPath) enqueue(state,`editorial-delete:${objectPath}`,'editorial-delete',{objectPath});
      audit(state,actor,`site.editorial.${field}.remove`,site.id);
    });
    res.status(204).end();
  });
  router.get('/site/editorial/:field',async(req,res)=>{
    const field=z.enum(editorialMediaFields).parse(req.params.field);
    const siteId=z.uuid().optional().parse(req.query.siteId);
    const state=await store.read();
    const site=state.sites.find(site=>site.id===(siteId??state.sites[0]?.id));
    const objectPath=site?.editorialObjects?.[field];
    if(!objectPath||!objectPattern.test(objectPath)) throw missing();
    const contentType=objectPath.endsWith('.mp4')?'video/mp4':objectPath.endsWith('.gif')?'image/gif':'image/webp';
    res.set('Content-Type',contentType).set('Cache-Control','public, max-age=300');
    if(config.demo) return res.sendFile(disk(objectPath),{cacheControl:false});
    const result=await auth.secret!.storage.from(editorialBucket).download(objectPath);
    if(result.error) throw unavailable('No se pudo cargar el medio editorial');
    res.send(Buffer.from(await result.data.arrayBuffer()));
  });
  router.post('/site/editorial-cards',async(req,res)=>{
    const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();
    const body=z.object({title:z.string().trim().min(1).max(120),text:z.string().trim().max(500).default(''),alt:z.string().trim().max(240).default(''),label:z.string().trim().max(80).optional(),section:z.enum(['calorias','recetas','bebidas','energeticos','complementos']).optional(),priceEur:z.number().finite().min(0).max(999999).default(0),photos:z.number().int().min(1).max(3).default(1)}).parse(req.body);
    const card={id:randomUUID(),title:body.title,text:body.text,alt:body.alt,photos:Array.from({length:body.photos},()=> ''),...(body.label?{label:body.label}:{}),...(body.section?{section:body.section}:{}),priceEur:body.priceEur};
    await store.mutate(state=>{const actor=scopedUser(state,user.id,['Superadmin']);const site=state.sites.find(item=>item.id===actor.siteId);if(!site) throw missing();site.editorial={...site.editorial,customCards:[...(site.editorial?.customCards??[]),card]};audit(state,actor,'site.editorial-card.create',card.id);});
    res.status(201).json(card);
  });
  router.patch('/site/editorial-cards/:id',async(req,res)=>{const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();const cardId=z.string().uuid().parse(req.params.id);const body=z.object({title:z.string().trim().min(1).max(120),text:z.string().trim().max(500),alt:z.string().trim().max(240),label:z.string().trim().max(80).optional(),section:z.enum(['calorias','recetas','bebidas','energeticos','complementos']).optional(),priceEur:z.number().finite().min(0).max(999999).optional(),photos:z.number().int().min(1).max(3).optional()}).parse(req.body);await store.mutate(state=>{const actor=scopedUser(state,user.id,['Superadmin']);const site=state.sites.find(item=>item.id===actor.siteId);const card=site?.editorial?.customCards?.find(item=>item.id===cardId);if(!site||!card) throw missing();Object.assign(card,{title:body.title,text:body.text,alt:body.alt,...(body.label!==undefined?{label:body.label}:{}),...(body.section!==undefined?{section:body.section}:{}),...(body.priceEur!==undefined?{priceEur:body.priceEur}:{})});if(body.photos&&body.photos!==card.photos.length){if(body.photos<card.photos.length){for(let slot=body.photos;slot<card.photos.length;slot++){const key=`card:${cardId}:${slot}`;const objectPath=site.editorialObjects?.[key];if(objectPath) enqueue(state,`editorial-card-delete:${objectPath}`,'editorial-delete',{objectPath});delete site.editorialObjects?.[key];}}card.photos=card.photos.slice(0,body.photos);while(card.photos.length<body.photos) card.photos.push('');}audit(state,actor,'site.editorial-card.update',cardId);});res.status(204).end();});
  router.delete('/site/editorial-cards/:id',async(req,res)=>{const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();const cardId=z.string().uuid().parse(req.params.id);await store.mutate(state=>{const actor=scopedUser(state,user.id,['Superadmin']);const site=state.sites.find(item=>item.id===actor.siteId);const cards=site?.editorial?.customCards;const card=cards?.find(item=>item.id===cardId);if(!site||!cards||!card) throw missing();for(const [slot] of card.photos.entries()){const key=`card:${cardId}:${slot}`;const objectPath=site.editorialObjects?.[key];if(objectPath) enqueue(state,`editorial-card-delete:${objectPath}`,'editorial-delete',{objectPath});delete site.editorialObjects?.[key];}site.editorial={...site.editorial,customCards:cards.filter(item=>item.id!==cardId)};audit(state,actor,'site.editorial-card.delete',cardId);});res.status(204).end();});
  router.post('/site/editorial-cards/:id/media/:slot',async(req,res,next)=>{const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();receiveEditorial.single('media')(req,res,next);},async(req,res)=>{const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();const cardId=z.string().uuid().parse(req.params.id);const slot=z.coerce.number().int().min(0).max(2).parse(req.params.slot);if(!req.file||req.file.mimetype==='video/mp4'||req.file.size>limit) throw editorialError();const clean=await sanitizeEditorial(req.file);if(clean.kind==='video') throw editorialError();const objectPath=`${user.siteId}/${user.id}/${randomUUID()}.${clean.extension}`;await store.mutate(state=>enqueue(state,`editorial-card-orphan:${objectPath}`,'editorial-orphan',{objectPath},Date.now()+3_600_000));try {await upload(objectPath,clean.data,clean.mime,editorialBucket);const version=Date.now();await store.mutate(state=>{const actor=scopedUser(state,user.id,['Superadmin']);const site=state.sites.find(item=>item.id===actor.siteId);const card=site?.editorial?.customCards?.find(item=>item.id===cardId);if(!site||!card||slot>=card.photos.length) throw missing();const key=`card:${cardId}:${slot}`;const previous=site.editorialObjects?.[key];site.editorialObjects={...site.editorialObjects,[key]:objectPath};card.photos[slot]=`/api/v1/site/editorial-cards/${cardId}/media/${slot}?siteId=${encodeURIComponent(site.id)}&v=${version}`;if(previous) enqueue(state,`editorial-card-delete:${previous}`,'editorial-delete',{objectPath:previous});audit(state,actor,'site.editorial-card.media.update',`${cardId}:${slot}`);});res.json({url:`/api/v1/site/editorial-cards/${cardId}/media/${slot}?siteId=${encodeURIComponent(user.siteId)}&v=${version}`});}catch(error){await remove(objectPath,editorialBucket).catch(()=>{});throw error;}});
  router.delete('/site/editorial-cards/:id/media/:slot',async(req,res)=>{const {user}=await auth.access(req,res);if(user.role!=='Superadmin') throw forbidden();const cardId=z.string().uuid().parse(req.params.id);const slot=z.coerce.number().int().min(0).max(2).parse(req.params.slot);await store.mutate(state=>{const actor=scopedUser(state,user.id,['Superadmin']);const site=state.sites.find(item=>item.id===actor.siteId);const card=site?.editorial?.customCards?.find(item=>item.id===cardId);if(!site||!card||slot>=card.photos.length) throw missing();const key=`card:${cardId}:${slot}`;const objectPath=site.editorialObjects?.[key];delete site.editorialObjects?.[key];card.photos[slot]='';if(objectPath) enqueue(state,`editorial-card-delete:${objectPath}`,'editorial-delete',{objectPath});audit(state,actor,'site.editorial-card.media.delete',`${cardId}:${slot}`);});res.status(204).end();});
  router.get('/site/editorial-cards/:id/media/:slot',async(req,res)=>{const cardId=z.string().uuid().parse(req.params.id);const slot=z.coerce.number().int().min(0).max(2).parse(req.params.slot);const siteId=z.uuid().optional().parse(req.query.siteId);const state=await store.read();const site=state.sites.find(item=>item.id===(siteId??state.sites[0]?.id));const card=site?.editorial?.customCards?.find(item=>item.id===cardId);const objectPath=site?.editorialObjects?.[`card:${cardId}:${slot}`];if(!card||slot>=card.photos.length||!objectPath) throw missing();res.set('Content-Type','image/webp').set('Cache-Control','no-store');if(config.demo){const data=await readFile(disk(objectPath)).catch(()=>{throw missing();});return res.send(data);}const result=await auth.secret!.storage.from(editorialBucket).download(objectPath);if(result.error) throw unavailable('No se pudo cargar el medio editorial');res.send(Buffer.from(await result.data.arrayBuffer()));});
  const locate=(stories:Story[],storyId:string,siteId:string)=> {
    const story=stories.find(item=>item.id===storyId&&item.siteId===siteId&&!item.deleted&&item.expiresAt>now());
    if(!story) throw missing();
    return story;
  };
  router.get('/stories/:id/access',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const story=locate(state.stories,uuidParam(req),user.siteId);
    if(story.hidden||story.kind==='text') throw missing();
    res.json({url:`/api/v1/stories/${story.id}/media?grant=${encodeURIComponent(sign(story.id,user.id,story.expiresAt))}`});
  });
  router.get('/stories/:id/media',async(req,res)=>{
    const {state,user}=await auth.access(req,res);
    const story=locate(state.stories,uuidParam(req),user.siteId);
    if(story.hidden||story.kind==='text'||!validGrant(req.query.grant,story.id,user.id)) throw missing();
    res.type(story.contentType);
    if(story.objectPath==='demo/gym-training.webp'&&config.demo) return res.sendFile(resolve('public/media/gym-training.webp'),{cacheControl:false});
    if(config.demo) {
      const data=await readFile(disk(story.objectPath)).catch(()=>{throw missing();});
      return res.send(data);
    }
    const result=await auth.secret!.storage.from(bucket).download(story.objectPath);
    if(result.error) throw unavailable('No se pudo cargar el archivo');
    res.send(Buffer.from(await result.data.arrayBuffer()));
  });
  router.delete('/stories/:id',async(req,res)=>{
    const {user}=await auth.access(req,res);
    const id=uuidParam(req);
    await store.mutate(state=>{
      const actor=scopedUser(state,user.id);
      const story=state.stories.find(item=>item.id===id&&item.siteId===actor.siteId&&item.userId===actor.id);
      if(!story) throw missing();
      if(story.deleted) return;
      story.deleted=true;
      enqueue(state,`story-remove:${id}`,'story-delete',{storyId:id,objectPath:story.objectPath});
      audit(state,actor,'story.delete',id);
    });
    res.status(204).end();
  });
  router.post('/stories/:id/report',async(req,res)=>{
    const {user}=await auth.access(req,res);
    const id=uuidParam(req);
    const {reason}=z.strictObject({reason:z.string().trim().min(2).max(400)}).parse(req.body);
    await store.mutate(state=>{
      const actor=scopedUser(state,user.id);
      const story=locate(state.stories,id,actor.siteId);
      if(story.hidden||story.userId===actor.id) throw missing();
      if(!state.reports.some(report=>report.storyId===id&&report.userId===actor.id)) {
        const at=now();
        state.reports.push({id:randomUUID(),storyId:id,userId:actor.id,reason,status:'open',createdAt:at,updatedAt:at});
      }
      audit(state,actor,'story.report',id);
    });
    res.status(204).end();
  });
  router.patch('/stories/:id/moderate',async(req,res)=>{
    const {user,current}=await auth.access(req,res);
    const id=uuidParam(req);
    const {hidden}=z.strictObject({hidden:z.boolean()}).parse(req.body);
    await store.mutate(state=>{
      const actor=scopedUser(state,user.id,['Superadmin']);
      if(!current.assured) throw forbidden();
      locate(state.stories,id,actor.siteId).hidden=hidden;
      audit(state,actor,hidden?'story.hide':'story.restore',id);
    });
    res.status(204).end();
  });
  return {router,sign,remove};

  async function sanitizeEditorial(file:Express.Multer.File) {
    if(file.mimetype==='video/mp4') return sanitize(file);
    if(file.mimetype==='image/gif') {
      if(!file.buffer.subarray(0,6).equals(Buffer.from('GIF89a'))&&!file.buffer.subarray(0,6).equals(Buffer.from('GIF87a'))) throw editorialError();
      try {
        const meta=await sharp(file.buffer,{limitInputPixels:20_000_000,failOn:'warning',animated:true}).metadata();
        if(meta.format!=='gif'||!meta.width||!meta.height||meta.width*meta.height>20_000_000||Number(meta.pages??1)>120) throw editorialError();
        return {data:file.buffer,mime:'image/gif',extension:'gif',kind:'gif'} as const;
      } catch {throw editorialError();}
    }
    if(!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) throw editorialError();
    try {
      return await sanitize(file);
    } catch {throw editorialError();}
  }
}
