# Prompt maestro para construir la biblioteca Fitness y Nutrición de App-Gym

## Instrucción de ejecución

Actúa como un equipo senior formado por una persona arquitecta full-stack, una persona entrenadora certificada, una persona dietista-nutricionista y una persona especialista en seguridad, accesibilidad, licencias de medios y pruebas end-to-end.

Trabaja directamente en el repositorio:

C:\Users\Rafael\Documents\ChatGPT\App-Gym-visual-variants

No te limites a redactar una propuesta. Inspecciona el repositorio, implementa el cambio completo, ejecuta las pruebas y deja el resultado funcional en código, datos, API, interfaz, migraciones, documentación y semillas. No pidas que se repita esta especificación. Si una decisión menor no está definida, elige la opción más segura y documenta la decisión.

Conserva los cambios existentes. Antes de editar, revisa git status, AGENTS.md, README.md, package.json, src/, server/, database/, docs/openapi.yaml, tests/ y los medios de public/. La aplicación existente usa React + Vite + TypeScript, Express, SQLite en demo local, MySQL/MariaDB en producción, Supabase para identidad y Storage, y roles Usuario, Entrenador, Administrativo y Superadmin. Mantén la interfaz en español, la moneda EUR, Europe/Madrid, la variante visual activa y los controles StyledSelect.

## Objetivo del producto

Construye una biblioteca editorial y una API de recomendaciones para asociar:

1. grupos musculares;
2. ejercicios con pesas, máquinas, bandas, peso corporal y modalidades sin equipamiento;
3. nivel Principiante, Moderado, Atleta y Élite;
4. objetivo: bajar de peso, mantener, subir de peso, ganar fuerza, crear resistencia, preparar un evento o disciplina, mejorar movilidad y lograr un objetivo concreto;
5. modalidad: fuerza, hipertrofia, potencia, resistencia, movilidad, circuito, carrera, ciclismo, deporte específico y recuperación activa;
6. duración, volumen, descansos, esfuerzo objetivo, progresión, alternativas y estimación de energía;
7. planes de comidas y recetas en español, con calorías, macronutrientes, ingredientes, pasos, preparación, sustituciones, alérgenos y medios;
8. una asignación versionada que pueda entregarse a una persona mediante una cita de la App.

La respuesta de la App no debe ser una lista aislada de ejercicios. Debe devolver un paquete coherente FitnessBundle con rutina, nutrición, recetas, medios, advertencias, fuentes y reglas de seguimiento.

## Principios de salud y alcance

- Publica ejemplos generales para personas adultas sanas. No presentes el contenido como diagnóstico, tratamiento ni dieta clínica.
- Las calorías objetivo son estimaciones editables, nunca una prescripción fija para todas las personas.
- Antes de calcular un objetivo personalizado solicita, si la persona lo autoriza, edad, sexo usado por la ecuación, peso, altura, actividad habitual, objetivo, experiencia, restricciones, alergias y disciplina/evento. Explica qué datos son opcionales y por qué se usan.
- Si faltan datos, devuelve rangos editoriales y el estado requiere_datos_para_personalizar.
- Marca para revisión profesional los casos de embarazo, lactancia, menor de edad, trastorno de la conducta alimentaria, enfermedad renal, diabetes, enfermedad cardiovascular, medicación relevante, lesión, dolor, síntomas o preparación competitiva avanzada.
- No uses lenguaje de promesa como “quema grasa localizada”. Un grupo muscular puede ser el foco de trabajo, pero el gasto energético pertenece a la sesión completa y depende de masa corporal, duración, intensidad, pausas, técnica y condición individual.
- Incluye calentamiento, vuelta a la calma, progresión gradual, descanso y alternativas de menor impacto.
- No fuerces entrenamientos Élite ni déficit calórico agresivo. El nivel será una etiqueta de experiencia y capacidad observada, no una identidad permanente.

## Investigación y fuentes

