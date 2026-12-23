import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const base = '/api/v1';
const roles = ['Usuario', 'Entrenador', 'Administrativo', 'Superadmin'] as const;
const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function login(page: Page, role: typeof roles[number]) {
  await page.goto('/acceso');
  await page.getByRole('button', { name: role, exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  const session = await page.request.get(`${base}/session`);
  expect(session.ok()).toBe(true);
  expect((await session.json()).user.role).toBe(role);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('portada, acceso y comprobaciones automáticas WCAG', async ({ page, browserName }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Entrena a\s*tu ritmo/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Historias de la sede' })).toBeVisible();
  const storiesCard = page.locator('.landing-stories .panel--interactive');
  await expect(storiesCard).toBeVisible();
  await expect(storiesCard).toHaveAttribute('role', 'link');
  await expect(page.getByRole('link', { name: 'Accede para ver las historias' })).toHaveCount(0);
  await expect(page.locator('.story-orbit')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cuotas del gimnasio.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Horario', exact: true })).toBeVisible();

  expect((await new AxeBuilder({ page }).withTags(wcag).setLegacyMode(browserName==='firefox').analyze()).violations).toEqual([]);

  await page.getByRole('link', { name: 'Mi cuenta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accede a tu cuenta' })).toBeVisible();
  await page.goto('/acceso');
  await expect(page.getByRole('textbox', { name: 'Correo electrónico' })).toHaveValue('');
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('');
  for (const role of roles) await expect(page.getByRole('button', { name: role, exact: true })).toBeVisible();
});

test('mantiene los medios públicos en móvil aunque la sede no tenga editorial configurada', async ({ page }) => {
  await page.route('**/api/v1/public', async route => {
    const response = await route.fetch();
    const body = await response.json();
    delete body.site.editorial;
    body.demo = false;
    await route.fulfill({ response, body: JSON.stringify(body) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const overviewImage = page.locator('.public-overview-media').first();
  await expect(page.locator('.landing-story-example img')).toHaveAttribute('src', '/media/gym-coaching.webp');
  await expect(page.locator('.public-overview-media')).toHaveCount(3);
  await expect(overviewImage).toHaveAttribute('src', '/media/gym-training.webp');
  await expect.poll(() => overviewImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.public-photo-stack-image').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const image = document.querySelector<HTMLElement>('.public-photo-stack-image');
    return document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      && Boolean(image && image.getBoundingClientRect().right <= document.documentElement.clientWidth + 1);
  })).toBe(true);
});

test('no muestra un botón flotante para volver arriba', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'auto' }));
  const scrollTop = page.getByRole('button', { name: 'Volver arriba' });
  await expect(scrollTop).toHaveCount(0);

  await login(page, 'Usuario');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/biblioteca-nutricion');
  await expect(page.getByRole('heading', { name: 'Nutrición Fitness' }).first()).toBeVisible();
  const dashboardMain = page.locator('.dashboard-main');
  /* La cabecera de la sección se pinta antes de que el catálogo responda:
     esperamos a que el panel desborde de verdad para comprobar la navegación. */
  await expect.poll(() => dashboardMain.evaluate(element => element.scrollHeight > element.clientHeight + 10)).toBe(true);
  await dashboardMain.evaluate(element => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event('scroll'));
  });
  await expect(scrollTop).toHaveCount(0);
});

