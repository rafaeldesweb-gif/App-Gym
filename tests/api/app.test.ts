import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import Stripe from 'stripe';
import mysql from 'mysql2/promise';
import {loadConfig} from '../../server/config.ts';
import {createApp} from '../../server/app.ts';
import {demoIds,primarySiteId} from '../../server/model.ts';
import {createStore} from '../../server/store.ts';
import {assignedMemberFromQr,memberQrValue,parseMemberQr} from '../../src/member-qr.ts';

test('configura Supabase con la clave secreta del servidor',()=>{
  const config=loadConfig({
    APP_DEMO:'0',APP_ORIGIN:'https://gym.example',MYSQL_URL:'mysql://user:password@db.example/app_gym',
    SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',
    SUPABASE_SECRET_KEY:'sb_secret_test',SUPABASE_JWKS_URL:'https://example.supabase.co/auth/v1/.well-known/jwks.json',ACCESS_QR_SIGNING_KEY:'x'.repeat(43),
    MEDIA_SIGNING_KEY:'x'.repeat(43),
  });
  assert.equal(config.supabaseSecret,'sb_secret_test');
  assert.equal(config.supabaseJwksUrl,'https://example.supabase.co/auth/v1/.well-known/jwks.json');
});

test('el tema del Superadmin se aplica a todos los roles de la sede',async t=>{
  const {request,login}=await serverFixture(t);
  const superadmin=await login('Superadmin');
  const changed=await request('/preferences','PATCH',{theme:'ambar-fuego'},superadmin);
  assert.equal(changed.status,200);
  assert.equal((await changed.json()).theme,'ambar-fuego');
  for(const role of ['Usuario','Entrenador','Administrativo','Superadmin']) {
    const account=role==='Superadmin'?superadmin:await login(role);
    const preferences=await (await request('/preferences','GET',null,account)).json();
    assert.equal(preferences.theme,'ambar-fuego');
  }
});

test('prepara el servidor y la demo para desarrollo en la red local',()=>{
  const config=loadConfig({npm_lifecycle_event:'dev:api:lan'});
  assert.equal(config.development,true);
  assert.equal(config.lanDevelopment,true);
  assert.equal(config.demo,true);
  assert.equal(config.host,'0.0.0.0');
});

test('permite una demo aislada en un host HTTPS de producción',async()=>{
  const config=loadConfig({APP_DEMO:'1',NODE_ENV:'production',APP_ORIGIN:'https://demo.example',DATA_PATH:':memory:'});
  assert.equal(config.demo,true);
  assert.equal(config.dataPath,':memory:');
  const store=await createStore(config);
  assert.equal((await store.read()).demo,true);
  await store.close();
});

test('el QR personal identifica una cuenta App-Gym sin aceptar códigos ajenos',()=>{
  const code=memberQrValue(demoIds.Usuario);
  assert.equal(parseMemberQr(code),demoIds.Usuario);
  assert.equal(parseMemberQr(`https://example.invalid/${demoIds.Usuario}`),null);
  assert.equal(parseMemberQr('app-gym:user:not-a-uuid'),null);
  const members=[{id:demoIds.Usuario,name:'Lucía Martín'}];
  assert.equal(assignedMemberFromQr(code,members)?.name,'Lucía Martín');
  assert.equal(assignedMemberFromQr(memberQrValue(demoIds.Entrenador),members),null);
  assert.equal(assignedMemberFromQr('app-gym:user:not-a-uuid',members),undefined);
});

test('el control de acceso usa credenciales QR separadas, registra socios y ficha personal',async t=>{
  const {request,login}=await serverFixture(t);
  const admin=await login('Administrativo');
  const trainer=await login('Entrenador');
  const member=await login('Usuario');
  const credential=await (await request('/access/credential','GET',null,member)).json() as {value:string;id:string};
  assert.match(credential.value,/^app-gym:access:v1:/);
  const memberEntry=await request('/access/scan','POST',{value:credential.value,kind:'member_entry',idempotencyKey:'member-entry-test-1'},admin);
  assert.equal(memberEntry.status,201);
  assert.equal((await memberEntry.json()).person.role,'Usuario');
  const duplicate=await request('/access/scan','POST',{value:credential.value,kind:'member_entry',idempotencyKey:'member-entry-test-1'},admin);
  assert.equal(duplicate.status,200);
  const staffCredential=await (await request('/access/credential','GET',null,trainer)).json() as {value:string};
  const staffEntry=await request('/access/scan','POST',{value:staffCredential.value,kind:'staff_entry',idempotencyKey:'staff-entry-test-1'},admin);
  assert.equal(staffEntry.status,201);
  const staffExit=await request('/access/scan','POST',{value:staffCredential.value,kind:'staff_exit',idempotencyKey:'staff-exit-test-1'},admin);
  assert.equal(staffExit.status,201);
  const report=await (await request('/access/report','GET',null,admin)).json() as {events:{kind:string}[];attendance:{id:string;userId:string;entryAt:string;exitAt?:string}[]};
  assert.ok(report.events.some(item=>item.kind==='member_entry'));
  assert.ok(report.events.some(item=>item.kind==='staff_exit'));
  assert.ok(report.attendance.some(item=>item.userId===demoIds.Entrenador&&item.exitAt));
  const attendance=report.attendance.find(item=>item.userId===demoIds.Entrenador)!;
  const corrected=await request(`/access/attendance/${attendance.id}`,'PATCH',{entryAt:new Date(Date.now()-3_600_000).toISOString(),exitAt:new Date().toISOString(),reason:'Corrección de prueba'},admin);
  assert.equal(corrected.status,200);
  assert.equal((await corrected.json()).correctionReason,'Corrección de prueba');
  const rotated=await (await request('/access/credential/rotate','POST',{},member)).json() as {value:string};
  assert.notEqual(rotated.value,credential.value);
  assert.equal((await request('/access/scan','POST',{value:credential.value,kind:'member_entry'},admin)).status,404);
});