Antes de crear datos editoriales, consulta fuentes actuales y guarda cada fuente en un registro content_sources con URL, título, organización, fecha de consulta, tipo de licencia, alcance y qué dato justifica. Como mínimo, verifica:

- OMS, actividad física y fortalecimiento de los principales grupos musculares: https://www.who.int/initiatives/behealthy/physical-activity/
- CDC, actividad física de adultos: https://www.cdc.gov/physical-activity-basics/guidelines/adults.html
- ACSM, actualización 2026 de recomendaciones de entrenamiento de resistencia: https://acsm.org/resistance-training-guidelines-update-2026/
- Ecuación de Mifflin-St Jeor y sus límites: https://www.ncbi.nlm.nih.gov/sites/books/NBK278991/table/diet-treatment-obes.table12est/
- USDA FoodData Central API y licencia CC0: https://fdc.nal.usda.gov/api-guide/ y https://fdc.nal.usda.gov/download-datasets/
- ISSN, proteína y ejercicio: https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/
- wger API, ejercicios, rutinas y licencia de cada recurso: https://wger.readthedocs.io/en/latest/api/api.html
- Para el gasto energético por actividad, verifica una fuente de MET reconocida y guarda la versión consultada. No inventes un MET por ejercicio.

Distingue siempre entre fuente de evidencia o recomendación, fuente de composición nutricional, fuente del ejercicio o instrucción técnica, autoría de una imagen/GIF/vídeo/ilustración y contenido editorial propio de App-Gym.

No copies fotografías, GIFs, vídeos, recetas o textos protegidos sin permiso. No hagas hotlink de medios externos como solución permanente. Almacena source_url, creator_credit, license_code, attribution_text, checked_at y reuse_allowed. Si el permiso no está claro, deja el medio en pending_license_review, usa un placeholder propio y no lo publiques.

## Arquitectura funcional

Implementa una capa de catálogo independiente de los datos personales, pero integrable con la rutina y nutrición actuales. La fuente editorial debe ser versionada, repetible y exportable.

Adapta la persistencia existente sin romperla. Si la demo usa estado SQLite, añade las colecciones equivalentes. Si el entorno usa MySQL/MariaDB, crea una migración nueva y no edites destructivamente la migración inicial.

### Tablas o colecciones necesarias

#### fitness_muscle_groups

- id, slug, name_es, description_es, display_order, is_active.
- Incluye al menos cuerpo completo, piernas, glúteos, espalda, pecho, hombros, brazos, core, cardio/resistencia y movilidad.
- Permite que un ejercicio tenga un músculo principal y varios secundarios.

#### fitness_exercises

- id, slug, name_es, movement_pattern, primary_muscle_group, secondary_muscle_groups.
- modality: pesas, máquina, banda, peso corporal, cardio, movilidad o deporte.
- equipment, level_min, level_max, instructions_es, breathing_es, common_errors_es, safety_notes_es.
- sets_default, reps_min, reps_max, duration_seconds, rest_seconds, target_rpe_min, target_rpe_max.
- alternative_exercise_ids, contraindication_flags, energy_method.
- poster_media_id, demo_media_id, source_name, source_id, source_url, license_code, creator_credit, is_published.

#### fitness_workout_templates

- id, slug, name_es, description_es, level, goal, modality, muscle_group, days_per_week, session_minutes, warmup_minutes, cooldown_minutes.
- estimated_kcal_min, estimated_kcal_max, calorie_reference_weight_kg, calorie_method, progression_rule, safety_note, requires_professional_review.
- nutrition_bundle_id, version, status, published_at, created_by.
- Cada versión publicada es inmutable. Una edición crea una nueva versión.

#### fitness_workout_items

- workout_template_id, day_number, display_order, exercise_id.
- sets, reps_min, reps_max, duration_seconds, rest_seconds, target_rpe, tempo, load_guidance, instructions_override_es, alternative_exercise_id.
- Permite ejercicios por repeticiones o por duración, nunca ambos a la vez sin una regla clara.

#### nutrition_bundles

