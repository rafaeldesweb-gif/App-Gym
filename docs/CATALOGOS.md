# Catálogos de ejercicios y alimentos

## wger

El 8 de diciembre de 2026 se realizaron dos lecturas del catálogo público `/api/v2/exerciseinfo/` con `language=4`, `limit=2` y desplazamientos `0` y `2`. El proveedor devolvió un contador de 982 fichas y un enlace de paginación en ambas peticiones. Tres de las primeras cuatro fichas ofrecían un nombre en español. Las fichas de esa muestra declaraban Creative Commons Atribución-CompartirIgual 3.0 o 4.0 en el nivel del ejercicio. La traducción y la imagen pueden tener campos propios de licencia y autor. La traducción 2565 declaraba el autor `wgerjhn` y el registro de imagen 570 presentaba vacío el campo de autor. [API oficial de wger](https://wger.readthedocs.io/en/latest/api/api.html) · [Página 1 consultada](https://wger.de/api/v2/exerciseinfo/?language=4&limit=2) · [Página 2 consultada](https://wger.de/api/v2/exerciseinfo/?language=4&limit=2&offset=2)

Las rutinas de la demostración son editoriales. Las instrucciones y medios que se vayan a publicar con fines de guía requieren una revisión técnica del entrenador. Para importar un recurso del catálogo externo, registra la ficha, la licencia concreta del recurso y su atribución antes de usarlo dentro de una rutina.

## FoodData Central

La selección local corresponde a **USDA FoodData Central, SR Legacy**, publicada el 1 de abril de 2019 y comprobada mediante la API el 8 de diciembre de 2026. Estos datos se publican bajo CC0. Los valores se expresan por 100 g comestibles del alimento específicamente descrito. [FoodData Central](https://fdc.nal.usda.gov/api-guide/)

| FDC ID | Alimento | Energía kcal | Proteína g | Carbohidratos g | Grasa g |
| --- | --- | ---: | ---: | ---: | ---: |
| 173757 | Garbanzos maduros, hervidos sin sal | 164 | 8,86 | 27,42 | 2,59 |
| 168878 | Arroz blanco enriquecido de grano largo, cocido | 130 | 2,69 | 28,17 | 0,28 |
| 170108 | Pimiento rojo dulce, crudo | 26 | 0,99 | 6,03 | 0,30 |

Para estimar por ración, multiplica cada nutriente por los gramos del ingrediente divididos entre 100, suma los aportes y divide por las raciones base de la receta. Redondea energía a unidades enteras y macronutrientes a una cifra decimal. El cambio proporcional de cantidades mantiene el valor por ración. El peso de un alimento crudo puede diferir del peso cocido. Revisa la versión del alimento si sustituyes ingredientes.

Open Food Facts y Tiny Plates quedan como fuentes candidatas para usos concretos de consulta y atribución. Una futura incorporación debe conservar la capacidad de acceder al recetario editorial en caso de caída de los proveedores.
