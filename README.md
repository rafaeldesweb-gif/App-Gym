# App-Gym

App-Gym reúne la portada de un gimnasio, la operativa del centro y el seguimiento de sus socios en una PWA en español. La configuración inicial utiliza España, EUR y la zona horaria `Europe/Madrid`. La demostración presenta una sede y cuatro vistas de acceso, **Usuario**, **Entrenador**, **Administrativo** y **Superadmin**.

## Arranque local

Requiere Node.js 24 LTS y npm. Desde el directorio del proyecto:

```sh
npm ci
npm run dev
```

En Windows, detén App-Gym con **Ctrl+C** en la terminal donde se inició antes de volver a ejecutar `npm ci`. Si otra instancia de App-Gym sigue abierta, Windows puede mantener bloqueada la biblioteca nativa de análisis de imágenes. En ese caso, cierra esa instancia y repite `npm ci` para regenerar los ejecutables locales de Vite, ESLint y concurrently.

Abre [http://127.0.0.1:5173](http://127.0.0.1:5173) y entra en **Mi cuenta**. El selector de la demo permite cambiar de rol sin configurar proveedores. En desarrollo Vite envía `/api/v1` al servidor Express de forma transparente. La demo persiste en SQLite bajo `.data`. Mantén en ese entorno únicamente datos ficticios.

Para probar la demo desde otro dispositivo conectado a la misma red, ejecuta `npm run dev:lan`. Vite y Express escucharán en la red local; abre en el móvil o tableta `http://IP_DEL_ORDENADOR:5173`, sustituyendo `IP_DEL_ORDENADOR` por la IPv4 privada del equipo. Este modo es solo para desarrollo local y no publica la aplicación en Internet.

Para comprobar la compilación servida desde Express, en PowerShell:

```powershell
npm run build
$env:APP_DEMO = '1'
npm start
```

Abre [http://127.0.0.1:3000](http://127.0.0.1:3000). El navegador puede instalar la PWA desde el origen local seguro o desde una URL HTTPS. El modo de desarrollo prioriza la recarga de Vite.

## Verificación

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

Consulta la [matriz de comprobaciones](docs/VERIFICACION.md) para reproducir los recorridos y consultar los entornos comprobados.

## Documentación

- [Despliegue, phpMyAdmin, Supabase, Stripe y copias](docs/OPERACION.md)
- [Pantallas, modelo, permisos y protección de datos](docs/DISENO-Y-PRIVACIDAD.md)
- [Catálogos y procedencia de datos](docs/CATALOGOS.md)
- [Contrato OpenAPI](docs/openapi.yaml)
- [Variables del servidor](.env.example)

La biblioteca Fitness/Nutrición se define en [`data/fitness-library.json`](data/fitness-library.json), se almacena en Supabase con `database/supabase/004_fitness_library.sql` y se renueva de forma idempotente con `npm run fitness:sync`. Ese comando regenera también los GIF explicativos mediante `fitness:media`. Usa `npm run fitness:sync -- --dry-run` para revisar los conteos sin escribir en Supabase y `npm run fitness:export` para regenerar [`data/exports/fitness-library.csv`](data/exports/fitness-library.csv). La demo local mantiene una semilla aislada para pruebas; la aplicación conectada lee el catálogo desde `fitness_catalog_state` y sirve los medios desde `gym-fitness` mediante URLs breves autorizadas.

La conexión a Hostinger, Supabase y Stripe requiere sus entornos de prueba. Configura esos entornos antes de probar correos, pagos, archivos privados o tareas programadas con servicios externos.
## Alcance actual de la demo

La demo incluye portada, acceso de cuatro roles, API y persistencia local. Los accesos ficticios crean sesiones locales. Para activar altas por correo, recuperación, MFA real, Storage privado remoto y Checkout se necesitan proyectos de prueba conectados. Los pagos de la demo solo se activan al configurar Stripe de pruebas. El trabajador local se ejecuta cada 15 segundos en demo. Fuera de demo se ejecuta `npm run worker` desde cron.

Consulta el [inventario de medios y licencias](docs/RECURSOS.md) y el estado de aceptación en [Verificación](docs/VERIFICACION.md).