- id, slug, name_es, goal, level, training_context, calorie_basis, calorie_adjustment_min, calorie_adjustment_max.
- protein_g_per_kg_min, protein_g_per_kg_max, carbs_g_per_kg_min, carbs_g_per_kg_max, fat_g_per_kg_min, fat_g_per_kg_max.
- meal_count, hydration_note_es, pre_training_note_es, post_training_note_es, event_note_es.
- requires_professional_review, version, status, source_ids.

#### fitness_recipes

- id, slug, title_es, description_es, meal_type, servings, prep_minutes, cook_minutes.
- kcal_per_serving, protein_g, carbs_g, fat_g, fiber_g, nutrition_status, nutrition_source.
- allergen_codes, diet_tags, hero_media_id, step_media_ids, utensils_es, substitutions_es, status.
- Ingredientes normalizados con quantity, unit, grams, fdc_id y source_date.
- Pasos numerados con preparación, tiempo, utensilio y medio opcional.

#### fitness_bundle_matrix

- id, muscle_group_id, level, goal, modality, workout_template_id, nutrition_bundle_id.
- variant_code, priority, tags, is_published.
- Esta tabla debe representar de forma consultable la tabla vertical de grupos musculares y horizontal de niveles. La vista debe poder pivotar los datos para mostrar filas con grupos musculares, columnas con Principiante/Moderado/Atleta/Élite y celdas con varias variantes de rutina, objetivo, modalidad, duración, kcal estimadas, nutrición y recetas.

#### fitness_assignments

- id, site_id, member_id, trainer_id, appointment_id, bundle_id.
- Guarda workout_version_snapshot, nutrition_version_snapshot, starts_on, ends_on, status, assigned_at, reviewed_by y reviewed_at.
- La asignación debe conservar la fotografía histórica de lo que recibió la persona aunque el catálogo cambie.

#### fitness_media

- id, kind (image, gif, video, poster o step_image), path_or_url, alt_text_es, caption_es, source_url, creator_credit, license_code, attribution_text, reuse_allowed, status, checked_at.
- El GIF o vídeo debe tener una alternativa estática y una descripción textual accesible.

#### content_sources

- id, source_type, title, organization, url, license_code, accessed_at, notes y evidence_scope.

## Matriz editorial mínima

Genera datos semilla con suficiente variedad para que no se repita la misma sesión:

- al menos 10 grupos funcionales;
- los 4 niveles exactos Principiante, Moderado, Atleta y Élite;
- al menos 7 objetivos;
- al menos 6 modalidades;
- mínimo 3 variantes publicables por cada combinación grupo muscular + nivel + objetivo principal;
- variantes con pesas/máquinas, bandas y peso corporal o modalidad de resistencia;
- al menos 30 ejercicios técnicos con alternativas equivalentes;
- al menos 24 plantillas de rutina completas de 1 a 7 días;
- al menos 24 recetas propias en español, distribuidas entre desayuno, comida, cena y tentempié;
- al menos 6 paquetes de nutrición: reducción, mantenimiento, aumento, fuerza, resistencia y evento/competencia;
- al menos 3 variantes de menú para cada paquete, evitando que variar solo cambie el nombre.

Cada celda de la matriz debe poder responder qué músculo o capacidad se trabaja, qué nivel y objetivo cubre, qué ejercicios se hacen y en qué orden, cuántas series/repeticiones/segundos y descanso, qué alternativa existe, cuánto dura, cuál es el rango de kcal y cómo se calculó, qué plan nutricional se vincula, qué recetas y medios acompañan y qué advertencia, fuente y revisión profesional son necesarias.

No generes filas copiadas con cambios cosméticos. Usa patrones coherentes: una variante de piernas con peso corporal puede usar sentadilla a banco, zancada asistida y puente de glúteo; una de pesas puede usar sentadilla goblet, peso muerto rumano y step-up; una de resistencia puede usar intervalos de bicicleta o carrera. Cada progresión debe cambiar volumen, complejidad, descanso o densidad de forma explícita.

## Cálculo de calorías

Implementa dos niveles.

### Calorías de la sesión

