# Verificación y aceptación

## Entorno del 8 de diciembre de 2026

Windows 11 Pro, Node.js 24.19.0 y npm 10.8.1. El equipo dispone de Chrome 158.0.8127.108 y Edge 158.0.4370.61. Las ejecuciones de Playwright en Windows ejercitan sus motores automatizados. La emulación de tamaño y toque sirve para comprobar diseño responsive y recorridos de interfaz.

## Matriz de navegador y dispositivo

| Navegador | Versión de referencia de diciembre de 2026 | Destino de comprobación |
| --- | --- | --- |
| Chrome | 158 estable y distribución gradual de 159 según canal | Windows y macOS físicos, Android Chrome con GMS |
| Edge | 158.0.4370.61 | Windows y macOS físicos |
| Firefox | 162 | Windows y macOS físicos, recorridos web |
| Safari | 27.2 | macOS, Safari en iPhone y iPad |
| Samsung Browser | Familia 31 en Android | Teléfono o tableta Samsung si hay acceso |

Registra la revisión instalada y el sistema operativo en cada ejecución física. [Chrome Releases](https://chromereleases.googleblog.com/2026/12/) · [Edge estable](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-stable-channel) · [Firefox 162](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/162) · [Safari 27.2](https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes) · [Samsung Developer](https://developer.samsung.com/browser/user-agent-string-format.html)

En Windows y macOS, comprueba los recorridos web en los tres motores. El modo de instalación depende del navegador y de la plataforma, con instalación desde Chromium y añadir al Dock en Safari 17 o posterior en macOS Sonoma. En Android comprueba que la instalación desde Chrome con GMS aparece en el lanzador y que el icono abre la aplicación. En iPhone y iPad comprueba **Añadir a pantalla de inicio** y apertura independiente. [Instalación de PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)

La comprobación de Web Push en iOS o iPadOS 16.4 o posterior requiere la PWA añadida a la pantalla de inicio, una acción explícita que solicite permiso y un envío con la PWA cerrada. Comprueba también denegación, cambio de preferencia y la bandeja interna. [Web Push según WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Recorridos reproducibles

| Recorrido | Evidencia esperada |
| --- | --- |
| Portada pública | Horario, ubicación, medios con texto alternativo, acceso por teclado y navegación a la entrada |
| Paneles por rol | Contenido coherente con el rol, cierre de sesión y API privada sin acceso tras salir |
| Alta y sesión | Registro sin confirmación por correo, inicio, recuperación con cuenta de prueba, revocación con sesión abierta y MFA de perfiles privilegiados |
| Reserva | Reserva simultánea de la misma franja con un solo éxito, persistencia al recargar, visualización en agenda y zona horaria en cambio estacional |
| Entrenamiento | Asignación de versión, sesión registrada desde móvil, historial persistente y datos propios segregados |
| Nutrición | Receta con raciones, pasos y fuentes, cambio de hora de comida y disponibilidad del contenido editorial cuando falle el proveedor |
| Historias | Subida de archivo en contrato, rechazo de formato fuera del contrato, acceso por sede, expiración y purga del objeto |
| Cuotas | Checkout de pruebas, firma requerida, reenvío del mismo evento con un solo efecto, estado en retorno, renovación y devolución |
| Datos personales | Exportación y borrado con cuenta de prueba, revocación del consentimiento si aplica, protección de la caché durante el cambio de cuenta |
| Red intermitente | Portada disponible tras cargar los recursos públicos, vistas privadas con estado de conexión y reintento al recuperar conexión |

## Accesibilidad

1. Recorre portada, acceso, reserva y panel de socio con Tab, Mayús+Tab, Intro y Espacio. Comprueba salto al contenido, foco visible, diálogo cerrable con Escape si lo hay y retorno del foco.
2. Usa NVDA en Windows y VoiceOver en Safari con teclado y gestos. Comprueba encabezados, iconos etiquetados, mensajes de error, mensajes dinámicos, avisos de reserva y navegación entre paneles.
3. Ensaya a 320 píxeles de anchura, 200 % de zoom y con movimiento reducido. Revisa objetivos táctiles, controles de reproducción y pausa y alternativa accesible al vídeo.
4. Comprueba contraste, etiquetas y estructura con el motor automatizado de la suite y revisa manualmente los casos que requieren contexto. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

El entorno local permite reproducir las comprobaciones automatizadas y usar datos ficticios. El despliegue, las pruebas con cuentas de servicios hospedados, la instalación y las notificaciones en dispositivos físicos requieren los entornos y los equipos correspondientes.
## Evidencia local y pendientes de aceptación

- La compilación de Vite se sirvió desde Express. El manifiesto y sus iconos respondieron en el origen local. Chromium informó cero errores de instalabilidad mediante `Page.getInstallabilityErrors`. La prueba sin conexión recuperó la portada una vez cargada. La API y las respuestas privadas usaron `Cache-Control: private, no-store`. El entorno local publicó `X-Robots-Tag: noindex, nofollow` para el panel y excluyó el rastreo desde `robots.txt`.
- Las pruebas de API verificaron la carrera de reservas, reprogramación, cancelación, la hora local inexistente de marzo, revocación del rol, versión de rutina, exportación, retirada de consentimiento, separación entre sedes y purga de una historia expirada. Para Stripe, se firmó un evento de prueba mediante el SDK y se leyó una respuesta canónica desde un servidor local de prueba. Dos entregas produjeron un pago y un aviso.
- Se importaron las tres migraciones operativas en instancias aisladas de **MySQL 8.0.35** y **MariaDB 10.4.32**. La suite confirmó los permisos tras una revocación y restauración en SQL y comprobó los registros normalizados de pago y evento. Se reprodujo mediante `APP_GYM_TEST_MYSQL` apuntando a una base nueva de pruebas con las tres migraciones, y `npm test`. La variable permite este ensayo contra un destino explícitamente desechable.
- El catálogo devolvió en una lectura del adaptador local 19 fichas en español para la primera página y 4 referencias editoriales. El inventario registra el origen de los datos y de los medios.
- La auditoría automatizada de la pantalla de acceso en Firefox para Windows queda marcada como omitida porque esa versión del motor cierra la página durante axe. En ese navegador se verificaron los controles del formulario, los cuatro accesos y la auditoría automatizada de portada y panel. La auditoría de acceso se ejecutó en Chromium y WebKit. Siguen pendientes NVDA, VoiceOver, la revisión WCAG completa y las pruebas con PWA instalada y push en dispositivos físicos.
- Auth, MFA, recuperación, RLS, Storage y estados temporales de 24 horas deben validarse contra el proyecto Supabase de pruebas tras aplicar las tres migraciones de `database/supabase/`; la prueba local no sustituye esa comprobación externa. También quedan pendientes el Checkout real en sandbox, VAPID y correo, vídeo de historias con ffprobe en el servidor final y el cron en hPanel.
- El alcance local conserva rutinas, registros de actividad, mediciones, recetas e historias en el estado transaccional de MySQL cuando se usa ese motor. La normalización de esas áreas y la gestión multisedes desde un único panel siguen pendientes. También quedan pendientes el seguimiento de fotos, los planes individualizados con aprobación profesional, la revisión técnica de ejercicios, las verificaciones de derechos y retención reales, QR, clases grupales con espera, pausas, informes administrativos exportables y asistencia.
- Resultado final de Playwright en Windows: **29 pruebas aprobadas y 1 omitida**. Chromium 159 y WebKit 27.2 pasaron sus diez recorridos. Firefox 159 pasó nueve y omitió únicamente axe en el acceso. Los tres verificaron la reserva visible en la agenda, el registro de una serie, el cambio de hora de comida y las imágenes de receta. Los tamaños revisados fueron 320, 390, 768 y 1440 píxeles de anchura.
