# AGENTS.md

## Proyecto

App-Gym es una PWA en español para la gestión de un gimnasio. Usa React + Vite en el cliente, Express + TypeScript en el servidor y SQLite para la demo local. Las integraciones de producción incluyen Supabase, MySQL/MariaDB, Stripe, Storage privado y Web Push.

Los roles principales son `Usuario`, `Entrenador`, `Administrativo` y `Superadmin`. La configuración de demostración utiliza España, EUR y `Europe/Madrid`.

## Entorno y comandos

- Requiere Node.js 24 LTS y npm 10.8.1.
- Instalar dependencias: `npm ci`.
- Desarrollo: `npm run dev`.
- Lint: `npm run lint`.
- Tipos: `npm run typecheck`.
- Pruebas API: `npm test`.
- Compilación de producción: `npm run build`.
- E2E: `npm run test:e2e`.
- Servidor compilado: `npm start`.

Las pruebas E2E sirven el build mediante Express. Ejecuta `npm run build` antes de probar cambios de interfaz con Playwright. La demo usa datos ficticios y persiste en `.data`; no introduzcas datos reales.

## Estructura

- `src/`: interfaz React, tipos y estilos.
- `server/`: API Express, autenticación, dominio, persistencia y trabajos.
- `tests/api/`: pruebas de contrato y reglas de negocio.
- `tests/e2e/`: recorridos reales en Chromium, Firefox y WebKit.
- `database/`: esquemas SQL de MySQL/MariaDB y Supabase.
- `docs/openapi.yaml`: contrato de la API.
- `public/`: manifiesto, iconos y medios públicos.

## Reglas de implementación

- Mantén la interfaz y los mensajes en español, respetando literalmente las etiquetas solicitadas.
- Valida toda entrada en el servidor con Zod; la validación del navegador no es una frontera de seguridad.
- Comprueba autenticación, autorización, sede y propiedad de los datos en cada endpoint protegido.
- Cuando cambies un campo persistente, actualiza el flujo completo: tipos, UI, payload, endpoint, estado o SQL, exportación y pruebas.
- Los datos personales y de progreso deben quedar limitados al usuario autorizado, incluir consentimiento cuando corresponda y conservar la posibilidad de exportación, rectificación y borrado.
- No expongas contraseñas, tokens, claves, trazas ni datos privados en respuestas o logs.
- No uses valores de `.env` reales en el repositorio. Mantén `.env.example` con placeholders.
- Conserva la accesibilidad: etiquetas asociadas a inputs, nombres accesibles, navegación por teclado y estados comunicados.
- Para cambios de PWA, comprueba el artefacto compilado servido por Express, no solo el código fuente.

## Convenciones visuales actuales

- La variante visual activa usa `src/styles/visual-variant.css` y debe conservar la paleta `#000F00`, `#285247`, `#24D6A5`, `#D7FF70` y `#EDF9F0`.
- Los desplegables de todos los roles deben utilizar el componente `StyledSelect` para mantener el mismo aspecto, estados de foco, teclado y menú Glassmorphism de la barra lateral.
- Las ventanas superpuestas y menús abiertos deben usar contorno `#24D6A5`; el fondo del dashboard y el Gradientmesh deben continuar sin cortes ni franjas claras.
- En progreso del socio, la altura se registra una sola vez y se edita desde el control de altura; los registros diarios contienen peso y cintura.
- En la portada, la ficha “Historias de la sede” no muestra un enlace visible: toda la ficha navega al acceso con teclado y click, conserva el contorno `#24D6A5` y muestra un ejemplo de historia a la derecha del texto, también en móvil.
- En la pantalla de acceso, los campos ocupan el 70% del contenedor con sus etiquetas alineadas, el encabezado, botón y enlaces se centran horizontalmente, y el botón “Acceder” utiliza el acento lima `#D7FF70`.
- Los cambios de interfaz deben comprobarse en móvil, tableta y escritorio, además del E2E afectado.

## Verificación antes de entregar

Ejecuta, como mínimo:

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Para cambios visuales o de navegación, ejecuta además el E2E afectado y registra si la validación fue local, demo o contra un servicio externo real.

## Git y cambios

- Revisa `git status` y el diff antes de modificar o preparar archivos.
- No elimines ni sobrescribas cambios ajenos.
- Usa commits pequeños y mensajes Conventional Commits, por ejemplo `feat(app): ...` o `fix(auth): ...`.
- No hagas `push`, no crees remotos y no cambies el historial sin una instrucción explícita y los datos exactos del repositorio.