- Calcula una estimación con MET verificado y duración:
  kcal = MET × 3,5 × peso_kg / 200 × minutos
- Devuelve kcal_min, kcal_max, reference_weight_kg, duration_min, met_min, met_max, calculation_method y uncertainty_note.
- Si no hay peso autorizado, muestra el rango editorial para el peso de referencia y pide introducir el peso para personalizar.
- No confundas calorías de la sesión con el déficit o superávit diario.

### Calorías del plan diario

- Para adultos con datos suficientes, usa Mifflin-St Jeor como estimación de gasto en reposo y un factor de actividad configurable. Guarda ecuación, datos de entrada y fecha de cálculo.
- mantenimiento parte de la estimación de gasto total.
- bajar de peso ofrece un ajuste prudente y editable, por ejemplo -250 a -600 kcal/día, con límites y revisión profesional cuando proceda.
- subir de peso ofrece un superávit moderado editable, por ejemplo +150 a +300 kcal/día, y revisa la evolución.
- resistencia y evento priorizan disponibilidad energética y carbohidratos alrededor del entrenamiento; no impongas un déficit agresivo.
- Redondea la salida a múltiplos de 25 o 50 kcal, conserva el valor interno y muestra que es una estimación.
- Nunca muestres un objetivo calculado con datos incompletos como si fuera exacto.

## Macronutrientes y recetas

- Usa el peso corporal solo con consentimiento y con control de acceso.
- Como referencia editorial para personas que entrenan, permite un rango de proteína de 1,4–2,0 g/kg/día, documentando la fuente y el carácter orientativo.
- Ajusta carbohidratos al volumen y modalidad. Para resistencia o evento, muestra el rango como guía y exige revisión profesional en cargas altas.
- No conviertas una proporción de macros en diagnóstico ni prohíbas alimentos sin motivo.
- Calcula cada receta por ingrediente y ración a partir de FoodData Central cuando exista fdc_id. Guarda cantidad, unidad, ID, fuente y fecha.
- Recalcula calorías y macros al cambiar raciones. Comprueba consistencia energética aproximada y marca nutrition_status = review si faltan datos.
- Alérgenos desconocidos deben mostrar Información pendiente de revisión; no los presentes como ausencia de alérgenos.
- Incluye recetas con imagen del plato terminado y, cuando sea posible, imágenes por pasos. Cada medio debe tener alt text en español y procedencia.

## API

Amplía server/ con un módulo separado, por ejemplo server/fitness-library.ts, e intégralo en el servidor existente. Usa Zod en todos los parámetros, no expongas errores internos y conserva el aislamiento por sede.

Implementa como mínimo:

- GET /api/v1/fitness/library: filtros muscleGroup, level, goal, modality, equipment, durationMax, kcalMin, kcalMax, includeMedia, page y pageSize. Devuelve la matriz, catálogos y fuentes paginados.
- GET /api/v1/fitness/library/:bundleId: devuelve rutina, ejercicios, alternativas, nutrición, recetas, medios, fuentes y advertencias.
- GET /api/v1/fitness/recommendations: recibe preferencias y datos autorizados. Devuelve al menos 3 variantes ordenadas por ajuste, explicando los criterios sin usar una puntuación opaca como única razón.
- GET /api/v1/fitness/export?format=json|csv: solo para Entrenador, Administrativo con permiso de publicación o Superadmin; exporta datos editoriales, nunca datos de salud de socios.
- POST /api/v1/fitness/assignments: solo Entrenador con socio asignado o rol autorizado. Recibe memberId, bundleId, appointmentId, fechas y nota. Verifica sede, asignación, consentimiento y que el paquete esté publicado.
- GET /api/v1/fitness/assignments: el socio solo ve sus asignaciones; el entrenador solo las de socios asignados; el superadmin respeta el alcance permitido.
- PATCH /api/v1/fitness/assignments/:id/status: permite marcar assigned, in_progress, completed o cancelled con auditoría.
- POST /api/v1/fitness/recalculate: recalcula calorías y nutrición solo de contenido editorial o de la propia asignación autorizada; nunca acepta macros finales ciegamente desde el navegador.
- GET /api/v1/fitness/media/:id: sirve solo medios publicados o URLs breves autorizadas. No conviertas una URL enviada por el usuario en un proxy abierto.