test('el control de acceso rechaza credenciales inválidas y limita el informe por sede',async t=>{
  const {request,login}=await serverFixture(t);
  const admin=await login('Administrativo');
  assert.equal((await request('/access/scan','POST',{value:'app-gym:access:v1:00000000-0000-4000-8000-000000000001.'+'x'.repeat(43),kind:'member_entry'},admin)).status,404);
  const superadmin=await login('Superadmin');
  assert.equal((await request('/access/report','GET',null,superadmin)).status,200);
  const member=await login('Usuario');
  assert.equal((await request('/access/report','GET',null,member)).status,403);
});

async function serverFixture(t, stripe?) {
  const path=await mkdtemp(join(tmpdir(),'app-gym-test-'));
  const config=loadConfig({APP_DEMO:'1',APP_ORIGIN:'http://127.0.0.1:4800',DATA_PATH:join(path,'state.sqlite'),MEDIA_PATH:join(path,'media'),
    ...(stripe?{STRIPE_SECRET_KEY:'sk_test_example',STRIPE_WEBHOOK_SECRET:'whsec_app_gym_fixture'}:{}),
  });
  const store=await createStore(config);
  const {app,work}=createApp(config,store,stripe);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base=`http://127.0.0.1:${server.address()!.port}/api/v1`;
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await store.close();
    await rm(path,{recursive:true,force:true});
  });
  const request=(endpoint,method='GET',body=null,cookie='',extra={})=>fetch(base+endpoint,{
    method,headers:{Origin:config.origin,...(cookie?{Cookie:cookie}:{}),...(body instanceof FormData||body===null?{}:{'Content-Type':'application/json'}),...extra},body:body===null||body instanceof FormData?body:JSON.stringify(body),
  });
  const login=async(role)=>{
    const response=await request('/auth/demo','POST',{role});
    assert.equal(response.status,200);
    return response.headers.getSetCookie().find(value=>/^gym_demo=[^;]/.test(value))!.split(';')[0];
  };
  return {request,login,store,work,config,hostOrigin:new URL(base).origin};
}

test('acepta el origen que coincide con el host público de la petición',async t=>{
  const {request,hostOrigin}=await serverFixture(t);
  const response=await request('/auth/demo','POST',{role:'Usuario'},'',{Origin:hostOrigin});
  assert.equal(response.status,200);
});

test('la sesión de demostración se puede validar desde otra instancia del servidor',async t=>{
  const {login,store,config}=await serverFixture(t);
  const cookie=await login('Usuario');
  const secondApp=createApp(config,store).app;
  const secondServer=secondApp.listen(0,'127.0.0.1');
  await once(secondServer,'listening');
  t.after(async()=>{
    secondServer.closeAllConnections();
    await new Promise(resolve=>secondServer.close(resolve));
  });
  const address=secondServer.address();
  assert.ok(address&&typeof address!=='string');
  const response=await fetch(`http://127.0.0.1:${address.port}/api/v1/session`,{headers:{Origin:config.origin,Cookie:cookie}});
  assert.equal(response.status,200);
  assert.equal((await response.json()).user.role,'Usuario');
});

test('mensajería privada admite texto, imagen y audio entre roles autorizados',async t=>{
  const {request,login}=await serverFixture(t);
  const admin=await login('Administrativo');
  const trainer=await login('Entrenador');
  const user=await login('Usuario');
  const superadmin=await login('Superadmin');
  const adminContacts=await (await request('/messages/contacts','GET',null,admin)).json();
  assert.ok(adminContacts.contacts.some((contact:{id:string})=>contact.id===demoIds.Usuario));
  assert.ok(adminContacts.contacts.some((contact:{id:string})=>contact.id===demoIds.Entrenador));
  assert.deepEqual(adminContacts.contacts.slice(0,2).map((contact:{role:string})=>contact.role),['Superadmin','Entrenador']);
  assert.ok(adminContacts.contacts.findIndex((contact:{role:string})=>contact.role==='Usuario')>0);
  const broadcast=await request('/messages','POST',{recipientIds:[demoIds.Usuario,'140c5c6e-0673-4f5c-bf4b-6920d3a8b506'],text:'Aviso para los usuarios.'},admin);
  assert.equal(broadcast.status,201);
  assert.equal((await broadcast.json()).messages.length,2);
  const superContacts=await (await request('/messages/contacts','GET',null,superadmin)).json();
  const allRoles=await request('/messages','POST',{recipientIds:superContacts.contacts.map((contact:{id:string})=>contact.id),text:'Aviso para todos los roles.'},superadmin);
  assert.equal(allRoles.status,201);
  assert.equal((await allRoles.json()).messages.length,superContacts.contacts.length);
  const sent=await request('/messages','POST',{recipientId:demoIds.Usuario,text:'Te escribo desde administración.'},admin);
  assert.equal(sent.status,201);
  const sentMessage=await sent.json() as {delivered:boolean;read:boolean};
  assert.equal(sentMessage.delivered,false);
  assert.equal(sentMessage.read,false);
  await request('/messages/contacts','GET',null,user);
  const deliveredConversation=await (await request(`/messages?with=${demoIds.Usuario}`,'GET',null,admin)).json();
  const deliveredMessage=deliveredConversation.messages.find((message:{text:string})=>message.text==='Te escribo desde administración.') as {delivered:boolean;read:boolean};
  assert.equal(deliveredMessage.delivered,true);
  assert.equal(deliveredMessage.read,false);
  for (const [recipientId,recipientSession] of [[demoIds.Administrativo,admin],[demoIds.Entrenador,trainer],[demoIds.Superadmin,superadmin]] as const) {
    assert.equal((await request('/messages','POST',{recipientId,text:`Respuesta del usuario para ${recipientId}.`},user)).status,201);
    const recipientContacts=await (await request('/messages/contacts','GET',null,recipientSession)).json();
    assert.equal(recipientContacts.contacts.find((contact:{id:string})=>contact.id===demoIds.Usuario).unread,1);
    assert.ok((await (await request('/dashboard','GET',null,recipientSession)).json()).messagesUnread>=1);
  }
  const unreadContacts=await (await request('/messages/contacts','GET',null,user)).json();
  assert.equal(unreadContacts.contacts.find((contact:{id:string})=>contact.id===demoIds.Administrativo).unread,2);
  assert.equal((await (await request('/dashboard','GET',null,user)).json()).messagesUnread,3);
  const conversation=await (await request(`/messages?with=${demoIds.Administrativo}`,'GET',null,user)).json();
  assert.ok(conversation.messages.some((message:{text:string})=>message.text==='Te escribo desde administración.'));
  assert.equal((await (await request('/dashboard','GET',null,user)).json()).messagesUnread,1);
  const imageForm=new FormData();
  imageForm.set('recipientId',demoIds.Usuario);
  imageForm.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'entrenamiento.webp');
  const imageResponse=await request('/messages/media','POST',imageForm,trainer);
  assert.equal(imageResponse.status,201);
  const imageMessage=await imageResponse.json();
  assert.equal(imageMessage.kind,'image');
  assert.equal((await request(imageMessage.mediaUrl.replace('/api/v1',''),'GET',null,user)).status,200);
  const audioForm=new FormData();
  audioForm.set('recipientId',demoIds.Usuario);
  audioForm.set('media',new Blob([Buffer.concat([Buffer.from('OggS'),Buffer.from('audio')])],{type:'audio/ogg'}),'nota.ogg');
  const audioResponse=await request('/messages/media','POST',audioForm,superadmin);
  assert.equal(audioResponse.status,201);
  const audioMessage=await audioResponse.json();
  assert.equal(audioMessage.kind,'audio');
  const audioDownload=await request(audioMessage.mediaUrl.replace('/api/v1',''),'GET',null,user);
  assert.equal(audioDownload.status,200);
  assert.match(audioDownload.headers.get('content-type')??'',/^audio\/ogg/);
  assert.equal((await request('/messages','POST',{recipientId:demoIds.Usuario,text:'No permitido'},user)).status,403);
});