test('coloca el selector y las flechas en las filas de recetas', async ({ page }) => {
  await login(page, 'Usuario');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/biblioteca-nutricion');
  await expect(page.getByRole('heading', { name: 'Nutrición Fitness' }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Recetas' }).click();
  await expect(page.locator('.fitness-recipe-picker')).toHaveCount(0);
  const firstRow = page.locator('.fitness-recipe-horizontal-row').first();
  await expect(firstRow).toBeVisible();
  const next = page.getByRole('button', { name: 'Mostrar más recetas de Desayunos' });
  await expect(next).toBeVisible();
  await next.click();
  await expect.poll(() => firstRow.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
});

test('Superadmin puede crear editar y eliminar fichas nutricionales', async ({ page, browserName }) => {
  await login(page, 'Superadmin');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/app/biblioteca-nutricion');
  await expect(page.getByRole('heading', { name: 'Fichas personalizadas' })).toBeVisible();
  const complementos = page.locator('.fitness-nutrition-custom-group').filter({ has: page.getByRole('heading', { name: 'Complementos', exact: true }) });
  const cardsBefore = await complementos.locator('.fitness-nutrition-custom-card').count();
  await complementos.getByRole('button', { name: 'Crear ficha' }).click();
  const card = complementos.locator('.fitness-nutrition-custom-card').nth(cardsBefore);
  await expect(card).toBeVisible();
  if (browserName !== 'webkit') {
    for (let slot = 0; slot < 3; slot++) {
      await card.locator('input[type="file"]').nth(slot).setInputFiles('public/media/gym-training.webp');
      await expect(page.getByText('Imagen actualizada.')).toBeVisible();
      await expect(card.locator('img')).toHaveCount(slot + 1);
    }
  }
  await card.getByRole('button', { name: 'Editar' }).click();
  await card.getByLabel('Etiqueta').fill('Oferta');
  await card.getByLabel('Título').fill('Ficha de complemento de prueba');
  await card.getByLabel('Precio (EUR)').fill('19.90');
  await card.getByRole('button', { name: 'Guardar' }).click();
  await expect(card.getByRole('heading', { name: 'Ficha de complemento de prueba' })).toBeVisible();
  await expect(card.getByText('19,90 €')).toBeVisible();
  await card.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(card).toHaveCount(0);
});

test('el dashboard cubre el alto completo en escritorio', async ({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await login(page,'Usuario');
  await page.goto('/app');
  const viewportHeight=await page.evaluate(()=>window.innerHeight);
  const dashboardHeight=await page.locator('.dashboard').evaluate(element=>element.getBoundingClientRect().height);
  const mainBottom=await page.locator('.dashboard-main').evaluate(element=>element.getBoundingClientRect().bottom);
  expect(dashboardHeight).toBeGreaterThanOrEqual(viewportHeight);
  expect(mainBottom).toBeGreaterThanOrEqual(viewportHeight);
});

test('auditoría automatizada de accesibilidad del acceso', async ({page,browserName})=>{
  test.skip(browserName==='firefox','El motor Firefox distribuido por Playwright en Windows cierra la página al ejecutar axe en /acceso.');
  await page.goto('/acceso');
  await expect(page.getByRole('button',{name:'Usuario',exact:true})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(wcag).analyze()).violations).toEqual([]);
});

test('abre siempre el inicio al entrar en una sesión', async ({page})=>{
  await page.goto('/acceso?destino=%2Fapp%2Favisos');
  await page.getByRole('button',{name:'Superadmin',exact:true}).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.getByRole('heading',{name:/Hola, Álex\./})).toBeVisible();

  await page.goto('/app/avisos');
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.getByRole('heading',{name:/Hola, Álex\./})).toBeVisible();
});

test('el acceso inicial móvil cabe en la pantalla sin scroll', async ({page})=>{
  await page.setViewportSize({width:290,height:643});
  await page.goto('/acceso');
  await expect(page.getByRole('heading',{name:'Accede a tu cuenta',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Acceso de demostración',exact:true})).toBeVisible();
  expect(await page.locator('.access-page').evaluate(element=>getComputedStyle(element).overflow)).toBe('hidden');
  expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeLessThanOrEqual(await page.evaluate(()=>document.documentElement.clientHeight));
});

test('el registro no solicita medidas personales', async ({page})=>{
  await page.goto('/acceso');
  await page.getByRole('button',{name:'Crear una cuenta',exact:true}).click();
  await expect(page.getByLabel('Peso (kg)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Cintura (cm)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Altura (cm)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel(/Acepto registrar estas medidas/)).toHaveCount(0);
  const password=page.getByLabel('Contraseña',{exact:true});
  await expect(password).toHaveAttribute('type','password');
  await page.getByRole('button',{name:'Mostrar contraseña',exact:true}).click();
  await expect(password).toHaveAttribute('type','text');
  await expect(page.getByRole('button',{name:'Ocultar contraseña',exact:true})).toBeVisible();
  await login(page,'Usuario');
  await page.goto('/app/progreso');
  await expect(page.getByRole('heading',{name:'Actividad por días'})).toBeVisible();
  await expect(page.locator('.progress-activity-plot svg')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Evolución de medidas'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Evolución del peso'})).toBeVisible();
  await expect(page.locator('.progress-measurement-chart svg')).toHaveCount(2);
  await expect(page.locator('.progress-delete-button').first()).toHaveCSS('border-top-color','rgba(255, 141, 112, 0.667)');
  expect(await page.locator('.dashboard').evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(await page.evaluate(() => window.innerHeight));
  const heightEditor=page.getByRole('button',{name:/altura/i}).first();
  await expect(heightEditor).toBeVisible();
  await heightEditor.click();
  await expect(page.getByLabel('Altura (cm)',{exact:true})).toBeVisible();
});

test('mantiene la alerta mientras quedan avisos sin leer', async ({page})=>{
  await login(page,'Usuario');
  await page.setViewportSize({width:401,height:755});
  await page.goto('/app');
  await page.getByRole('navigation',{name:'Navegación rápida'}).getByRole('button',{name:'Más',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Más opciones'}).locator('a.nav-link--alert')).toBeVisible();
  await page.goto('/app/avisos');
  const unreadIcons=page.locator('.list-icon--unread');
  const menuAlert=page.locator('.sidebar nav a.nav-link--alert');
  expect(await unreadIcons.count()).toBeGreaterThan(1);
  await expect(menuAlert).toHaveCount(1);
  await expect(menuAlert).toHaveClass(/nav-link--alert/);
  await expect(page.locator('.notice-bell--alert')).toBeVisible();
  await expect(page.locator('.panel-heading .notice-card-icon--appointment')).toBeVisible();
  await page.getByRole('button',{name:'Marcar como leído',exact:true}).first().click();
  await expect(page.getByRole('status').filter({hasText:'Aviso marcado como leído.'})).toBeVisible();
  await expect(page.locator('.notice-bell--alert')).toBeVisible();
  await expect(page.locator('.list-icon--unread')).toHaveCount(1);
  await page.getByRole('button',{name:'Marcar como leído',exact:true}).first().click();
  await expect(menuAlert).toHaveCount(0);
});

test('cambia el botón de demostración al reproducir', async ({page})=>{
  await login(page,'Usuario');
  await page.goto('/app/rutina');
  const play=page.getByRole('button',{name:'Reproducir demostración',exact:true}).first();
  await expect(play).toBeVisible();
  await play.click();
  const playing=page.getByRole('button',{name:'Reproduciendo',exact:true}).first();
  await expect(playing).toHaveClass(/button--playing/);
  await expect(playing).toHaveAttribute('aria-pressed','true');
  expect(await playing.evaluate(element => { const style=getComputedStyle(element); return [style.borderTopColor,style.backgroundColor,style.color]; })).toEqual(['rgb(237, 249, 240)','rgb(168, 199, 187)','rgb(40, 82, 71)']);
  await playing.click();
  await expect(page.getByRole('button',{name:'Reproducir demostración',exact:true}).first()).toBeVisible();
});

test('mantiene el contraste de los botones outline al pasar el puntero', async ({page})=>{
  await login(page,'Entrenador');
  await page.goto('/app/agenda');
  const scan=page.getByRole('button',{name:'Escanear código QR',exact:true});
  await expect(scan).toBeVisible();
  await scan.hover();
  expect(await scan.evaluate(element=>{const style=getComputedStyle(element);return [style.backgroundImage,style.color];})).toEqual(['linear-gradient(145deg, rgb(44, 104, 83), rgb(18, 49, 38))','rgb(240, 255, 242)']);
});

test('despliega los socios asignados ordenados', async ({page})=>{
  await login(page,'Entrenador');
  await page.goto('/app/socios');
  const toggle=page.getByRole('button',{name:'Mostrar socios asignados',exact:true});
  const list=page.locator('#assigned-members-list');
  await expect(toggle).toBeVisible();
  await expect(list).toBeHidden();
  await toggle.click();
  await expect(page.getByRole('button',{name:'Ocultar socios asignados',exact:true})).toBeVisible();
  await expect(list).toBeVisible();
  const names=await list.locator('.list-main strong').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  expect(names).toEqual([...names].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})||a.localeCompare(b)));
  await page.getByRole('button',{name:'Ocultar socios asignados',exact:true}).click();
  await expect(list).toBeHidden();
});

test('despliega los socios activos para el Administrador', async ({page})=>{
  await login(page,'Administrativo');
  await page.goto('/app/socios');
  const toggle=page.getByRole('button',{name:'Mostrar socios asignados',exact:true});
  const list=page.locator('#assigned-members-list');
  await expect(page.getByRole('heading',{name:'Socios activos de la sede',exact:true})).toBeVisible();
  await expect(toggle).toBeVisible();
  await expect(list).toBeHidden();
  await toggle.click();
  await expect(list).toBeVisible();
  const names=await list.locator('.list-main strong').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  expect(names).toEqual([...names].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})||a.localeCompare(b)));
});

test('despliega los socios activos para Superadmin', async ({page})=>{
  await login(page,'Superadmin');
  await page.goto('/app/socios');
  const toggle=page.getByRole('button',{name:'Mostrar socios asignados',exact:true});
  const list=page.locator('#assigned-members-list');
  await expect(page.getByRole('heading',{name:'Socios activos de la sede',exact:true})).toBeVisible();
  await expect(toggle).toBeVisible();
  await expect(list).toBeHidden();
  await toggle.click();
  await expect(list).toBeVisible();
  const names=await list.locator('.list-main strong').allTextContents();
  expect(names).toEqual([...names].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})||a.localeCompare(b)));
});

test('despliega entrenadores y administrativos para Superadmin', async ({page})=>{
  await login(page,'Superadmin');
  await page.goto('/app/socios');
  const trainerToggle=page.getByRole('button',{name:'Mostrar entrenadores',exact:true});
  const administratorToggle=page.getByRole('button',{name:'Mostrar administrativos',exact:true});
  const trainerList=page.locator('#superadmin-trainers-list');
  const administratorList=page.locator('#superadmin-administrators-list');
  await expect(trainerToggle).toBeVisible();
  await expect(administratorToggle).toBeVisible();
  await expect(trainerList).toBeHidden();
  await expect(administratorList).toBeHidden();
  await trainerToggle.click();
  await administratorToggle.click();
  await expect(trainerList).toBeVisible();
  await expect(administratorList).toBeVisible();
  for(const list of [trainerList,administratorList]) {
    const names=await list.locator('.list-main strong').allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})||a.localeCompare(b)));
  }
});

