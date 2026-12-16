# Instalación y operación

## Hostinger

La documentación consultada el 8 de diciembre de 2026 indica que Single Web, Premium Web, Business y los planes Cloud admiten aplicaciones Node.js, Express y Node 24. Los planes Web y Cloud usan MariaDB e incluyen phpMyAdmin. En el plan contratado, comprueba que hPanel muestra **Crear sitio → Web App**, la versión Node 24 y la herramienta **Cron Jobs**. El nombre del plan y la versión de su base se comprueban en esa cuenta antes de elegir el destino. [Aplicaciones Node.js en Hostinger](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) · [Motor de base de datos en Hostinger](https://www.hostinger.com/support/1583226-which-database-management-system-is-used-at-hostinger/)

1. Separa el dominio de preproducción, la base, el proyecto Supabase y el entorno de pruebas de Stripe de los de producción.
2. Crea una **Web App** de Express o selecciona **Other** si hPanel detecta Vite como frontend estático. Selecciona Node 24. Usa `npm run build` para compilar la aplicación y `npm start` para levantar Express. El mismo proceso sirve la PWA y `/api/v1`. Usa Git o un ZIP sin `.env`, `.data`, artefactos de pruebas ni `node_modules`.
3. Configura las variables de [.env.example](../.env.example) en hPanel, incluyendo una `ACCESS_QR_SIGNING_KEY` aleatoria de al menos 43 caracteres para las credenciales QR, selecciona el origen HTTPS canónico en `APP_ORIGIN` y mantén `APP_DEMO=0`. Mantén secretos, copias, herramientas de migración y archivos privados fuera de la raíz pública. Para historias de vídeo, comprueba los binarios `ffmpeg` y `ffprobe`, sus rutas y los límites de recursos del plan con un vídeo de prueba.
4. Comprueba en el dominio la portada, el certificado, `/api/v1/health`, el manifiesto y una sesión de prueba. Confirma los encabezados de caché de las respuestas privadas a través del proxy. Apunta Stripe a la ruta de webhook HTTPS y verifica que el proxy preserva el cuerpo y el encabezado `Stripe-Signature`. La plataforma limita las peticiones HTTP a 120 segundos. [Límites de Node.js](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/)

### Base operativa mediante phpMyAdmin

La migración `database/mysql/004_access_control.sql` añade credenciales QR, eventos de acceso y jornadas del personal. Debe aplicarse después de las tres migraciones base y requiere configurar `ACCESS_QR_SIGNING_KEY` en el backend.

1. En hPanel, crea una base vacía y un usuario de migración para la prueba. En **Administrar sitio → Bases de datos → phpMyAdmin → SQL**, registra el resultado de:

   ```sql
   SELECT VERSION(), @@sql_mode, @@character_set_database, @@collation_database;
   ```

2. Selecciona la base creada. En **Importar**, usa formato SQL y UTF-8. Importa `database/mysql/001_app_gym.sql` y después `database/mysql/002_runtime.sql` y `database/mysql/003_billing.sql`. Comprueba avisos de cada importación, tablas, índices, claves foráneas e InnoDB. Conserva un registro de revisiones aplicadas y una copia de la base antes de cualquier migración sobre datos existentes. [Comprobar la versión](https://www.hostinger.com/support/how-to-check-your-database-version-in-phpmyadmin-at-hostinger/) · [Importar SQL en phpMyAdmin](https://www.hostinger.com/support/1884149-how-to-import-a-database-with-phpmyadmin-in-hostinger/)
3. Provisiona una cuenta operativa con permisos de lectura y escritura sobre los datos que emplea la API y el trabajador. Conserva DDL, concesiones y copias fuera de esa cuenta. En alojamiento compartido, verifica el alcance real de cada usuario en hPanel. Si la consola carece de controles suficientemente granulares, solicita una cuenta limitada o utiliza un servidor administrable.
4. Configura la conexión operativa. Restringe por red el acceso a la base y verifica el cifrado con el servidor de destino si la conexión es remota. Aplica la semilla de demo únicamente en un entorno desechable y carga la configuración inicial del gimnasio real con el proceso de aprovisionamiento que corresponda.

### Trabajos programados

Los planes gestionados admiten ejecutar un script Node a través de Cron Jobs. El horario usa UTC. El proceso tiene un límite de 30 minutos y recibe el entorno solo cuando el comando carga el archivo de variables. Usa el binario que prellena hPanel. Sustituye el usuario de hPanel y el dominio del ejemplo por los del sitio y comprueba la ubicación de `build/server/worker.js` tras desplegar. [Cron de Node.js en Hostinger](https://www.hostinger.com/support/how-to-run-cron-jobs-for-node-js-websites-at-hostinger/)

```sh
/opt/alt/alt-nodejs24/root/bin/node --env-file=/home/u123456789/domains/gym.example/hbuilds/config/.env /home/u123456789/domains/gym.example/hbuilds/current/nodejs/build/server/worker.js
```

Configura una ejecución por minuto si la cuenta admite esa frecuencia, con lotes acotados que puedan volver a ejecutarse. Comprueba en el registro que cada ejecución finaliza y que el siguiente ciclo procesa los pendientes que quedaron atrás.

En un VPS, puedes mantener la PWA y la API bajo el mismo dominio con CloudPanel y un puerto local para Express. Apunta el sitio HTTPS de CloudPanel al puerto interno, ejecuta la aplicación con una cuenta sin privilegios bajo PM2 o systemd y programa el trabajador con cron o con un temporizador de systemd. La entrada pública usa el puerto HTTPS del proxy. Configura registros, reinicio tras fallo y permiso de lectura del archivo de entorno únicamente para la cuenta del servicio. Usa esta configuración cuando el plan contratado no pueda ejecutar Node o los trabajos en las condiciones requeridas. [Node.js en VPS con CloudPanel](https://www.hostinger.com/support/9553137-how-to-set-up-a-node-js-application-using-hostinger-cloudpanel/)

## Supabase de pruebas

1. Crea un proyecto dedicado. En **SQL Editor**, aplica `database/supabase/001_auth_storage.sql`, `database/supabase/002_private_media.sql`, `database/supabase/003_user_statuses.sql` y `database/supabase/004_fitness_library.sql`. Confirma las tablas `profiles`, `user_statuses`, `fitness_catalog_state`, `fitness_assignments` y las tablas normalizadas de catálogo, RLS y los buckets. `gym-public` contiene medios editoriales autorizados. `gym-private`, `gym-stories`, `gym-progress` y `gym-fitness` requieren acceso privado.
2. Habilita correo y contraseña sin exigir confirmación para el alta temporal. App-Gym crea las cuentas desde el servidor con `email_confirm: true`, abre la sesión inmediatamente y no envía correo de registro. Para la recuperación de contraseña, configura **Site URL** con el origen HTTPS de la aplicación y autoriza el retorno exacto `/api/v1/auth/confirm`; usa [la plantilla de recuperación](supabase/email-recovery.html) con `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery`. Configura SMTP únicamente si quieres mantener la recuperación por correo. [Contraseña y correo](https://supabase.com/docs/guides/auth/passwords) · [URLs de regreso](https://supabase.com/docs/guides/auth/redirect-urls) · [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates)
3. Configura URL y clave publicable, además de la clave de servidor en el almacén de secretos del backend. La clave de servidor omite RLS. Su uso requiere comprobación previa del permiso y de la sede en App-Gym. Asocia cada usuario operativo mediante el UUID de Supabase y revisa que el perfil mínimo y su asignación estén presentes. `user_statuses` se actualiza al autenticarse y vence exactamente 24 horas después de su última actualización; la API purga los vencidos mediante `purge_expired_user_statuses`. Para roles privilegiados, prueba la verificación de MFA y que el servidor rechaza la sesión cuando falte el nivel de autenticación requerido. [RLS de Storage](https://supabase.com/docs/guides/storage/security/access-control) · [MFA de Supabase](https://supabase.com/docs/guides/auth/auth-mfa)
4. Con dos socios de una sede y uno de otra, comprueba el perfil propio, la ausencia de visibilidad cruzada, el control de acceso de las historias y la expiración de una URL firmada. Cambia o revoca una asignación con la sesión abierta y repite estas comprobaciones. Usa credenciales de los socios para las comprobaciones RLS.

### Biblioteca Fitness y renovación desde Supabase

La fuente de verdad del catálogo es Supabase Postgres y los medios publicados se suben al bucket privado `gym-fitness`. La aplicación solo usa la semilla local para la demo y como fallback de lectura cuando el proveedor no responde; no se deben asignar planes desde ese fallback en producción.

Después de aplicar `004_fitness_library.sql`, configura `SUPABASE_URL` y `SUPABASE_SECRET_KEY` únicamente en el entorno del servidor y ejecuta:

```sh
npm run fitness:sync -- --dry-run
npm run fitness:sync
npm run fitness:export
```

El comando es idempotente, hace `upsert` por identificador estable, carga los medios con `upsert`, conserva asignaciones y escribe la versión completa en `fitness_catalog_state` solo después de completar las tablas dependientes. Programa el segundo comando con el cron del proveedor o con el programador del servidor después de revisar las fuentes y licencias. Para una renovación semanal en Supabase Cron, invoca una Edge Function protegida que ejecute el mismo flujo; no guardes la clave secreta en el navegador ni en SQL público.

La exportación editorial se puede obtener desde el panel autorizado o con `GET /api/v1/fitness/export?format=csv`. La exportación no incluye socios, peso, altura, macros personales, citas ni snapshots de asignaciones.

## Stripe en modo de pruebas

1. En un entorno de pruebas de Stripe, crea los precios necesarios en EUR. Conserva el identificador de Stripe que corresponde a cada tarifa publicada, su periodicidad y el importe en céntimos. Configura el portal del cliente para ese entorno. [Checkout](https://docs.stripe.com/payments/checkout) · [Portal del cliente](https://docs.stripe.com/customer-management)
2. Introduce la clave de pruebas y la clave de firma del destino correspondiente en el entorno del servidor. Para envíos locales, `stripe listen --forward-to localhost:3000/api/v1/stripe/webhook` puede reenviar eventos de pruebas y devuelve su propia clave de firma. La clave de un destino de Workbench pertenece a ese destino. [Webhooks de Stripe](https://docs.stripe.com/webhooks)
3. Inicia el Checkout desde un socio de pruebas, paga con el método de prueba documentado y consulta el estado de cuota tras la ejecución del trabajador. Comprueba que el retorno del navegador permanece pendiente hasta que el servidor confirma el evento. Reenvía el mismo evento desde Stripe y verifica un solo efecto y un solo aviso. Repite con pago diferido, fallo, renovación y devolución. Guarda identificadores de correlación de prueba sin tokens ni datos de tarjeta. [Pruebas en Stripe](https://docs.stripe.com/testing) · [Eventos de Billing](https://docs.stripe.com/billing/subscriptions/webhooks)

## Copias, recuperación y observación

- Conserva copias cifradas de MySQL o MariaDB y del PostgreSQL de Supabase. Trata los objetos de Storage como un conjunto que requiere su propia copia y verifica que los metadatos recuperados apuntan al objeto recuperado. Las copias de base de Supabase cubren los metadatos de Storage. [Copias en Supabase](https://supabase.com/docs/guides/platform/backups)
- Ensaya una restauración en un destino aislado. Aplica las revisiones de esquema cuando corresponda, compara recuentos y restricciones, comprueba la vinculación UUID con identidad, revisa accesos por rol y concilia referencias de pagos con Stripe. Evita que el entorno de restauración envíe avisos reales durante el ensayo.
- Usa el identificador de petición o evento para investigar errores. Revisa fallos de firma, volumen de pendientes, edad del trabajo más antiguo, reintentos, borrados de Storage y códigos del proveedor. Reserva la consola y los registros detallados para personal autorizado.
- Rota credenciales de pruebas y de producción por separado. Haz coincidir la nueva clave de webhook y el entorno de destino, cambia la cuenta operativa de la base con credenciales limitadas y revoca accesos previos después de confirmar el servicio. Conserva metadatos de rotación y evita copiar valores de secretos en tickets o evidencias.
## Aprovisionamiento repetible

En el destino de pruebas, aplica primero las migraciones MySQL `001_app_gym.sql`, `002_runtime.sql` y `003_billing.sql`. Aplica también las dos migraciones Supabase. Configura los secretos del destino, compila y ejecuta estos comandos con la cuenta de operación autorizada:

```sh
npm run manage -- site /ruta/privada/sede.json
npm run manage -- account /ruta/privada/primer-operador.json
npm run manage -- plan /ruta/privada/tarifa.json
```

Para crear el primer Superadmin se puede usar el comando explícito, desde un
entorno seguro y apuntando a la misma base de producción que la aplicación:

```sh
npm run manage -- bootstrap-superadmin UUID_USUARIO_SUPABASE UUID_SEDE "Nombre visible"
```

El usuario debe existir en Supabase Auth. Las cuentas creadas desde App-Gym se confirman automáticamente durante esta fase temporal; si se aprovisiona una cuenta manualmente, debe tener el correo confirmado. La
operación es idempotente, enlaza `profiles`, actualiza la proyección operativa
y registra `operator.bootstrap_superadmin`. El permiso global se guarda en
`platform_superadmins`; no debe insertarse como `superadmin` en
`gym_site_roles`, cuyo catálogo solo contiene `member`, `trainer` y `admin`.

- **Sede** usa `id` (UUID estable), `name`, `address`, `timezone`, `currency`, `country`, `openingHours` y opcionalmente `storyHours` y `cancellationHours`. En nuevas altas desde la portada se asigna la primera sede configurada.
- **Cuenta** usa `id` (UUID de la cuenta Supabase), `siteId`, `name`, `role` y opcionalmente `specialty`. Las cuentas nuevas se confirman automáticamente durante esta fase temporal. Los operadores privilegiados tendrán que verificar el segundo factor. La vinculación es reintentable si falla entre servicios. El perfil se enlaza por el mismo UUID y la API verifica el permiso operativo antes de abrir un panel.
- **Tarifa** usa `id`, `siteId`, `name`, `currency`, `amount` en céntimos, `interval` con `month`, `year` o `once`, `published` y opcionalmente `validFrom`, `validUntil` y `stripePrice`. Para cada tarifa publicada conviene asociar un precio comprobado en el modo correcto de Stripe.
- **Borrado** requiere revisar primero la solicitud y resolver las suscripciones abiertas. Aplica la operación aprobada con `npm run manage -- erasure /ruta/privada/solicitud.json`, con `requestId` y `operatorId`. El proceso revoca el acceso, borra datos de bienestar, oculta historias, seudonimiza la cuenta operativa y conserva los registros transaccionales que requieren retención. La cola termina la purga de medios y cuenta Supabase. Valida también el tratamiento de los datos conservados en el proveedor de cobros y en copias.

### Permisos operativos y medios

El proceso de aplicación consulta y escribe `app_gym_state`. Las transacciones actualizan además `gyms`, `gym_sites`, `gym_users`, `gym_site_roles`, `platform_superadmins`, `training_slots`, `bookings`, `notifications`, `job_outbox`, `audit_events`, `membership_plans`, `stripe_customers`, `memberships`, `billing_invoices`, `payments` y `stripe_events`. Concede lectura y las escrituras necesarias en esas tablas. Las bajas de roles, avisos y trabajos requieren también `DELETE` en `gym_site_roles`, `notifications` y `job_outbox`. Usa un usuario de migración para DDL. El almacenamiento del resto de entidades sigue integrado en el estado transaccional.

Genera `MEDIA_SIGNING_KEY` aleatoria con al menos 32 bytes de entropía y compártela solo entre instancias de la misma aplicación. El navegador recibe enlaces de API con firma de hasta 60 segundos asociados a su propia sesión. La lectura privada verifica la pertenencia a sede, el estado y la expiración. El controlador reenvía los bytes desde el bucket privado. Las rutas editoriales locales autorizadas se sitúan en `public/media/editorial/`. Conserva su atribución y comprueba su inclusión en `dist`.

### Integraciones de avisos

Configura VAPID para Web Push y las variables `RESEND_API_KEY` y `MAIL_FROM` para el correo opcional. El servicio de avisos conserva el texto sensible en la bandeja y usa mensajes genéricos fuera de ella. Comprueba los canales en un proyecto de pruebas y revisa preferencias y expiraciones con varias cuentas.