Integra el paquete con la API existente:

- una rutina asignada debe aparecer en el dashboard y en Entrenamiento;
- las recetas vinculadas deben alimentar el plan semanal, respetando horarios editables;
- una cita puede transportar fitnessAssignmentId o una referencia a la versión asignada;
- enviar una cita o asignación debe crear un aviso in-app idempotente;
- el socio debe ver el paquete antes de la cita si tiene permiso;
- al cambiar el catálogo no se altera una asignación histórica;
- las llamadas a proveedores externos deben estar en servidor, con timeout, caché compatible, límites, validación de respuesta y fallback local.

## Interfaz

Crea o extiende la interfaz sin romper la variante visual activa.

### Entrenador y Superadmin

- Vista Biblioteca Fitness con búsqueda, filtros y tabla matriz.
- Filas de grupos musculares y columnas de dificultad.
- Dentro de cada celda, tarjetas de variantes con objetivo, modalidad, duración, kcal, equipamiento, nivel y estado de revisión.
- Editor de rutina por días con botones accesibles para subir y bajar ejercicios.
- Editor de nutrición con rangos de kcal y macros, recetas, alérgenos y fuentes.
- Selector de medios con licencia visible y validación de alt text.
- Botón Vista previa para el socio y botón Asignar a una cita.
- No permitas publicar contenido con medios sin licencia comprobada, datos nutricionales sin fuente o ejercicios sin instrucciones y alternativa.

### Usuario

- Vista Mi plan con objetivo, nivel, rutina del día, tiempo, descanso, esfuerzo y alternativas.
- Cada ejercicio muestra imagen o GIF autorizado, poster estático, instrucciones, errores comunes, alt text y botón de pausa.
- Muestra kcal como estimación, unidad, peso de referencia y rango.
- Vista Nutrición con kcal objetivo, rango, macronutrientes, recetas, raciones, preparación, sustituciones y alérgenos.
- Vista Cita con el paquete asignado, fecha, entrenador, versión y estado.
- Permite guardar, valorar y ocultar recetas, sin usar preferencias para cambiar una asignación profesional sin registro.
- Incluye estados de carga, error, sin datos, sin conexión, permiso insuficiente y revisión pendiente.
- Respeta teclado, lector de pantalla, foco visible, contraste WCAG 2.2 AA, captions y prefers-reduced-motion.

## Seguridad, privacidad y licencias

Aplica el patrón de mínimo privilegio y el modelo de seguridad ya usado en el proyecto:

- autentica y autoriza cada endpoint;
- verifica siempre siteId, propietario, asignación de entrenador y estado de usuario;
- valida tamaño, formato, enums, URLs, fechas, IDs y arrays con Zod;
- no uses SQL concatenado ni permitas que filtros construyan consultas sin parámetros;
- no muestres nombres, peso, altura, cintura, macros personales ni historial de salud a roles sin permiso;
- guarda consentimiento, propósito, versión del aviso, fecha y revocación;
- permite exportar, rectificar y borrar datos personales conforme al flujo existente;
- registra auditoría de publicación, revisión, asignación, recálculo y acceso privilegiado;
- limita rate de recomendaciones, exportación y recálculo;
- evita que una URL de media proporcionada por el cliente habilite SSRF;
- no guardes claves de USDA ni secretos en el repositorio o en el navegador;
- escapa contenido editorial y no uses innerHTML con datos de usuarios;
- ejecuta npm audit sobre el lockfile y no uses npm audit fix --force automáticamente.

## Datos y exportaciones

Entrega todos estos artefactos:

