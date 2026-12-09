# Diseño y protección de datos

## Mapa de pantallas

| Ámbito | Entrada | Recorridos |
| --- | --- | --- |
| Público | `/`, `/acceso`, `/privacidad` | Instalaciones, equipo, horarios, servicios, acceso y alta |
| Usuario | `/app` | Inicio, reservas, entrenamiento, nutrición, historias, cuotas, avisos y configuración |
| Entrenador | `/app` | Agenda, socios asignados, rutinas, historias y avisos |
| Administrativo | `/app` | Operación de sede, socios, calendario, historias y contenido autorizado |
| Superadmin | `/app` | Sedes, control, historias, auditoría y configuración |

El diseño usa fondo `#F5F7F9`, texto `#121A24`, verde azulado `#087568` en acciones y lima `#C4F277` con texto oscuro en acentos. La portada destaca la información del centro. El escritorio utiliza un menú lateral para el panel. El socio dispone de navegación inferior en pantallas estrechas. Los paneles y formularios conservan encabezados, etiquetas y áreas de estado para que funcionen con teclado y tecnologías de asistencia.

La investigación adjunta orientó la separación entre gestión del centro y tareas del socio, la agenda y el registro de sesiones. El diseño y los recursos de la app se crean para App-Gym. El contenido ficticio de la demo se mantiene en ese entorno.

## Identidad y registro operativo

```mermaid
flowchart LR
    PWA["PWA · React y Vite"] --> API["API · Express"]
    API --> ID["Supabase Auth · UUID y sesión"]
    API --> APP["MySQL/MariaDB · datos operativos"]
    ID --> PROFILE["PostgreSQL · perfil privado"]
    API --> MEDIA["Supabase Storage · medios"]
    API --> STRIPE["Stripe · Checkout y Billing"]
    STRIPE --> API
    APP --> JOBS["Trabajador · cola persistente"]
```

La identidad de Supabase vincula el perfil mínimo, la cuenta operativa y sus asignaciones. La sede y los permisos aplicables se consultan en el servidor. Una membresía comercial relaciona a un socio con una tarifa y su estado de cobro. La asignación de rol determina los permisos en la sede.

| Grupo de datos | Relaciones |
| --- | --- |
| Organización | Sedes, cuentas por UUID, roles vigentes y asignaciones entre socio y entrenador |
| Cobro | Tarifas por sede, membresías, facturas, pagos, eventos Stripe y avisos |
| Agenda | Disponibilidad, excepciones, citas de socio y entrenador, recordatorios |
| Entrenamiento | Plantillas, versiones, ejercicios, asignaciones y registros de sesión |
| Bienestar | Recetas, ingredientes, raciones, planes, medidas y consentimiento |
| Comunidad | Historias privadas por sede, objetos en Storage, moderación e informes |
| Operación | Trabajos, entregas deduplicadas y auditoría |

## Matriz de autorización objetivo

La API aplica el permiso a cada operación junto con la sede y la relación pertinente. Las funciones condicionadas a permisos específicos se autorizan de forma explícita y se comprueban con diferentes identidades antes del despliegue. Esta matriz describe el alcance de diseño. Consulta el [contrato OpenAPI](openapi.yaml) y la [matriz de comprobaciones](VERIFICACION.md) para conocer las operaciones y recorridos cubiertos.

| Acción | Usuario | Entrenador | Administrativo | Superadmin |
| --- | --- | --- | --- | --- |
| Consultar información editorial aprobada | Sí | Sí | Sí | Sí |
| Gestionar citas | Solicitar y confirmar propuestas dirigidas; modificar o cancelar las propias | Confirmar solicitudes recibidas y proponer citas a socios asignados | Operación de su sede | Supervisión agregada |
| Gestionar rutinas | Consultar asignada y registrar sesión propia | Crear y asignar a socios vinculados | — | Configuración |
| Consultar medidas y fotos | Propias con consentimiento vigente | Socio asignado y permiso específico del socio | Permiso excepcional y auditado | Permiso excepcional y auditado |
| Gestionar recetas y planes | Consultar editoriales o asignados | Compartir aprobados, publicar un plan individualizado con atribución y permiso profesional | Editar contenido con permiso editorial | Configurar permisos |
| Acceder a facturas y cobro | Propios | — | Facturas, cobros y recordatorios de su sede | Configuración e informes agregados |
| Leer y publicar historias | Historias activas de su sede, publicar y eliminar las propias | Historias activas de su sede, publicar y eliminar las propias | Historias activas de su sede, publicar y eliminar las propias | Historias activas de su sede, publicar y eliminar las propias; moderar y ver ocultas |
| Gestionar sedes, roles y auditoría | — | — | Operación autorizada en su sede | Configuración y auditoría con MFA |

