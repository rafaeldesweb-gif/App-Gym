# Inventario de recursos

| Recurso | Origen y uso |
| --- | --- |
| `gym-hero.webp`, `gym-training.webp`, `gym-coaching.webp` | Imágenes originales generadas con OpenAI ImageGen para una sede ficticia. La portada identifica el material de demostración. |
| `gym-demo.mp4`, `gym-demo.es.vtt` | Montaje silencioso de las tres imágenes del centro y subtítulos descriptivos escritos para App-Gym. El vídeo se codificó en H.264. |
| `recipe-cover.webp`, `recipe-prep.webp` | Imágenes generadas con OpenAI ImageGen del plato terminado y de los ingredientes. Muestran contenido editorial ficticio. |
| `{sentadilla,remo,plancha}-{inicio,final,demo}.webp` | Ilustraciones originales generadas con OpenAI ImageGen, con dos posiciones estáticas y una secuencia alternada. Pendientes de revisión por un entrenador antes de publicarse como instrucción profesional. |
| `icons/icon-192.png`, `icon-512.png`, `icon-maskable.png` | Marca de pulso de App-Gym trazada para la aplicación. |
| Iconos de la interfaz | Lucide, licencia ISC. [Licencia](https://lucide.dev/license) |
| Tabla local de composición | USDA FoodData Central, CC0. [Catálogos y composición](CATALOGOS.md) |
| Medios Fitness de la semilla | `fitness:media` convierte las secuencias propias de sentadilla, remo y plancha en GIF explicativos; `fitness_media` conserva alt text, crédito, licencia, fecha y estado. En producción se suben al bucket privado `gym-fitness`. |

Las imágenes fuente de demostración se generaron con la herramienta integrada; las secuencias GIF se regeneran desde esos medios con `npm run fitness:media`. No representan instalaciones, personal ni socios reales. Los adjuntos HTML de investigación se utilizaron como referencia de mercado. Los SQL aportados se conservaron como migraciones iniciales. Registra por cada nuevo medio el titular, los derechos autorizados, la fecha y el alcance de publicación.