test('permite enviar mensajes de texto desde Avisos', async ({page})=>{
  await login(page,'Administrativo');
  await page.goto('/app/avisos');
  await expect(page.getByRole('heading',{name:'Mensajes',exact:true})).toBeVisible();
  expect(await page.locator('body').evaluate(element => getComputedStyle(element).backgroundImage)).toContain('rgba(91, 35, 149, 0.3)');
  await expect(page.getByRole('heading',{name:'Roles de la sede',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Usuarios',exact:true})).toBeVisible();
  const contact=page.getByRole('button',{name:/Álex Serra/}).first();
  await expect(contact).toBeVisible();
  await contact.click();
  await expect(page.locator('.messages-thread')).toHaveCSS('background-color','rgb(229, 212, 250)');
  await expect(contact).toHaveClass(/messages-contact--selected/);
  expect(await contact.evaluate(element=>{
    const strong=element.querySelector('strong');
    const small=element.querySelector('small');
    return [getComputedStyle(element).color,strong&&getComputedStyle(strong).color,small&&getComputedStyle(small).color];
  })).toEqual(['rgb(22, 13, 36)','rgb(22, 13, 36)','rgb(22, 13, 36)']);
  await page.locator('#message-text').fill('Mensaje de prueba desde administración.');
  const send=page.getByRole('button',{name:'Enviar',exact:true});
  await expect(send).toHaveCSS('position','absolute');
  await expect(send).toHaveCSS('font-size','0px');
  await expect(send).toHaveCSS('width','48px');
  await expect(send).toHaveCSS('height','48px');
  await expect(page.locator('.messages-icon-button').first()).toHaveCSS('width','44px');
  await expect(page.locator('.messages-icon-button').first()).toHaveCSS('height','44px');
  await expect(send.locator('svg')).toHaveCSS('width','24px');
  await expect(send.locator('svg')).toHaveCSS('height','24px');
  await expect(send.locator('svg')).toBeVisible();
  await send.click();
  const sentBubble=page.locator('.message-bubble').filter({hasText:'Mensaje de prueba desde administración.'});
  await expect(sentBubble).toBeVisible();
  await expect(sentBubble.locator('.message-status')).toHaveAttribute('aria-label','Mensaje enviado');
  await expect(sentBubble.locator('.message-status svg')).toHaveCount(1);
  await expect(sentBubble.locator('.message-status svg')).toHaveCSS('width','15px');
  await expect(sentBubble.locator('.message-status svg')).toHaveCSS('stroke-width','3px');
  expect(await sentBubble.evaluate(element => {
    const bubble=element.getBoundingClientRect();
    const status=element.querySelector<HTMLElement>('.message-status')!.getBoundingClientRect();
    return status.right <= bubble.left;
  })).toBe(true);
});

test('Superadmin abre la conversación y ve los mensajes entrantes a la izquierda', async ({page,browser})=>{
  const incomingText='Mensaje entrante para Superadmin.';
  await login(page,'Usuario');
  await page.goto('/app/avisos');
  await page.getByRole('button',{name:/Álex Serra/}).click();
  await page.locator('#message-text').fill(incomingText);
  await page.getByRole('button',{name:'Enviar',exact:true}).click();
  await expect(page.getByText('Mensaje enviado.',{exact:true})).toHaveCount(0);
  const senderBubble=page.locator('.message-bubble').filter({hasText:incomingText});
  const superadminContext=await browser.newContext();
  const superadminPage=await superadminContext.newPage();
  try {
    await login(superadminPage,'Superadmin');
    await superadminPage.goto('/app/avisos');
    const userContact=superadminPage.getByRole('button',{name:/Lucía Martín/});
    await expect(userContact.locator('.messages-unread')).toBeVisible();
    await expect(senderBubble.locator('.message-status')).toHaveAttribute('aria-label','Mensaje recibido',{timeout:10000});
    await expect(senderBubble.locator('.message-status svg')).toHaveCount(2);
    await userContact.click();
    const bubble=superadminPage.locator('.message-bubble').filter({hasText:incomingText});
    await expect(bubble).toBeVisible();
    await expect(bubble).not.toHaveClass(/message-bubble--mine/);
    await expect(senderBubble.locator('.message-status')).toHaveAttribute('aria-label','Mensaje leído',{timeout:10000});
    await expect(senderBubble.locator('.message-status')).toHaveCSS('color','rgb(36, 214, 165)');
  } finally {
    await superadminContext.close();
  }
});

test('activa la alerta global y la alerta del contacto al recibir un mensaje', async ({page,browser})=>{
  await login(page,'Administrativo');
  const userContext=await browser.newContext();
  const userPage=await userContext.newPage();
  try {
    await login(userPage,'Usuario');
    const beforeGlobal=Number(await userPage.locator('a[href="/app/avisos"] .nav-alert-count').textContent()??'0');
    const beforeContacts=await (await userPage.request.get(`${base}/messages/contacts`)).json();
    const beforeContact=beforeContacts.contacts.find((contact:{name:string})=>contact.name==='Elena Ruiz')?.unread??0;
    await page.goto('/app/avisos');
    await page.getByRole('button',{name:/Lucía Martín/}).click();
    await page.locator('#message-text').fill('Mensaje para comprobar las alertas.');
    await page.getByRole('button',{name:'Enviar',exact:true}).click();
    await expect(page.getByText('Mensaje enviado.',{exact:true})).toHaveCount(0);
    await userPage.goto('/app');
    await expect(userPage.locator('a[href="/app/avisos"] .nav-alert-count')).toHaveText(String(beforeGlobal+1));
    await userPage.goto('/app/avisos');
    await expect(userPage.locator('.messages-contact').filter({hasText:'Elena Ruiz'}).locator('.messages-unread')).toHaveText(String(beforeContact+1));
  } finally {
    await userContext.close();
  }
});

test('permite enviar el audio directamente desde la grabación', async ({page})=>{
  await page.addInitScript(() => {
    const track={stop(){}};
    const stream={getTracks:()=>[track]};
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>stream}});
    class MockMediaRecorder {
      static isTypeSupported(type:string) { return type==='audio/ogg;codecs=opus'; }
      state='inactive';
      mimeType='audio/ogg';
      ondataavailable:((event:{data:Blob})=>void)|null=null;
      onstop:(()=>void)|null=null;
      constructor(_stream:unknown,_options?:{mimeType?:string}) {}
      start() { this.state='recording'; }
      stop() {
        this.state='inactive';
        this.ondataavailable?.({data:new Blob([new Uint8Array([0x4f,0x67,0x67,0x53,0x01])],{type:'audio/ogg'})});
        this.onstop?.();
      }
    }
    Object.defineProperty(window,'MediaRecorder',{configurable:true,value:MockMediaRecorder});
  });
  await login(page,'Usuario');
  await page.goto('/app/avisos');
  await page.getByRole('button',{name:/Elena Ruiz/}).click();
  await page.getByRole('button',{name:'Grabar audio',exact:true}).click();
  await expect(page.getByRole('button',{name:'Detener grabación',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Enviar',exact:true}).click();
  await expect(page.locator('.message-bubble audio')).toHaveCount(1);
  await expect(page.locator('.message-bubble audio')).toHaveCSS('height','12px');
  await expect(page.locator('.message-bubble--mine .message-status').last()).toHaveAttribute('aria-label','Mensaje enviado');
});

test('amplía las imágenes de mensajes y permite cerrarlas', async ({page})=>{
  await login(page,'Administrativo');
  await page.goto('/app/avisos');
  await page.getByRole('button',{name:/Álex Serra/}).click();
  await page.locator('.messages-file-input').setInputFiles('public/media/gym-training.webp');
  await expect(page.getByRole('button',{name:'Grabar audio',exact:true})).toHaveCount(0);
  await expect(page.locator('.messages-attachment')).toContainText('gym-training.webp');
  await page.getByRole('button',{name:'Enviar',exact:true}).click();
  await expect(page.getByRole('button',{name:'Grabar audio',exact:true})).toBeVisible();
  const imageButton=page.locator('.message-image-button').last();
  await expect(imageButton).toBeVisible();
  await expect(imageButton.locator('img')).toHaveCSS('object-fit','contain');
  await expect(imageButton).toHaveCSS('background-color','rgb(48, 22, 77)');
  await expect(imageButton.locator('img')).toHaveCSS('background-color','rgb(48, 22, 77)');
  await imageButton.click();
  const dialog=page.locator('.message-image-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('background-color','rgb(22, 13, 36)');
  const expanded=dialog.locator('.message-image-dialog-image');
  await expect(expanded).toBeVisible();
  const box=await expanded.boundingBox();
  const viewport=page.viewportSize();
  expect(box && viewport && box.x).toBeGreaterThanOrEqual(0);
  expect(box && viewport && box.y).toBeGreaterThanOrEqual(0);
  expect(box && viewport && box.x+box.width).toBeLessThanOrEqual(viewport.width);
  expect(box && viewport && box.y+box.height).toBeLessThanOrEqual(viewport.height);
  await expect(dialog.getByRole('button',{name:'Cerrar imagen',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Cerrar imagen',exact:true}).click();
  await expect(dialog).toBeHidden();
});

test('permite seleccionar varios usuarios como destinatarios', async ({page})=>{
  await login(page,'Administrativo');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/app/avisos');
  await expect(page.locator('.messages-help')).toBeHidden();
  await expect(page.locator('.messages-contact-list')).toHaveCSS('display','flex');
  await expect(page.locator('.messages-contact-list')).toHaveCSS('overflow-x','auto');
  await expect(page.locator('.messages-contact-group').first()).toHaveCSS('display','contents');
  const compactContactBox=await page.getByRole('button',{name:/Marcos Vega/}).boundingBox();
  expect(compactContactBox?.height).toBeLessThanOrEqual(64);
  await expect(page.locator('.messages-contact').filter({hasText:'Marcos Vega'}).locator('small')).toHaveText('Entrenador');
  await expect(page.locator('.messages-contact').filter({hasText:'Lucía Martín'}).locator('small')).toHaveCount(0);
  await expect(page.locator('.messages-contact').filter({hasText:'Lucía Martín'})).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await page.getByRole('button',{name:/Lucía Martín/}).click();
  await expect(page.locator('.messages-contact--recipient').filter({hasText:'Lucía Martín'})).toBeVisible();
  await page.getByRole('button',{name:/Nora Díaz/}).click();
  await expect(page.getByText('2 destinatarios seleccionados',{exact:true})).toBeVisible();
  await expect(page.locator('.messages-selected-recipients')).toHaveCSS('display','grid');
  await expect(page.locator('.messages-recipient-chips')).toHaveCSS('overflow-x','auto');
  await expect(page.getByRole('button',{name:'Quitar a Lucía Martín',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Quitar a Nora Díaz',exact:true})).toBeVisible();
});

test('Usuario ve el personal autorizado sin buscador y en desplazamiento horizontal', async ({page})=>{
  await login(page,'Usuario');
  await page.goto('/app/avisos');
  await expect(page.getByRole('heading',{name:'Mensajes',exact:true})).toBeVisible();
  await expect(page.getByRole('searchbox',{name:'Buscar socios'})).toHaveCount(0);
  const contacts=page.locator('.messages-contact-list--member .messages-contact');
  expect(await contacts.count()).toBeGreaterThan(0);
  await expect(contacts.first()).toBeVisible();
  await expect(page.locator('.messages-contact-list--member')).toHaveCSS('overflow-x','auto');
});

test('todos los roles pueden buscar socios desde el desplegable', async ({page})=>{
  await login(page,'Superadmin');
  await page.goto('/app/avisos');
  const search=page.getByRole('searchbox',{name:'Buscar socios'});
  await expect(search).toBeVisible();
  await search.fill('Lucía');
  const option=page.getByRole('option',{name:/Lucía Martín/});
  await expect(option).toBeVisible();
  await expect(option).toHaveCSS('background-color','rgb(237, 249, 240)');
  await expect(option.locator('strong')).toHaveCSS('color','rgb(6, 34, 25)');
  await expect(option.locator('small')).toHaveCSS('color','rgb(6, 34, 25)');
  await option.click();
  await expect(page.getByRole('heading',{name:'Lucía Martín',exact:true})).toBeVisible();
});

test('previsualiza, guarda y conserva el avatar desde ajustes', async ({page})=>{
  await login(page,'Usuario');
  await page.goto('/app/ajustes');
  await expect(page.getByText('Datos de la cuenta',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Mi avatar',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Mi código QR personal',exact:true})).toHaveCount(0);
  const save=page.getByRole('button',{name:'Guardar avatar',exact:true});
  await expect(save).toBeDisabled();
  await page.locator('input[name=avatar]').setInputFiles({
    name:'avatar.png',
    mimeType:'image/png',
    buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),
  });
  await expect(save).toBeEnabled();
  await expect(page.getByText('Vista previa lista. Pulsa “Guardar avatar” para aplicar el cambio.',{exact:true})).toBeVisible();
  await save.click();
  await expect(page.getByText('Avatar actualizado.',{exact:true})).toBeVisible();
  await expect.poll(() => page.locator('.account-avatar-preview img').evaluate((image:HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('.account-avatar-preview img')).toBeVisible();
  await expect.poll(() => page.locator('.account-avatar-preview img').evaluate((image:HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const logout=page.locator('.account-profile-details').getByRole('button',{name:'Cerrar sesión',exact:true});
  await expect(logout).toBeVisible();
  await expect(logout).toHaveCSS('justify-self','center');
  await expect(logout).toHaveCSS('border-top-color','rgba(240, 100, 111, 0.4)');
  expect(await logout.evaluate(element=>element.getBoundingClientRect().height)).toBeLessThan(44);
});

test('aplica el efecto glass a la navegación inferior', async ({page})=>{
  await login(page,'Usuario');
  await page.setViewportSize({width:401,height:755});
  await page.goto('/app');
  const dock=page.locator('.bottom-nav-dock');
  const nav=page.getByRole('navigation',{name:'Navegación rápida'});
  const active=nav.getByRole('link',{name:'Inicio',exact:true});
  await expect(nav).toBeVisible();
  await expect(active).toHaveAttribute('aria-current','page');
  const glass=await dock.evaluate(element=>{const style=getComputedStyle(element);return {background:style.backgroundImage,shadow:style.boxShadow,border:style.borderTopColor};});
  expect(glass.background).toContain('linear-gradient');
  expect(glass.shadow).not.toBe('none');
  expect(glass.border).not.toBe('rgba(0, 0, 0, 0)');
  expect(await active.evaluate(element=>{const style=getComputedStyle(element);return [style.transform,style.boxShadow]})).not.toEqual(['none','none']);
  const more=nav.getByRole('button',{name:'Más',exact:true});
  await expect(more.locator('svg')).toHaveClass(/lucide-chevron-up/);
  await more.click();
  const less=nav.getByRole('button',{name:'Menos',exact:true});
  await expect(less).toHaveAttribute('aria-pressed','true');
  await expect(less.locator('svg')).toHaveClass(/lucide-chevron-down/);
  await expect(page.getByRole('navigation',{name:'Más opciones'})).toBeVisible();
  await expect(page.locator('.sidebar--open')).toHaveCount(0);
  await expect(page.locator('.dashboard--more-open')).toBeVisible();
});

test('permite desplazar el menú lateral móvil hasta cerrar sesión', async ({page})=>{
  await login(page,'Usuario');
  await page.setViewportSize({width:390,height:622});
  await page.goto('/app');
  await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
  const sidebar=page.locator('.sidebar--open');
  await expect(sidebar).toBeVisible();
  await expect.poll(() => sidebar.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0);
  await sidebar.evaluate(element => element.scrollTo({top:element.scrollHeight,behavior:'auto'}));
  await expect.poll(() => sidebar.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(sidebar.getByRole('button',{name:'Cerrar sesión',exact:true})).toBeVisible();
});

test('muestra la navegación inferior para todos los roles', async ({page})=>{
  await page.setViewportSize({width:401,height:755});
  for (const role of roles) {
    await page.context().clearCookies();
    await login(page,role);
    await page.goto('/app');
    await expect(page.locator('.bottom-nav-dock')).toBeVisible();
    await expect(page.getByRole('navigation',{name:'Navegación rápida'}).getByRole('button',{name:'Más',exact:true})).toBeVisible();
  }
});

test('ordena las fichas editoriales en una columna en móvil', async ({page})=>{
  await login(page,'Superadmin');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/app/sede');
  await page.getByText('Medios editoriales autorizados',{exact:true}).click();
  const card=page.locator('.editorial-custom-card--stack').first();
  await expect(card).toBeVisible();
  const layout=await card.evaluate(element=>{
    const media=element.querySelector<HTMLElement>('.editorial-custom-card-media')?.getBoundingClientRect();
    const body=element.querySelector<HTMLElement>('.editorial-media-card-body')?.getBoundingClientRect();
    const style=getComputedStyle(element);
    const inputWidths=[...element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not(.sr-only), textarea')].map(input=>input.getBoundingClientRect().width);
    return { columns:style.gridTemplateColumns.split(' ').length, mediaBottom:media?.bottom??0, bodyTop:body?.top??0, inputWidths, bodyWidth:body?.width??0 };
  });
  expect(layout.columns).toBe(1);
  expect(layout.mediaBottom).toBeLessThanOrEqual(layout.bodyTop+1);
  expect(layout.inputWidths.every(width=>width<=layout.bodyWidth+1)).toBe(true);
});

test('muestra preferencias circulares y centra su guardado', async ({page})=>{
  await login(page,'Usuario');
  await page.goto('/app/ajustes');
  const panel=page.locator('.preferences-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.preference-radio')).toHaveCount(4);
  await expect(panel.locator('.panel-heading .wave-title')).toHaveCSS('text-align','center');
  await expect(panel.locator('.preferences-form')).toHaveCSS('row-gap','8px');
  await expect(panel.locator('.preferences-form .check').first()).toHaveCSS('margin-top','5.6px');
  const save=panel.getByRole('button',{name:'Guardar preferencias',exact:true});
  await expect(save).toHaveCSS('justify-self','center');
  expect(await save.evaluate(element=>element.getBoundingClientRect().height)).toBeLessThan(44);
  await expect(panel.locator('.preference-radio').first()).toHaveCSS('border-radius','50%');
});

test('el Superadmin puede cambiar y conservar su tema visual en todos los roles', async ({page,browser})=>{
  await login(page,'Superadmin');
  await page.goto('/app/ajustes');
  const panel=page.locator('.theme-panel');
  const purple=panel.locator('input[name="theme"][value="void-purple"]');
  const amber=panel.locator('input[name="theme"][value="ambar-fuego"]');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('radio')).toHaveCount(4);
  try {
    await amber.check({force:true});
    await expect(page.locator('html')).toHaveAttribute('data-app-theme','ambar-fuego');
    await expect(page.getByRole('status').filter({hasText:'Tema guardado.'})).toBeVisible();
    await page.reload();
    await expect(amber).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-app-theme','ambar-fuego');
    const publicContext=await browser.newContext();
    try {
      const access=await publicContext.newPage();
      await access.goto('/acceso');
      await expect(access.locator('html')).toHaveAttribute('data-app-theme','ambar-fuego');
    } finally { await publicContext.close(); }
    for(const role of ['Usuario','Entrenador','Administrativo'] as const) {
      const context=await browser.newContext();
      try {
        const other=await context.newPage();
        await login(other,role);
        await expect(other.locator('html')).toHaveAttribute('data-app-theme','ambar-fuego');
      } finally { await context.close(); }
    }
  } finally {
    await purple.check({force:true});
    await expect(page.locator('html')).toHaveAttribute('data-app-theme','void-purple');
    await expect(page.getByRole('status').filter({hasText:'Tema guardado.'})).toBeVisible();
  }
});

for (const role of roles) {
  test(`abre el panel con la sesión de ${role}`, async ({ page }) => {
    await login(page, role);
    await page.setViewportSize({width:401,height:755});
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/?$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight));
    expect(await page.locator('.dashboard-main').evaluate(element => element.scrollHeight)).toBeGreaterThan(await page.locator('.dashboard-main').evaluate(element => element.clientHeight));
    await expect(page.getByRole('navigation', { name: 'Navegación del panel' }).getByRole('link', { name: 'Historias', exact: true })).toHaveCount(0);
  });
}

test('las fichas del socio conservan la navegación al quitar los enlaces visibles', async ({ page }) => {
  await login(page, 'Usuario');
  await expect(page.getByText('Ver mis reservas', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Explorar nutrición', { exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Abrir mis reservas' }).click();
  await expect(page).toHaveURL(/\/app\/reservas/);

  await page.goto('/app');
  await page.getByRole('link', { name: 'Explorar nutrición' }).click();
  await expect(page).toHaveURL(/\/app\/nutricion/);
});

test('las fichas operativas conservan Agenda y Avisos sin links visibles', async ({ page }) => {
  await login(page, 'Superadmin');
  /* Las fichas operativas de .dash-split navegan con toda la ficha: la acción
     de cada Panel va en su etiqueta sr-only y no debe verse como texto. El CTA
     de la ficha héroe (.dash-feature) sí es un botón visible y queda fuera de
     esta comprobación. Para el personal la ficha de agenda es la de cuotas, así
     que se revisan las tres etiquetas. */
  const fichas = page.locator('.dash-split');
  for (const etiqueta of ['Consultar agenda', 'Consultar cuotas', 'Abrir avisos']) {
    const fueraDeSrOnly = await fichas.getByText(etiqueta, { exact: true })
      .evaluateAll(elementos => elementos.filter(elemento => !elemento.classList.contains('sr-only')).length);
    expect(fueraDeSrOnly, `la etiqueta "${etiqueta}" no debe verse dentro de las fichas operativas`).toBe(0);
  }

  await page.getByRole('link', { name: 'Consultar agenda' }).click();
  await expect(page).toHaveURL(/\/app\/agenda/);

  await page.goto('/app');
  await page.getByRole('link', { name: 'Abrir avisos' }).filter({ has: page.getByRole('heading', { name: 'Avisos recientes' }) }).click();
  await expect(page).toHaveURL(/\/app\/avisos/);
});

test('el Superadmin consulta el almanaque operativo de la sede', async ({ page }) => {
  await login(page, 'Superadmin');
  await page.goto('/app/agenda');
  await expect(page.getByRole('heading', { name: 'Almanaque de apertura' })).toBeVisible();
  await expect(page.locator('.superadmin-calendar')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Horario del gimnasio' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entrenadores trabajando' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administrativos trabajando' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Citas de socios' })).toBeVisible();
  await expect(page.locator('.superadmin-calendar .calendar-heading strong')).toHaveCSS('color','rgb(184, 139, 232)');
  await expect(page.getByText('Marcos Vega', { exact: true })).toBeVisible();
  await expect(page.getByText('Elena Ruiz', { exact: true })).toBeVisible();
  await page.locator('.agenda-calendar-day').nth(10).click();
  await expect(page.getByRole('heading', { name: 'Horario del día' })).toBeVisible();
  await expect(page.getByText('Disponible', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('No se trabaja', { exact: true }).first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.locator('html').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await page.goto('/app/sede');
  await expect(page.getByRole('button',{name:'Desactivar',exact:true}).first()).toHaveCSS('background-image','linear-gradient(145deg, rgb(48, 22, 77), rgb(22, 13, 36))');
});

test('el Superadmin consulta los catálogos de rutinas y nutrición', async ({ page }) => {
  await login(page, 'Superadmin');
  const navigation=page.getByRole('navigation',{name:'Navegación del panel'});
  await expect(navigation.getByRole('link',{name:'Rutinas',exact:true})).toBeVisible();
  await expect(navigation.getByRole('link',{name:'Nutrición',exact:true})).toBeVisible();
  await page.goto('/app/rutinas');
  await expect(page.getByRole('heading',{name:'Biblioteca de rutinas'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Fuerza de cuerpo completo'})).toBeVisible();
  await expect(page.getByText('Marcos Vega',{exact:true}).first()).toBeVisible();
  await page.goto('/app/nutricion');
  await expect(page.getByRole('heading',{name:'Biblioteca de nutrición'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Bowl de arroz y garbanzos'})).toBeVisible();
  await expect(page.getByText('Fuerza de cuerpo completo · Fuerza general',{exact:true})).toBeVisible();
});

test('el Superadmin puede subir el logo editorial de la sede', async ({page})=>{
  await login(page,'Superadmin');
  await page.goto('/app/sede');
  await page.getByText('Medios editoriales autorizados',{exact:true}).click();
  await page.locator('input[type="file"]').first().setInputFiles('public/media/gym-training.webp');
  await expect(page.getByText('Medio editorial actualizado.',{exact:true})).toBeVisible();
  await expect(page.getByRole('img',{name:'Vista previa de Logo del gimnasio'})).toBeVisible();
  await page.locator('input[name="heroTitle"]').fill('Entrena con intención.');
  await page.locator('textarea[name="heroText"]').fill('Una portada editable para la sede.');
  await page.getByRole('button',{name:'Guardar sede',exact:true}).click();
  await expect(page.getByText('Datos de la sede guardados.',{exact:true})).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Entrena con intención.'})).toBeVisible();
  await expect(page.getByText('Una portada editable para la sede.',{exact:true})).toBeVisible();
  await expect(page.locator('.brand-mark--image img').first()).toBeVisible();
});

test('el socio encuentra su QR personal y el entrenador puede abrir el escáner',async({page,browser})=>{
  await login(page,'Usuario');
  const navigation=page.getByRole('navigation',{name:'Navegación del panel'});
  const qrLink=navigation.getByRole('link',{name:'QR',exact:true});
  await expect(qrLink).toBeVisible();
  await expect(qrLink).toHaveAttribute('href','/app/qr');
  const menuLabels=await navigation.getByRole('link').evaluateAll(elements=>elements.map(element=>element.getAttribute('aria-label')));
  expect(menuLabels.indexOf('QR')).toBe(menuLabels.indexOf('Ajustes')-1);
  await qrLink.hover();
  await qrLink.click();
  await expect(page).toHaveURL(/\/app\/qr/);
  await expect(page.getByRole('heading',{name:'Mi código QR personal'})).toBeVisible();
  await expect(page.getByRole('img',{name:'Código QR personal de Lucía Martín'})).toBeVisible();
  await expect(page.getByText('Este código no permite acceder a tu cuenta.')).toBeVisible();

  const trainerContext=await browser.newContext();
  try {
    const trainer=await trainerContext.newPage();
    await trainer.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:undefined}));
    await login(trainer,'Entrenador');
    await trainer.goto('/app/agenda');
    await trainer.getByRole('button',{name:'Escanear código QR'}).click();
    const scanner=trainer.getByRole('dialog',{name:'Escanear código QR'});
    await expect(scanner).toBeVisible();
    await expect(scanner).toContainText('No se puede acceder a la cámara');
  } finally {
    await trainerContext.close();
  }
});

test('el administrativo puede consultar ingresos y salidas por rol', async ({ page }) => {
  await login(page, 'Administrativo');
  await page.goto('/app/acceso');
  await expect(page.getByRole('heading', { name: 'Ingresos y salidas registradas', exact: true })).toBeVisible();
  await expect(page.getByText('Lector QR', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Registro manual', { exact: true })).toHaveCount(0);
  await expect(page.locator('.access-chart')).toBeVisible();
  await expect(page.getByText('Buscar por fecha', { exact: true })).toBeVisible();
  await expect(page.locator('.access-date-search form')).toBeHidden();
  await page.getByText('Buscar por fecha', { exact: true }).click();
  await expect(page.locator('.access-date-search form')).toBeVisible();
  await expect(page.locator('.access-date-search input[type="date"]')).toHaveCount(2);
});

test('muestra las historias entre el banner y el resumen del inicio de Usuario', async ({page})=>{
  await login(page,'Usuario');
  await expect(page.locator('.overview-stories .story-orbit')).toHaveCount(2);
  await expect(page.locator('.overview-stories button[aria-label="Más historias"]')).toHaveCount(0);
  await expect(page.locator('.overview-stories button[aria-label="Historias anteriores"]')).toHaveCount(0);
  await expect(page.locator('.overview-stories .story-carousel')).toHaveCSS('overflow-x','auto');
  await expect(page.locator('.overview-stories button[aria-label="Añadir historia"]')).toBeVisible();
  await expect(page.locator('.overview-stories .panel')).toHaveCount(0);
  await expect(page.locator('.overview-stories').getByRole('heading',{name:'Historias de la sede'})).toHaveCount(0);
  await expect(page.getByText('Entrenamientos registrados',{exact:true})).toBeVisible();
  await expect(page.getByText('Próximas citas',{exact:true})).toBeVisible();
  await expect(page.locator('.metric-row>div').filter({hasText:'Cuota pendiente'})).toContainText('Sin cuota');
  const order=await page.locator('.dash-feature').evaluate(feature=>{
    const stories=feature.nextElementSibling;
    const metric=feature.parentElement?.querySelector('.metric-row');
    return Boolean(stories?.classList.contains('overview-stories')&&metric&&(stories.compareDocumentPosition(metric)&Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(order).toBe(true);
});

test('permite añadir una historia desde la cámara o la galería', async ({page})=>{
  await login(page,'Usuario');
  await page.getByRole('button',{name:'Añadir historia'}).click();
  const chooser=page.getByRole('dialog',{name:'Añadir una historia'});
  await expect(chooser).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Hacer foto con la cámara'})).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Elegir de galería'})).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Grabar vídeo con la cámara'})).toBeVisible();
  await expect(page.locator('input[name="cameraPhotoMedia"]')).toHaveAttribute('capture','environment');
  await expect(page.locator('input[name="cameraPhotoMedia"]')).toHaveAttribute('accept','image/*');
  await expect(page.locator('input[name="cameraVideoMedia"]')).toHaveAttribute('capture','environment');
  await expect(page.locator('input[name="cameraVideoMedia"]')).toHaveAttribute('accept','video/*');
  await chooser.getByRole('button',{name:'Elegir de galería'}).click();
  await page.locator('input[name="galleryMedia"]').setInputFiles('public/media/gym-training.webp');
  await expect(page.getByRole('button',{name:'Ver 1 historia de Lucía Martín'})).toBeVisible();
  await expect(chooser).toBeHidden();
});

test('permite publicar una historia de texto con fondo degradado', async ({page})=>{
  await login(page,'Usuario');
  await page.getByRole('button',{name:'Añadir historia'}).click();
  const chooser=page.getByRole('dialog',{name:'Añadir una historia'});
  await chooser.getByRole('button',{name:'Crear historia de texto'}).click();
  const editor=page.getByRole('dialog',{name:'Crear una historia de texto'});
  await expect(editor).toBeVisible();
  await editor.getByLabel('Texto de la historia').fill('Entrenamiento de fuerza para hoy');
  await editor.getByRole('button',{name:'Publicar historia'}).click();
  const story=page.getByRole('button',{name:/^Ver \d+ historias? de Lucía Martín$/});
  await expect(story).toBeVisible();
  await story.click();
  const viewer=page.getByRole('dialog',{name:'Lucía Martín'});
  const next=viewer.getByRole('button',{name:'Siguiente historia'});
  while(await next.isVisible()) await next.click();
  await expect(viewer.locator('.story-viewer-text')).toBeVisible();
  await expect(viewer.locator('.story-viewer-text')).toContainText('Entrenamiento de fuerza para hoy');
  await expect(viewer.locator('.story-viewer-caption')).toHaveCount(0);
});

test('muestra el número de cuotas abiertas con saldo pendiente', async ({page})=>{
  let invoices=[
    {id:'pending-one',amount:1200,paid:0,currency:'EUR',status:'open',at:new Date().toISOString()},
    {id:'pending-partial',amount:900,paid:300,currency:'EUR',status:'open',at:new Date().toISOString()},
    {id:'already-paid',amount:800,paid:800,currency:'EUR',status:'paid',at:new Date().toISOString()},
    {id:'void-invoice',amount:700,paid:0,currency:'EUR',status:'void',at:new Date().toISOString()},
  ];
  await page.route('**/api/v1/dashboard',async route=>{
    const response=await route.fetch();
    const dashboard=await response.json();
    dashboard.membership={status:'active',planId:'demo'};
    dashboard.invoices=invoices;
    await route.fulfill({response,body:JSON.stringify(dashboard)});
  });
  await login(page,'Usuario');
  const feeCard=page.locator('.metric-row>div').filter({hasText:'Cuota pendiente'});
  await expect(feeCard).toContainText('2 cuotas pendientes');
  invoices=invoices.slice(0,1);
  await page.reload();
  await expect(feeCard).toContainText('1 cuota pendiente');
});

test('abre una historia desde el carrusel de portada y muestra su contenido protegido', async ({page})=>{
  await login(page,'Usuario');
  await page.setViewportSize({width:320,height:720});
  await page.goto('/');
  expect(await page.locator('html').evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);
  const story=page.getByRole('button',{name:'Ver 1 historia de Marcos Vega'});
  await expect(story).toBeVisible();
  const heroBottom=await page.locator('.hero').evaluate(element=>element.getBoundingClientRect().bottom);
  const stories=page.locator('.landing-stories');
  const storiesTop=await stories.evaluate(element=>element.getBoundingClientRect().top);
  const storiesBottom=await stories.evaluate(element=>element.getBoundingClientRect().bottom);
  const overviewTop=await page.locator('.public-overview').evaluate(element=>element.getBoundingClientRect().top);
  expect(storiesTop).toBeGreaterThanOrEqual(heroBottom);
  expect(overviewTop).toBeGreaterThanOrEqual(storiesBottom);
  await story.click();
  await expect(page.getByRole('dialog',{name:'Marcos Vega'})).toBeVisible();
  await expect(page.getByRole('img',{name:'Nuestro espacio de fuerza'})).toBeVisible();
});

test('reproduce un vídeo de historia publicado', async ({page})=>{
  await login(page,'Usuario');
  await page.getByRole('button',{name:'Añadir historia'}).click();
  const chooser=page.getByRole('dialog',{name:'Añadir una historia'});
  await chooser.getByRole('button',{name:'Elegir de galería'}).click();
  await page.locator('input[name="galleryMedia"]').setInputFiles('public/media/gym-demo.mp4');
  const story=page.getByRole('button',{name:/^Ver \d+ historias? de Lucía Martín$/});
  await expect(story).toBeVisible();
  await story.click();
  const viewer=page.getByRole('dialog',{name:'Lucía Martín'});
  const next=viewer.getByRole('button',{name:'Siguiente historia'});
  while(await next.isVisible()) await next.click();
  const video=viewer.locator('video');
  await expect.poll(()=>video.evaluate(element=>element.readyState>=1&&Number.isFinite(element.duration)&&element.duration>0&&!element.error),{timeout:10_000}).toBe(true);
  await expect(video).toHaveJSProperty('muted',false);
  await expect(video).toHaveJSProperty('volume',1);
});

test('Administrativo puede publicar historias desde su panel', async ({page})=>{
  await login(page,'Administrativo');
  await page.goto('/app/historias');
  await expect(page.getByRole('heading',{name:'Publicar una historia'})).toBeVisible();
  await page.getByRole('button',{name:'Añadir una historia'}).click();
  const chooser=page.getByRole('dialog',{name:'Añadir una historia'});
  await expect(chooser).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Hacer foto con la cámara'})).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Elegir de galería'})).toBeVisible();
  await expect(chooser.getByRole('button',{name:'Crear historia de texto'})).toBeVisible();
  await page.getByRole('button',{name:'Crear historia de texto'}).click();
  const editor=page.getByRole('dialog',{name:'Crear una historia de texto'});
  await editor.getByLabel('Texto de la historia').fill('Aviso del equipo de sala');
  await editor.getByRole('button',{name:'Publicar historia'}).click();
  await expect(editor).toBeHidden();
});

test('agrupa varias historias del mismo autor en un círculo segmentado', async ({page})=>{
  await login(page,'Usuario');
  await page.route('**/api/v1/dashboard',async route=>{
    const response=await route.fetch();
    const dashboard=await response.json();
    const story=dashboard.stories.find((item:{author:string})=>item.author==='Marcos Vega');
    dashboard.stories.push({...story,id:'ffffffff-ffff-4fff-8fff-ffffffffffff',at:new Date(Date.parse(story.at)-60_000).toISOString()});
    await route.fulfill({response,body:JSON.stringify(dashboard)});
  });
  await page.goto('/');
  const author=page.getByRole('button',{name:'Ver 2 historias de Marcos Vega'});
  await expect(author).toBeVisible();
  const ring=author.locator('.story-orbit-ring');
  await expect.poll(()=>ring.evaluate(element=>getComputedStyle(element).backgroundImage)).toContain('conic-gradient');
});

test('mantiene el panel de socio utilizable en móvil, tableta y escritorio', async ({ page, browserName }) => {
  await login(page, 'Usuario');
  for (const [width, height] of [[320, 720], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.locator('html').evaluate(element => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
  expect((await new AxeBuilder({ page }).withTags(wcag).setLegacyMode(browserName==='firefox').analyze()).violations).toEqual([]);
});

test('reserva desde el panel y muestra la cita en la agenda del entrenador', async ({ page, browser }) => {
  await login(page, 'Usuario');
  await page.goto('/app/reservas');
  const memberBookings = page.getByRole('list').filter({ has: page.getByRole('button', { name: 'Reprogramar', exact: true }) });
  await expect(memberBookings).toBeVisible();
  const before = await memberBookings.getByRole('listitem').count();
  await page.locator('.calendar-day--available').first().click();
  const timeLabels = await page.locator('.calendar-time').evaluateAll(elements => elements.map(element => element.getAttribute('aria-label') ?? ''));
  expect(timeLabels.length).toBeGreaterThan(0);
  expect(timeLabels.every(label => /^\d{2}:00 \d+ min, /.test(label))).toBe(true);
  await page.getByRole('button', { name: /^\d{2}:\d{2} \d+ min, disponible$/ }).first().click();
  await page.getByRole('button', { name: 'Solicitar cita', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Solicitud enviada al entrenador; espera su confirmación.' })).toBeVisible();
  await expect(page.locator('.notice-bell--appointment')).toBeVisible();
  await expect(memberBookings.getByRole('listitem')).toHaveCount(before + 1);
  await expect(memberBookings.getByRole('listitem').last()).toContainText('Esperando confirmación del entrenador');
  const reservation = await memberBookings.getByRole('listitem').allTextContents();
  await page.reload();
  await expect(memberBookings.getByRole('listitem')).toHaveCount(before + 1);

  const coachContext = await browser.newContext();
  try {
    const coach = await coachContext.newPage();
    const origin = new URL(page.url()).origin;
    await coach.goto(`${origin}/acceso`);
    await coach.getByRole('button', { name: 'Entrenador', exact: true }).click();
    await expect(coach).toHaveURL(/\/app\/?$/);
    await coach.goto(`${origin}/app/agenda`);
    await expect(coach.locator('.notice-bell--appointment')).toBeVisible();
    await coach.goto(`${origin}/app`);
    await expect(coach.locator('.notice-card-icon--appointment')).toBeVisible();
    await expect(coach.getByText('Nueva solicitud de cita', { exact: true })).toBeVisible();
    await expect(coach.locator('.notice-pending-count')).toHaveText('1');
    await coach.goto(`${origin}/app/agenda`);
    const agenda = coach.getByRole('list').filter({ hasText: 'Lucía Martín' });
    await expect(agenda.getByText('Lucía Martín', { exact: true })).toHaveCount(reservation.length);
    await expect(agenda.getByText('Esperando tu confirmación')).toBeVisible();
    await expect(agenda.getByRole('button',{name:'Rechazar',exact:true})).toBeVisible();
    await coach.goto(`${origin}/app/avisos`);
    const requestNotice=coach.getByRole('listitem').filter({hasText:'Nueva solicitud de cita'});
    const noticeData=await (await coach.request.get(`${origin}${base}/dashboard`)).json();
    const linkedNotice=noticeData.notices.find((notice:{title:string})=>notice.title==='Nueva solicitud de cita');
    const requestedBooking=noticeData.bookings.find((booking:{id:string})=>booking.id===linkedNotice.bookingId);
    const requestedDate=new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeStyle:'short',timeZone:noticeData.site.timezone}).format(new Date(requestedBooking.start));
    const currentRequestNotice=requestNotice.filter({hasText:requestedDate}).first();
    await expect(currentRequestNotice).toContainText('Confirma o rechaza esta cita desde este aviso.');
    await expect(currentRequestNotice).toContainText('Lucía Martín');
    await expect(currentRequestNotice.getByRole('button',{name:'Confirmar',exact:true})).toBeVisible();
    await expect(currentRequestNotice.getByRole('button',{name:'Rechazar',exact:true})).toBeVisible();
    await currentRequestNotice.getByRole('button',{name:'Confirmar',exact:true}).click();
    await expect(coach.getByRole('status').filter({hasText:'Cita confirmada.'})).toBeVisible();
    await page.reload();
    await expect(memberBookings.getByText('Confirmada').first()).toBeVisible();
  } finally {
    await coachContext.close();
  }
});

test('el entrenador propone una cita y el socio la confirma desde su inicio',async({page,browser},testInfo)=>{
  await login(page,'Entrenador');
  await page.goto('/app/agenda');
  const dayOffset=testInfo.project.name==='chromium'?8:testInfo.project.name==='firefox'?9:12;
  const start=await page.evaluate(dayOffset=>{
    const date=new Date(Date.now()+dayOffset*24*60*60*1000);
    date.setHours(19,0,0,0);
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}T${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
  },dayOffset);
  const end=await page.evaluate(value=>{
    const date=new Date(`${value}:00`);
    date.setMinutes(date.getMinutes()+60);
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}T${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
  },start);
  await expect(page.getByRole('heading',{name:'Proponer una cita'})).toHaveCount(0);
  await page.getByLabel('Socio').selectOption({label:'Lucía Martín'});
  await page.getByLabel('Fecha y hora de inicio').fill(start);
  await page.getByLabel('Fecha y hora de fin').fill(end);
  await expect(page.getByRole('button',{name:'Enviar propuesta',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Publicar franja'}).click();
  await expect(page.getByText('Franja publicada.',{exact:true})).toBeVisible();
  await page.locator(`[data-date="${start.slice(0,10)}"]`).click();
  await page.getByLabel('Duración de la sesión').selectOption('60');
  await page.getByRole('button',{name:'19:00 60 min, disponible',exact:true}).click();
  await page.getByRole('button',{name:'Enviar propuesta',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Propuesta enviada; espera la confirmación del usuario.'})).toBeVisible();
  await expect(page.getByText('Esperando confirmación del usuario')).toBeVisible();

  const memberContext=await browser.newContext();
  try {
    const member=await memberContext.newPage();
    const origin=new URL(page.url()).origin;
    await member.goto(`${origin}/acceso`);
    await member.getByRole('button',{name:'Usuario',exact:true}).click();
    await expect(member).toHaveURL(/\/app\/?$/);
    const pendingStatus=member.getByText('Esperando tu confirmación',{exact:true});
    if(!await pendingStatus.count()) await member.goto(`${origin}/app/reservas`);
    await expect(pendingStatus).toBeVisible();
    await member.goto(`${origin}/app/reservas`);
    const pendingBooking=member.getByRole('listitem').filter({hasText:'Esperando tu confirmación'}).first();
    await expect(pendingBooking).toBeVisible();
    const bookingTime=await pendingBooking.locator('.list-main div span').innerText();
    await pendingBooking.getByRole('button',{name:'Confirmar',exact:true}).click();
    await expect(member.getByRole('status').filter({hasText:'Cita confirmada.'})).toBeVisible();
    await member.goto(`${origin}/app/reservas`);
    const confirmedBooking=member.getByRole('listitem').filter({hasText:bookingTime});
    await expect(confirmedBooking.getByText('Confirmada',{exact:true})).toBeVisible();
  } finally {
    await memberContext.close();
  }
});

test('sirve el manifiesto y conserva la portada sin conexión', async ({ page, context }) => {
  await page.goto('/');
  const response = await page.request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest: { display: string; icons: { src: string; sizes: string }[] } = await response.json();
  expect(manifest.display).toBe('standalone');
  for (const size of ['192x192', '512x512']) {
    const icon = manifest.icons.find(icon => icon.sizes === size);
    expect(icon).toBeDefined();
    expect((await page.request.get(icon!.src)).ok()).toBe(true);
  }

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Entrena a\s*tu ritmo/i })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Entrena a\s*tu ritmo/i })).toBeVisible();
});
test('registra una serie y modifica el horario de una receta desde el móvil', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await login(page,'Usuario');
  await page.goto('/app/rutina');
  await page.getByRole('button',{name:'Iniciar entrenamiento'}).click();
  await page.getByRole('checkbox',{name:/Realizada de Sentadilla a banco, serie 1/i}).check();
  await page.getByLabel('Nota de la sesión (opcional)').fill('Una serie de demostración');
  await page.getByRole('button',{name:'Guardar entrenamiento'}).click();
  await expect(page.getByText('Entrenamiento registrado.')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:/Fuerza de cuerpo completo/}).click();
  await expect(page.getByText('Una serie de demostración').first()).toBeVisible();
  await page.goto('/app/nutricion');
  await page.getByRole('button',{name:/Ver receta Bowl de arroz y garbanzos/}).click();
  await expect(page.getByRole('img',{name:/Plato terminado/})).toBeVisible();
  const step=page.getByRole('img',{name:/Ilustración del paso 1/});
  await step.scrollIntoViewIfNeeded();
  await expect.poll(()=>step.evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('spinbutton',{name:'Raciones'}).fill('4');
  await expect(page.getByText('440 g de Garbanzos cocidos')).toBeVisible();
  const meal=page.getByRole('listitem').filter({hasText:'Lunes · Comida'});
  await meal.getByLabel('Hora de Comida del Lunes').fill('13:50');
  await meal.getByRole('button',{name:'Guardar hora'}).click();
  await expect(meal.getByText('Hora guardada.')).toBeVisible();
  await page.reload();
  await expect(meal.getByLabel('Hora de Comida del Lunes')).toHaveValue('13:50');
});