### Estados de cita

Las solicitudes del Usuario quedan en `pending_trainer` hasta que el entrenador confirme o rechace; las propuestas del Entrenador a un socio asignado quedan en `pending_member` hasta que el socio confirme o rechace. El destinatario puede responder desde el aviso personal o la agenda, y quien inició la solicitud puede retirarla antes de la respuesta. Ambos estados bloquean la franja para evitar reservas simultáneas. Una cita confirmada se puede reprogramar o cancelar por el Usuario de acuerdo con el plazo de cancelación de su sede.

En Ajustes, cada socio puede mostrar un QR que contiene únicamente su UUID de App-Gym, no una credencial. El entrenador puede escanearlo desde la agenda para seleccionar a ese socio y proponerle una cita. El escaneo se procesa en el navegador y las imágenes de la cámara no se envían ni se almacenan. Solo los socios asignados aparecen como seleccionables y la API vuelve a comprobar la asignación al enviar la propuesta. La propuesta genera un aviso dirigido a ese socio, y el QR no concede acceso a la cuenta.

## Privacidad y retención

Este esquema operativo necesita los datos y la revisión del responsable del gimnasio antes de entrar en producción. La información al socio debe identificar al responsable y el contacto, explicar finalidades, bases legales, plazos, destinatarios y ejercicio de derechos, y reflejar las prácticas efectivas de la aplicación. [RGPD, artículos 5, 6, 9 y 12 a 22](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807)

| Finalidad | Datos mínimos | Criterio de retención para aprobar |
| --- | --- | --- |
| Gestionar el socio, reservas y cuotas | UUID, contacto, sede, citas y referencias de facturación | Durante la prestación y por el plazo justificado de cada obligación que corresponda |
| Seguimiento de medidas | Mediciones iniciales de peso, cintura y altura, fotografías, fecha, unidades y versión del consentimiento | Las medidas iniciales se registran al alta con autorización explícita; las posteriores permanecen bajo la finalidad autorizada, con revocación y retirada del acceso |
| Historias | Autor, sede, objeto, publicación, estado y vencimiento | Visibilidad inicial de 24 horas, seguida de retirada de acceso y borrado del objeto por tarea |
| Avisos | Destinatario, canal, evento, fecha y estado de entrega | Hasta que deje de ser necesario para la bandeja y la comprobación de entregas |
| Auditoría | Acción, fecha, actor, recurso y motivo cuando proceda | Periodo aprobado de investigación, seguridad y cumplimiento |

Para la prestación de servicios, determina cuándo el tratamiento es necesario para ejecutar el contrato y cuándo existe una obligación aplicable para conservar registros. Evalúa si medidas, fotografías o registros dietéticos revelan información de salud. Documenta las condiciones aplicables del artículo 9 y la base del artículo 6 antes de recopilar esos datos. Si corresponde consentimiento explícito, registra finalidad y versión, permite revocarlo y conserva activas las funciones del socio que no dependan del seguimiento. [RGPD, artículos 6, 7 y 9](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807)

Para acceso y exportación, identifica la cuenta solicitante, limita el resultado a sus datos, entrega el fichero mediante acceso autenticado y registra el trámite. Para rectificación o borrado, permite identificar los registros afectados, confirma los objetos retirados y documenta cualquier dato cuya conservación sea obligatoria y cuyo acceso deba restringirse. Evita adjuntar datos privados o imágenes a los registros de diagnóstico. [RGPD, artículos 15, 16, 17, 18 y 20](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807)

Las búsquedas de ejercicios y alimentos se pueden resolver con términos o identificadores de catálogo. Los avisos deben mostrar descripciones genéricas en las vistas previas. Antes de liberar el sistema, realiza las pruebas de aislamiento, verificación de sesión, políticas de Storage y revocación recogidas en la guía de operación.