test('reserva atómica, agenda, controles de cuenta, CSRF y hora de verano',async t=>{
  const {request,login,store}=await serverFixture(t);
  const socio=await login('Usuario');
  const trainer=await login('Entrenador');
  const admin=await login('Administrativo');
  const superadmin=await login('Superadmin');
  assert.equal((await request('/dashboard')).status,401);
  const avatarForm=new FormData();
  avatarForm.set('avatar',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'avatar.webp');
  const avatar=await request('/profile/avatar','POST',avatarForm,socio);
  assert.equal(avatar.status,200);
  const sessionAvatar=(await (await request('/session','GET',null,socio)).json()).user.avatarUrl;
  assert.match(sessionAvatar,/^\/api\/v1\/profile\/avatar\?userId=[0-9a-f-]{36}$/);
  assert.equal((await request('/profile/avatar','GET',null,socio)).status,200);
  assert.equal((await request('/profile/avatar','DELETE',null,socio)).status,204);
  assert.equal((await request('/profile/avatar','GET',null,socio)).status,404);
  const mediaSettings={contact:{phone:'+34 910 123 456',email:'centro@example.com',responsible:'Rafael Gómez',bankAccountNumber:'ES12 1234 5678 9012 3456 7890'},editorial:{heroTitle:'Entrena con intención.',heroText:'Una portada editable desde la sede.',trainingTitle:'Sala de fuerza',trainingText:'Equipamiento para progresar.',video:'/media/editorial/prueba.mp4',captions:'/media/editorial/prueba-es.vtt',transcript:'Vídeo de prueba.'}};
  const updatedSite=await request('/site','PATCH',mediaSettings,superadmin);
  assert.equal(updatedSite.status,200);
  assert.equal((await updatedSite.json()).contact.bankAccountNumber,'ES1212345678901234567890');
  assert.equal((await (await request('/dashboard','GET',null,superadmin)).json()).site.editorial.heroTitle,'Entrena con intención.');
  assert.equal((await (await request('/public')).json()).site.editorial.trainingText,'Equipamiento para progresar.');
  assert.equal((await (await request('/public')).json()).site.contact,undefined);
  assert.equal((await (await request('/dashboard','GET',null,admin)).json()).site.contact,undefined);
  assert.equal((await (await request('/dashboard','GET',null,superadmin)).json()).site.contact.responsible,'Rafael Gómez');
  const editorialForm=new FormData();
  editorialForm.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'logo.webp');
  const uploadedEditorial=await request('/site/editorial/logo','POST',editorialForm,superadmin);
  assert.equal(uploadedEditorial.status,200);
  const publicWithLogo=await (await request('/public')).json();
  assert.match(publicWithLogo.site.editorial.logo,/^\/api\/v1\/site\/editorial\/logo\?siteId=/);
  const editorialUrl=publicWithLogo.site.editorial.logo.replace('/api/v1','');
  assert.equal((await request(editorialUrl,'GET')).status,200);
  const customCardResponse=await request('/site/editorial-cards','POST',{title:'Ficha de prueba',text:'Contenido de prueba.',alt:'Imagen de prueba',photos:1},superadmin);
  assert.equal(customCardResponse.status,201);
  const customCard=await customCardResponse.json();
  const customCardForm=new FormData();
  customCardForm.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'custom-card.webp');
  const customCardUpload=await request(`/site/editorial-cards/${customCard.id}/media/0`,'POST',customCardForm,superadmin);
  assert.equal(customCardUpload.status,200);
  assert.equal((await request((await customCardUpload.clone().json()).url.replace('/api/v1',''),'GET')).status,200);
  const stackImageForm=new FormData();
  stackImageForm.set('media',new Blob([await readFile('public/media/gym-coaching.webp')],{type:'image/webp'}),'space-secondary.webp');
  assert.equal((await request('/site/editorial/spaceSecondary','POST',stackImageForm,superadmin)).status,200);
  const publicWithStackImage=await (await request('/public')).json();
  assert.match(publicWithStackImage.site.editorial.spaceSecondary,/^\/api\/v1\/site\/editorial\/spaceSecondary\?siteId=/);
  assert.equal((await request(publicWithStackImage.site.editorial.spaceSecondary.replace('/api/v1',''),'GET')).status,200);
  const videoForm=new FormData();
  videoForm.set('media',new Blob([await readFile('public/media/gym-demo.mp4')],{type:'video/mp4'}),'gym-tour.mp4');
  const uploadedVideo=await request('/site/editorial/video','POST',videoForm,superadmin);
  if(process.env.FFMPEG_PATH&&process.env.FFPROBE_PATH) {
    assert.equal(uploadedVideo.status,200);
    const publicWithVideo=await (await request('/public')).json();
    assert.match(publicWithVideo.site.editorial.video,/^\/api\/v1\/site\/editorial\/video\?siteId=/);
    const videoResponse=await request(publicWithVideo.site.editorial.video.replace('/api/v1',''),'GET');
    assert.equal(videoResponse.status,200);
    assert.equal(videoResponse.headers.get('content-type'),'video/mp4');
  } else assert.equal(uploadedVideo.status,503);
  const gifForm=new FormData();
  gifForm.set('media',new Blob([Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')],{type:'image/gif'}),'hero.gif');
  const uploadedGif=await request('/site/editorial/hero','POST',gifForm,superadmin);
  assert.equal(uploadedGif.status,200);
  const publicWithGif=await (await request('/public')).json();
  assert.match(publicWithGif.site.editorial.hero,/type=gif$/);
  const gifResponse=await request(publicWithGif.site.editorial.hero.replace('/api/v1',''),'GET');
  assert.equal(gifResponse.status,200);
  assert.equal(gifResponse.headers.get('content-type'),'image/gif');
  const unauthorizedEditorialForm=new FormData();
  unauthorizedEditorialForm.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'logo.webp');
  assert.equal((await request('/site/editorial/logo','POST',unauthorizedEditorialForm,admin)).status,403);
  assert.equal((await request('/site/editorial/logo','DELETE',null,superadmin)).status,204);
  assert.equal((await request(editorialUrl,'GET')).status,404);
  assert.equal((await request('/site/editorial/spaceSecondary','DELETE',null,superadmin)).status,204);
  if(process.env.FFMPEG_PATH&&process.env.FFPROBE_PATH) assert.equal((await request('/site/editorial/video','DELETE',null,superadmin)).status,204);
  assert.equal((await request('/site','PATCH',{editorial:{video:'https://example.invalid/video.mp4'}},superadmin)).status,422);
  assert.equal((await request('/slots','POST',{localStart:'2027-03-28T02:30',minutes:30},trainer)).status,422);
  // Mantén esta franja fuera de las 14 jornadas de demo sembradas para que
  // el caso pruebe la publicación y no dependa de la hora exacta del reloj.
  const publishedStart=new Date(Date.now()+30*24*60*60*1000).toISOString();
  const publishedEnd=new Date(Date.parse(publishedStart)+30*60*1000).toISOString();
  const published=await request('/slots','POST',{start:publishedStart,end:publishedEnd},trainer);
  assert.equal(published.status,201);
  assert.deepEqual((await published.json()).start,publishedStart);
  const {members,progress}=await (await request('/dashboard','GET',null,admin)).json();
  assert.ok(members.length>0);
  assert.deepEqual(progress,[]);
  const slots=await (await request(`/slots?trainerId=${demoIds.Entrenador}`,'GET',null,socio)).json();
  const slotId=slots[0].id;
  const slotWindow=(slot)=>({slotId:slot.id,start:slot.start,end:slot.end});
  const quarterStart=new Date(Date.parse(slots[0].start)+15*60*1000).toISOString();
  const quarterEnd=new Date(Date.parse(quarterStart)+30*60*1000).toISOString();
  assert.equal((await request('/bookings','POST',{slotId,start:quarterStart,end:quarterEnd},socio)).status,422);
  assert.equal((await request('/bookings','POST',slotWindow(slots[0]),socio,{Origin:'https://example.invalid'})).status,403);
  const responses=await Promise.all([request('/bookings','POST',slotWindow(slots[0]),socio),request('/bookings','POST',slotWindow(slots[0]),socio)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  const booked=await responses.find(r=>r.status===201)!.json();
  assert.equal(booked.status,'pending_trainer');
  const agenda=await (await request('/dashboard','GET',null,trainer)).json();
  assert.equal(agenda.bookings.find(item=>item.id===booked.id).memberName,'Lucía Martín');
  assert.equal(agenda.bookings.find(item=>item.id===booked.id).status,'pending_trainer');
  assert.equal(agenda.notices.find(item=>item.title==='Nueva solicitud de cita').bookingId,booked.id);
  const occupiedSlots=await (await request(`/slots?trainerId=${demoIds.Entrenador}`,'GET',null,socio)).json();
  assert.ok(occupiedSlots.some(slot=>slot.id===slotId&&slot.occupied.some(item=>item.status==='pending_trainer')));
  assert.equal((await request(`/bookings/${booked.id}/confirmation`,'PATCH',null,socio)).status,409);
  assert.equal((await request(`/bookings/${booked.id}/confirmation`,'PATCH',null,trainer)).status,200);
  assert.equal((await request(`/bookings/${booked.id}`,'DELETE',null,trainer)).status,403);
  const next=slots.find(slot=>slot.id!==slotId);
  assert.equal((await request(`/bookings/${booked.id}`,'PATCH',slotWindow(next),socio)).status,200);
  assert.equal((await request(`/bookings/${booked.id}`,'DELETE',null,socio)).status,204);
  const rejectionSlots=await (await request(`/slots?trainerId=${demoIds.Entrenador}`,'GET',null,socio)).json();
  const secondRequest=await (await request('/bookings','POST',slotWindow(rejectionSlots[0]),socio)).json();
  assert.equal((await request(`/bookings/${secondRequest.id}`,'DELETE',null,trainer)).status,204);
  const rejectedDashboard=await (await request('/dashboard','GET',null,socio)).json();
  assert.equal(rejectedDashboard.bookings.find(item=>item.id===secondRequest.id).status,'cancelled');
  assert.ok(rejectedDashboard.notices.some(item=>item.title==='Solicitud de cita rechazada'));
  assert.equal((await request('/roles','PATCH',{userId:demoIds.Entrenador,role:'Entrenador',enabled:false},superadmin)).status,204);
  assert.equal((await request('/dashboard','GET',null,trainer)).status,401);
  assert.equal((await store.read()).bookings.find(item=>item.id===booked.id)?.status,'cancelled');
  await request('/auth/logout','POST',null,socio);
  assert.equal((await request('/dashboard','GET',null,socio)).status,401);
});

test('propuesta de cita del entrenador requiere confirmación del socio',async t=>{
  const {request,login}=await serverFixture(t);
  const socio=await login('Usuario');
  const trainer=await login('Entrenador');
  const slots=await (await request(`/slots?trainerId=${demoIds.Entrenador}&memberId=${demoIds.Usuario}`,'GET',null,trainer)).json();
  assert.ok(slots.length>0);
  const slotId=slots[0].id;
  const proposalWindow={slotId,memberId:demoIds.Usuario,start:slots[0].start,end:new Date(Date.parse(slots[0].start)+30*60*1000).toISOString()};
  assert.equal((await request('/bookings/proposals','POST',proposalWindow,socio)).status,403);
  const response=await request('/bookings/proposals','POST',proposalWindow,trainer);
  assert.equal(response.status,201);
  const proposal=await response.json();
  assert.equal(proposal.status,'pending_member');
  const dashboard=await (await request('/dashboard','GET',null,socio)).json();
  assert.equal(dashboard.bookings.find(item=>item.id===proposal.id).status,'pending_member');
  assert.ok(dashboard.notices.some(item=>item.title==='Nueva propuesta de cita'));
  assert.equal(dashboard.notices.find(item=>item.title==='Nueva propuesta de cita').bookingId,proposal.id);
  assert.equal((await request(`/bookings/${proposal.id}/confirmation`,'PATCH',null,trainer)).status,409);
  const confirmation=await request(`/bookings/${proposal.id}/confirmation`,'PATCH',null,socio);
  assert.equal(confirmation.status,200);
  assert.equal((await confirmation.json()).status,'confirmed');
});

test('la agenda global del superadmin muestra apertura y personal por franja',async t=>{
  const {request,login}=await serverFixture(t);
  const superadmin=await login('Superadmin');
  const socio=await login('Usuario');
  const response=await request('/agenda?date=2027-01-04','GET',null,superadmin);
  assert.equal(response.status,200);
  const agenda=await response.json();
  assert.deepEqual(agenda.opening,[{start:'06:30',end:'22:00'}]);
  assert.deepEqual(agenda.timeline,[{start:'00:00',end:'06:30',status:'closed'},{start:'06:30',end:'22:00',status:'available'},{start:'22:00',end:'24:00',status:'closed'}]);
  assert.deepEqual(agenda.trainers.find((item:{name:string})=>item.name==='Marcos Vega').ranges,[{start:'06:30',end:'14:30'}]);
  assert.deepEqual(agenda.administrators.find((item:{name:string})=>item.name==='Elena Ruiz').ranges,[{start:'08:00',end:'16:00'}]);
  assert.equal(agenda.administrators[0].siteName,'App-Gym · Madrid');
  assert.equal((await request('/agenda?date=2027-01-04','GET',null,socio)).status,403);
});

test('entrenamiento versionado, raciones, horario, exportación y retirada de consentimiento',async t=>{
  const {request,login}=await serverFixture(t);
  const socio=await login('Usuario');
  const coach=await login('Entrenador');
  const input={memberId:demoIds.Usuario,title:'Sesión de prueba',level:'Inicial',objective:'Técnica',days:3,items:[{name:'Sentadilla a banco',sets:2,reps:8,rest:60,instructions:'Mantén una postura estable.',alternative:'Usa un banco más alto.'}]};
  const first=await (await request('/routines','POST',input,coach)).json();
  const second=await (await request('/routines','POST',input,coach)).json();
  assert.equal(first.version,1);assert.equal(first.days,3);assert.equal(second.version,2);
  assert.equal((await request('/training','POST',{routineId:first.id,sets:[{itemId:first.items[0].id,reps:8,load:7,duration:20}]},socio)).status,201);
  const {recipes,meals,sessions}=await (await request('/dashboard','GET',null,socio)).json();
  assert.equal(sessions[0].routineTitle,'Sesión de prueba');
  assert.equal(sessions[0].sets[0].itemName,'Sentadilla a banco');
  assert.ok(recipes[0].stepsMedia[0]);
  assert.equal(recipes[0].kcal,313);
  assert.equal((await request(`/meals/${meals[0].id}`,'PATCH',{time:'13:15'},socio)).status,200);
  const progressResponse=await request('/progress','POST',{weight:72.4,waist:82.5,height:176},socio);
  assert.equal(progressResponse.status,201);
  const progressItem=await progressResponse.json();
  assert.equal(progressItem.height,176);
  const correctedProgress=await request(`/progress/${progressItem.id}`,'PATCH',{height:177},socio);
  assert.equal(correctedProgress.status,200);
  assert.equal((await correctedProgress.json()).height,177);
  assert.equal((await request('/progress','POST',{height:301},socio)).status,422);
  const exported=await (await request('/privacy/export','GET',null,socio)).json();
  assert.equal(exported.account.id,demoIds.Usuario);
  assert.equal(exported.training[0].routineId,first.id);
  assert.ok(exported.meals.some(meal=>meal.time==='13:15'));
  assert.ok(exported.progress.some(item=>item.weight===72.4));
  assert.ok(exported.progress.some(item=>item.height===177));
  await request('/preferences','PATCH',{progress:false},socio);
  assert.equal((await request('/progress','POST',{weight:70},socio)).status,403);
  assert.deepEqual((await (await request('/privacy/export','GET',null,socio)).json()).progress,[]);
});

test('historias, firma temporal, rechazo de archivo y eliminación física al vencer',async t=>{
  const {request,login,store,work,config}=await serverFixture(t);
  const socio=await login('Usuario');
  const coach=await login('Entrenador');
  const invalid=new FormData();
  invalid.set('media',new Blob(['archivo inválido'],{type:'image/png'}),'incorrecto.png');
  assert.equal((await request('/stories','POST',invalid,socio)).status,422);
  const webm=new FormData();
  webm.set('media',new Blob([Buffer.from('1a45dfa3','hex')],{type:'video/webm'}),'historia.webm');
  assert.equal((await request('/stories','POST',webm,socio)).status,422);
  const form=new FormData();
  form.set('caption','Entrenamiento');
  form.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'demo.webp');
  const published=await request('/stories','POST',form,socio);
  assert.equal(published.status,201);
  const {id}=await published.json();
  const gifForm=new FormData();
  gifForm.set('media',new Blob([Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')],{type:'image/gif'}),'historia.gif');
  const gifPublished=await request('/stories','POST',gifForm,socio);
  assert.equal(gifPublished.status,201);
  const {id:gifId}=await gifPublished.json();
  const videoForm=new FormData();
  videoForm.set('media',new Blob([await readFile('public/media/gym-demo.mp4')],{type:'video/mp4'}),'historia.mp4');
  const videoPublished=await request('/stories','POST',videoForm,socio);
  assert.equal(videoPublished.status,201);
  const {id:videoId}=await videoPublished.json();
  const savedVideo=await store.read().then(state=>state.stories.find(story=>story.id===videoId)!);
  await stat(join(config.mediaPath,savedVideo.objectPath));
  const videoAccess=await (await request(`/stories/${videoId}/access`,'GET',null,socio)).json();
  assert.equal((await request(videoAccess.url.replace('/api/v1',''),'GET',null,socio)).status,200);
  const movForm=new FormData();
  movForm.set('media',new Blob([await readFile('public/media/gym-demo.mp4')],{type:'video/quicktime'}),'historia.mov');
  const movPublished=await request('/stories','POST',movForm,socio);
  assert.equal(movPublished.status,201);
  const {id:movId}=await movPublished.json();
  const textPublished=await request('/stories/text','POST',{text:'Hoy entrenamos juntos'},socio);
  assert.equal(textPublished.status,201);
  const {id:textId}=await textPublished.json();
  const storyDashboard=await (await request('/dashboard','GET',null,socio)).json();
  for(const storyId of [id,gifId,videoId,movId,textId]) {
    const story=storyDashboard.stories.find((item:{id:string})=>item.id===storyId)!;
    assert.ok(Date.parse(story.expiresAt)-Date.parse(story.at)>=24*60*60_000);
    assert.ok(Date.parse(story.expiresAt)-Date.parse(story.at)<24*60*60_000+1000);
  }
  const textStory=storyDashboard.stories.find((item:{id:string})=>item.id===textId)!;
  assert.equal(textStory.kind,'text');
  assert.equal(textStory.mediaUrl,undefined);
  assert.equal((await request(`/stories/${textId}/access`,'GET',null,socio)).status,404);
  assert.equal((await request(`/stories/${gifId}/access`,'GET',null,socio)).status,200);
  assert.equal((await request(`/stories/${videoId}/access`,'GET',null,socio)).status,200);
  assert.equal((await request(`/stories/${id}/report`,'POST',{reason:'Contenido inapropiado'},coach)).status,204);
  for(const role of ['Entrenador','Administrativo','Superadmin']) {
    const account=await login(role);
    const staffStory=new FormData();
    staffStory.set('caption',`Historia de ${role}`);
    staffStory.set('media',new Blob([await readFile('public/media/gym-training.webp')],{type:'image/webp'}),'demo.webp');
    const response=await request('/stories','POST',staffStory,account);
    assert.equal(response.status,201);
    const created=await response.json();
    const dashboard=await (await request('/dashboard','GET',null,account)).json();
    assert.ok(dashboard.stories.some(story=>story.id===created.id&&story.authorId));
    assert.ok(dashboard.stories.some(story=>story.id===id));
  }
  const alternateSite='4e8d1d19-7bf4-453d-9a9d-bc182e2453ce';
  await store.mutate(state=>{
    state.sites.push({...state.sites[0],id:alternateSite,name:'Otra sede'});
    state.users.find(user=>user.id===demoIds.Administrativo)!.siteId=alternateSite;
  });
  const alternate=await login('Administrativo');
  assert.equal((await request(`/stories/${id}/access`,'GET',null,alternate)).status,404);
  const access=await (await request(`/stories/${id}/access`,'GET',null,coach)).json();
  const link=access.url.replace(/^\/api\/v1/,'');
  assert.equal((await request(link,'GET',null,socio)).status,404);
  assert.equal((await request(link,'GET',null,coach)).status,200);
  const moderator=await login('Superadmin');
  const reportDashboard=await (await request('/dashboard','GET',null,moderator)).json();
  const report=reportDashboard.reports.find((item:{storyId:string})=>item.storyId===id);
  assert.equal(report.status,'open');
  assert.equal((await request(`/reports/${report.id}`,'PATCH',{status:'resolved'},moderator)).status,200);
  assert.equal((await (await request('/dashboard','GET',null,moderator)).json()).reports.find((item:{id:string})=>item.id===report.id).status,'resolved');
  const old=await store.mutate(state=>{
    const item=state.stories.find(story=>story.id===id)!;
    item.expiresAt=new Date(Date.now()-1000).toISOString();
    state.jobs.find(job=>job.key===`story-expire:${id}`)!.due=Date.now()-1;
    return item;
  });
  assert.equal((await request(link,'GET',null,coach)).status,404);
  await work();
  await assert.rejects(stat(join(config.mediaPath,old.objectPath)),{code:'ENOENT'});
});

test('Stripe local, firma y dos entregas de un evento generan un cobro y un aviso',async t=>{
  const checkout='cs_test_appgym';
  const client='cus_appgym';
  const fake=createServer((req,res)=>{
    assert.match(req.url??'',new RegExp(`/v1/checkout/sessions/${checkout}`));
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({id:checkout,mode:'payment',customer:client,amount_total:1200,currency:'eur',created:Math.floor(Date.now()/1000),payment_status:'paid',payment_intent:{id:'pi_appgym',latest_charge:{amount_refunded:0}} ,metadata:{userId:demoIds.Usuario,siteId:primarySiteId,planId:'678e0a57-66b2-4c12-8d26-aa84e33950fc'}}));
  }).listen(0,'127.0.0.1');
  await once(fake,'listening');
  t.after(()=>{fake.closeAllConnections();fake.close();});
  const stripe=new Stripe('sk_test_example',{host:'127.0.0.1',port:fake.address()!.port,protocol:'http',maxNetworkRetries:0});
  const {request,store,work}=await serverFixture(t,stripe);
  await store.mutate(state=>{state.stripeCustomers.push({id:client,userId:demoIds.Usuario,siteId:primarySiteId});});
  const event={id:'evt_appgym_1',type:'checkout.session.completed',livemode:false,data:{object:{id:checkout}}};
  assert.equal((await request('/stripe/webhook','POST',event)).status,400);
  const signature=stripe.webhooks.generateTestHeaderString({payload:JSON.stringify(event),secret:'whsec_app_gym_fixture'});
  for(let n=0;n<2;n++) assert.equal((await request('/stripe/webhook','POST',event,'',{'Stripe-Signature':signature})).status,200);
  assert.equal((await store.read()).memberships.length,0);
  assert.equal((await work()).failures,0);
  await work();
  const state=await store.read();
  assert.equal(state.payments.length,1);
  assert.equal(state.notices.filter(entry=>entry.title==='Pago confirmado').length,1);
  assert.equal(state.memberships[0].status,'active');
});

test('MySQL o MariaDB, proyección e invalidación externa del rol', {skip:!process.env.APP_GYM_TEST_MYSQL},async()=>{
  const mysqlUrl=process.env.APP_GYM_TEST_MYSQL!;
  const store=await createStore({mysqlUrl,dataPath:':memory:',demo:true});
  const db=await mysql.createConnection(mysqlUrl);
  try {
    assert.equal((await store.read()).users.find(user=>user.id===demoIds.Entrenador)?.enabled,true);
    await db.execute("UPDATE gym_users SET status='suspended' WHERE user_id=?",[demoIds.Entrenador]);
    assert.equal((await store.read()).users.find(user=>user.id===demoIds.Entrenador)?.enabled,false);
    await db.execute("UPDATE gym_users SET status='active' WHERE user_id=?",[demoIds.Entrenador]);
    assert.equal((await store.read()).users.find(user=>user.id===demoIds.Entrenador)?.enabled,true);
    await store.mutate(state=>{
      if(!state.payments.some(item=>item.id==='cs_test_normalized')) {
        const at=new Date().toISOString();
        state.payments.push({id:'cs_test_normalized',userId:demoIds.Usuario,siteId:primarySiteId,status:'paid',amount:1200,currency:'EUR',at,providerIntent:'pi_normalized'});
        state.stripeEvents.evt_normalized={type:'checkout.session.completed',at};
      }
    });
    const [rows]=await db.execute("SELECT status,amount_minor FROM payments WHERE provider_payment_id=?",['cs_test_normalized']);
    const [events]=await db.execute("SELECT event_type FROM stripe_events WHERE provider_event_id=?",['evt_normalized']);
    assert.deepEqual(rows,[{status:'succeeded',amount_minor:1200}]);
    assert.deepEqual(events,[{event_type:'checkout.session.completed'}]);
  } finally {await db.end();await store.close();}
});

test('biblioteca Fitness, cálculos, permisos, asignación y snapshot histórico',async t=>{
  const {request,login,store}=await serverFixture(t);
  const trainer=await login('Entrenador');
  const socio=await login('Usuario');
  const libraryResponse=await request('/fitness/library?muscleGroup=cuerpo-completo&level=Principiante&goal=ganar%20fuerza&pageSize=10', 'GET', null, trainer);
  assert.equal(libraryResponse.status,200);
  const library=await libraryResponse.json() as {items:{id:string}[];pagination:{total:number};counts:{groups:number;exercises:number;workoutTemplates:number;recipes:number;variants:number};catalogs:{equipment:string[]}};
  assert.equal(library.pagination.total,3);
  assert.deepEqual(library.counts,{groups:10,exercises:30,workoutTemplates:24,nutritionBundles:6,recipes:375,media:31,variants:960});
  assert.equal(library.catalogs.equipment.filter(value=>value==='mancuernas').length,1);
  assert.equal(library.catalogs.equipment.some(value=>value==='mancuerna'||value==='mancuernas ligeras'),false);
  const detailResponse=await request(`/fitness/library/${library.items[0].id}`,'GET',null,trainer);
  assert.equal(detailResponse.status,200);
  const detail=await detailResponse.json() as {workout:{items:unknown[]};nutrition:unknown;recipes:unknown[];media:{id:string}[];sources:unknown[]};
  assert.ok(detail.workout.items.length>0);
  assert.ok(detail.nutrition);
  assert.ok(detail.recipes.length>0);
  assert.ok(detail.media.length>0);
  assert.ok(detail.sources.length>0);
  const nutritionResponse=await request('/fitness/nutrition','GET',null,socio);
  assert.equal(nutritionResponse.status,200);
  const nutrition=await nutritionResponse.json() as {categories:{id:string;count:number}[];bundles:{id:string}[];recipes:unknown[];beverages:{nameEs:string;bundleId:string;bundleNameEs:string;ingredientsEs:string[];preparationEs:string}[];source:string};
  assert.equal(nutrition.source,'local-fallback');
  assert.deepEqual(nutrition.categories.map(item=>item.id),['calorias','recetas','bebidas','energeticos','complementos']);
  assert.equal(nutrition.bundles.length,6);
  assert.equal(nutrition.recipes.length,375);
  assert.equal(nutrition.beverages.length,30);
  assert.equal(nutrition.categories.find(item=>item.id==='bebidas')?.count,30);
  assert.ok(nutrition.beverages.every(item=>item.ingredientsEs.length>0&&item.preparationEs.length>0));
  assert.deepEqual(nutrition.bundles.map(bundle=>nutrition.beverages.filter(item=>item.bundleId===bundle.id).length),[5,5,5,5,5,5]);
  for(const role of ['Usuario','Entrenador','Administrativo','Superadmin'] as const) {
    const roleSession=await login(role);
    assert.equal((await request('/fitness/library','GET',null,roleSession)).status,200);
    assert.equal((await request('/fitness/nutrition','GET',null,roleSession)).status,200);
  }
  const importedRoutine=await request('/routines','POST',{memberId:'140c5c6e-0673-4f5c-bf4b-6920d3a8b501',title:'Rutina Fitness importada',level:'Inicial',objective:'ganar fuerza',days:3,fitnessBundleId:library.items[0].id,items:[{name:'Sentadilla a banco',sets:3,reps:10,rest:60,instructions:'Mantén el control.',alternative:'Usa un banco más alto.',fitnessMediaId:'media-exercise-sentadilla-banco'}]},trainer);
  assert.equal(importedRoutine.status,201);
  const imported=await importedRoutine.json() as {fitnessBundleId?:string;items:{fitnessMediaId?:string}[]};
  assert.equal(imported.fitnessBundleId,library.items[0].id);
  assert.equal(imported.items[0].fitnessMediaId,'media-exercise-sentadilla-banco');
  const recommendations=await (await request('/fitness/recommendations?goal=ganar%20fuerza&level=Principiante','GET',null,trainer)).json() as {results:unknown[]};
  assert.equal(recommendations.results.length,3);
  const first=library.items[0].id;
  const kcalA=await (await request('/fitness/recalculate','POST',{kind:'session',bundleId:first,weightKg:70,durationMin:30},trainer)).json() as {kcalMin:number;kcalMax:number};
  const kcalB=await (await request('/fitness/recalculate','POST',{kind:'session',bundleId:first,weightKg:80,durationMin:60},trainer)).json() as {kcalMin:number;kcalMax:number};
  assert.ok(kcalB.kcalMin>kcalA.kcalMin*2);
  const daily=await (await request('/fitness/recalculate','POST',{kind:'daily',weightKg:70,age:35,sex:'female',heightCm:168,activity:'active',goal:'mantener'},socio)).json() as {status:string;equation:string;maintenanceKcal:number};
  assert.equal(daily.status,'personalizada');
  assert.equal(daily.equation,'Mifflin-St Jeor');
  assert.ok(daily.maintenanceKcal>0);
  const missingDaily=await (await request('/fitness/recalculate','POST',{kind:'daily',weightKg:70},socio)).json() as {status:string};
  assert.equal(missingDaily.status,'requiere_datos_para_personalizar');
  assert.equal((await request('/fitness/export?format=json','GET',null,socio)).status,403);
  const exported=await (await request('/fitness/export?format=csv','GET',null,trainer)).text();
  assert.match(exported,/matriz/);
  assert.doesNotMatch(exported,/Lucía|Marcos|140c5c6e/);
  const dashboard=await (await request('/dashboard','GET',null,trainer)).json() as {bookings:{id:string;memberId:string}[]};
  const booking=dashboard.bookings.find(item=>item.memberId=== '140c5c6e-0673-4f5c-bf4b-6920d3a8b501');
  const assignment=await (await request('/fitness/assignments','POST',{memberId:'140c5c6e-0673-4f5c-bf4b-6920d3a8b501',bundleId:first,...(booking?{appointmentId:booking.id}:{}),startsOn:'2026-12-11'},trainer)).json() as {id:string;workoutVersionSnapshot:string};
  assert.ok(assignment.id);
  const memberAssignments=await (await request('/fitness/assignments','GET',null,socio)).json() as {items:{id:string;workoutVersionSnapshot?:string}[]};
  assert.ok(memberAssignments.items.some(item=>item.id===assignment.id));
  assert.equal(memberAssignments.items.find(item=>item.id===assignment.id)?.workoutVersionSnapshot,undefined);
  assert.ok((await store.read()).notices.filter(item=>item.key===`fitness-assignment:${assignment.id}`).length===1);
  assert.equal((await request(`/fitness/assignments/${assignment.id}/status`,'PATCH',{status:'in_progress'},trainer)).status,200);
  const stored=await store.read();
  assert.equal(stored.fitnessAssignments.find(item=>item.id===assignment.id)?.status,'in_progress');
  assert.match(assignment.workoutVersionSnapshot,/workoutTemplateId|template/);
});