1. migración SQL versionada o cambio equivalente para SQLite/MySQL;
2. semillas repetibles, sin datos reales, con IDs estables;
3. data/fitness-library.json como contrato portátil;
4. CSV o libro XLSX con:
   - Matriz: grupos en vertical y niveles en horizontal;
   - Rutinas: ejercicios, series, repeticiones, descanso, esfuerzo, duración y kcal;
   - Nutricion: objetivos, kcal, macros, reglas y advertencias;
   - Recetas: ingredientes, pasos, raciones, kcal y alérgenos;
   - Medios: imagen/GIF/poster, alt text, autor, licencia y URL;
   - Fuentes: fuentes consultadas y alcance;
   - Checks: conteos, duplicados, referencias rotas y contenido sin licencia.
5. adaptación de docs/openapi.yaml;
6. documentación de instalación, importación, actualización del catálogo y exportación;
7. inventario de licencias y atribuciones;
8. pruebas automáticas y evidencia de ejecución.

En la hoja, usa números reales, filtros, cabeceras congeladas, formato legible, notas de fuente junto a los datos y sin convertir kcal o macros en texto. No uses una hoja como única fuente de verdad: el JSON/API debe poder reconstruir la misma información.

## Pruebas obligatorias

Añade pruebas unitarias, API y E2E para:

- cargar la matriz y encontrar los 4 niveles exactos;
- comprobar que cada grupo activo tiene variantes publicadas;
- comprobar que no hay bundle sin rutina, nutrición, fuente o licencia de medio;
- verificar filtros combinados y paginación;
- verificar el cálculo de kcal de sesión con dos pesos y dos duraciones;
- verificar Mifflin-St Jeor con datos completos, datos ausentes y estado de revisión;
- verificar recálculo por raciones y consistencia de macros;
- impedir que un Usuario publique, exporte contenido editorial o asigne a otro socio;
- impedir que un Entrenador vea o asigne a una persona de otra sede o no asignada;
- verificar que una asignación crea rutina, comidas y aviso idempotente;
- verificar que la versión histórica no cambia al publicar una revisión nueva;
- verificar citas superpuestas o inválidas según las reglas existentes;
- verificar imágenes, GIFs, posters, alt text y fallback estático;
- verificar CSV/JSON/XLSX y que no se filtran datos personales;
- verificar que el proveedor externo caído no rompe el catálogo local;
- verificar límites de tamaño, entradas inválidas, URL no permitida y errores genéricos;
- verificar la interfaz en móvil, tableta y escritorio, incluido teclado y reduced motion.

Ejecuta y corrige hasta que pasen:

~~~powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
~~~

Si una prueba externa, un dispositivo físico, Supabase hospedado, MySQL/MariaDB real, USDA con clave real o un proveedor de medios no está disponible, no lo marques como verificado. Deja PENDIENTE DE VERIFICACIÓN EXTERNA con el paso exacto para completarlo.

## Criterios de aceptación funcional

La entrega solo está terminada cuando una persona con rol Entrenador puede:

1. abrir la biblioteca;
2. elegir grupo muscular, nivel, objetivo, modalidad y equipamiento;
3. comparar al menos tres variantes congruentes;
4. abrir los ejercicios con imagen/GIF o poster y alternativa;
5. revisar kcal, duración, esfuerzo, nutrición, recetas, preparación, alérgenos y fuentes;
6. ajustar datos permitidos y guardar una nueva versión;
7. asignar el paquete a una cita de un socio autorizado;
8. generar aviso y dejar la versión histórica;
9. comprobar que el socio recibe la rutina y el menú en su dashboard;
10. registrar la sesión y ver el progreso sin que se expongan datos a otra cuenta.

Entrega un resumen final con archivos creados o modificados, endpoints y permisos, número de grupos/niveles/objetivos/variantes/ejercicios/recetas/medios, fuentes y licencias, pruebas ejecutadas, qué fue verificado localmente, qué queda pendiente de verificación real y cualquier decisión editorial o limitación de nutrición.

No afirmes que el sistema está listo para producción si solo pasó pruebas locales. Distingue siempre demo local, integración aislada, proveedor externo real y dispositivo físico.

