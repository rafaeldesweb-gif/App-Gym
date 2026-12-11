# Pendiente: catálogo de 300 recetas

## Estado al 11 de diciembre de 2026

- Se ha descargado `data/external/forkue-recipe-cards.json` como fuente de trabajo.
- La fuente contiene 2.672 recetas, calorías, macros, ingredientes, tiempos, raciones, curso, dieta y metadatos de licencia.
- La fuente separa la atribución por receta y marca las imágenes reutilizables; no se incorporan automáticamente fotografías de terceros.
- Hay suficientes recetas para distribuir 75 por sección: Desayunos, Almuerzos, Meriendas y Cenas.
- Las 375 fichas ya están creadas en `data/fitness-recipes-375.json`: 75 Desayunos, 75 Almuerzos, 75 Comidas, 75 Meriendas y 75 Cenas. Se muestran con el texto `Foto` hasta que exista una fotografía propia.
- La normalización editorial de los pasos completos y las fotografías originales de App-Gym quedan pendientes.

## Próxima renovación

El proceso de renovación deberá:

1. Conservar la URL y atribución CC BY 4.0 de Forkue en cada ficha.
2. Obtener o redactar los pasos completos desde una fuente con licencia verificable.
3. Calcular o validar calorías y macros usando USDA FoodData Central.
4. Generar 300 fotografías originales de App-Gym, una por receta, con licencia propia de App-Gym.
5. Subir las fotografías al bucket privado `gym-fitness` y los registros a `fitness_recipes`, `fitness_recipe_ingredients`, `fitness_recipe_steps` y `fitness_media`.
6. Ejecutar `npm run fitness:sync -- --dry-run` y después `npm run fitness:sync` con las credenciales de Supabase del entorno.

No se deben publicar recetas o fotografías si falta la licencia, la atribución o la información nutricional mínima.
