# Radar de Prensa Nacional

Observatorio de prensa digital en React y Vite. Noticias y Analítica usan el mismo corpus de publicaciones originales.

## Recolección y publicación

El recolector usa la biblioteca estándar de Python 3.12 o posterior. El catálogo de doce medios está en `scripts/fuentes.json`. Consulta los canales, mapas y listados públicos de cada medio, aplica sus reglas de `robots.txt` y deduplica por URL dentro de cada fuente. Registra las rutas con problemas para poder revisar la cobertura. Una fecha sin hora conserva precisión de día.

```sh
python scripts/recolectar.py --from-date 2026-11-16 --to-date 2026-11-29
python scripts/recolectar.py --daily
python scripts/recolectar.py --assess-existing
```

La ejecución diaria usa fechas de Bolivia y vuelve a revisar el día anterior para recuperar las publicaciones posteriores al corte. El recolector guarda el corpus completo en `data/noticias.json` y genera el archivo `public/datos/noticias.json` que consume la web. El archivo público contiene titulares, enlaces, fechas, metadatos de clasificación y resultados de la minería. El cuerpo de las noticias, sus bajadas y los diagnósticos de recolección se guardan en el corpus privado.

El sitio se construye con `pnpm build` y el workflow `publicar.yml` despliega el directorio `dist` en GitHub Pages. El workflow `deploy/recolectar.yml` se instala como `.github/workflows/recolectar.yml` en el repositorio privado. La recolección está programada para las 23:30 de Bolivia. Al terminar, guarda el corpus completo en el repositorio privado y sincroniza `public/datos/noticias.json` con `eliasdelcastillo-core/radar-de-prensa-nacional` mediante una clave de despliegue. El secreto predeterminado es `RADAR_PUBLIC_DEPLOY_KEY` y la variable de Actions `RADAR_DEPLOY_SECRET_NAME` permite señalar una clave ya configurada con otro nombre. La sincronización activa GitHub Pages. La opción manual `publish_only` permite volver a publicar el corpus guardado.

Para generar el JSON público desde el corpus guardado, ejecuta `python scripts/recolectar.py --project-existing`. Incluye esa proyección al publicar la primera versión con este esquema.

## Arranque local

Con Node.js 22.12 o posterior y pnpm:

```sh
pnpm install
pnpm run dev
```

La dirección es `http://localhost:5000`. `pnpm build` genera la versión estática en `dist/`.

En Windows, Node.js y pnpm deben estar disponibles en el `PATH` de tu usuario. Si acabas de instalarlos, cierra VS Code por completo y vuelve a abrirlo para que la terminal integrada herede el cambio.

## Dimensiones de Analítica

Los agregados usan las publicaciones que coinciden con los filtros globales. Los selectores dentro de los gráficos acotan la vista correspondiente. El recolector usa reglas para identificar temas, subtemas, menciones y señales de tono.

- **Búsqueda.** Cada palabra escrita debe aparecer completa en el titular. Se ignoran mayúsculas y tildes, y se conserva la distinción entre ñ y n. El buscador se puede combinar con los demás filtros.
- **Departamento.** El filtro aplica a Noticias y a los cuatro módulos de Analítica. Incluye cada publicación que menciona por nombre el departamento elegido en su título, subtítulo o cuerpo disponible. Cada publicación puede corresponder a varios departamentos y cuenta una vez por selección. El JSON público indica en qué campos hubo menciones.
- **Período personalizado.** La fecha inicial y la final se incluyen. El rango se aplica desde el filtro principal y las series se grafican dentro del período disponible en el corpus.
- **Volumen de cobertura.** El gráfico de líneas muestra el total, todos los temas en paralelo o un tema específico. Cuenta notas por día, semana de lunes a domingo o mes calendario en `America/La_Paz`. Los grupos inicial y final pueden ser parciales según las fechas seleccionadas. Los días sin coincidencias aportan cero.
- **Agenda mediática.** Desglosa los subtemas de cada tema principal. Una nota puede contar en varios subtemas cuando cada uno tiene una señal en el titular o subtítulo, o al menos dos señales distintas en el cuerpo. La evolución temática permite consultar publicaciones o participación. Su vista «Cambios en la agenda» usa las mismas dos ventanas consecutivas de hasta siete días que el cuadro de cambios. Un tema es emergente si tenía cero notas en la primera ventana y aparece en la segunda. La pérdida de relevancia se mide en puntos porcentuales de participación. El cuadro requiere publicaciones en ambas ventanas.
- **Actores.** La frecuencia cuenta una vez cada actor por publicación y la matriz la desglosa por tema. La lista de adjetivos calificativos usa titulares, subtítulos y cuerpos disponibles. Agrupa las flexiones reconocidas por lema y cuenta una vez cada adjetivo por nota. El selector de tipo de actor limita la lista a las publicaciones que mencionan a algún actor de ese tipo.
- **Sentimiento.** Evalúa todas las publicaciones mediante señales de tono en el título, el subtítulo y el cuerpo disponible. Las proporciones incluyen las notas con polaridad positiva o negativa. El módulo muestra aparte el total con evidencia insuficiente y cuántas se evaluaron con el título y el subtítulo disponible. Cada polaridad lista los subtemas principales de sus notas. Las emociones identificadas en el texto se pueden consultar en conjunto, por polaridad o por subtema y polaridad. Cada emoción cuenta una vez por nota.

El clasificador de sentimiento puntúa expresiones emocionales y resultados informados. Prioriza el título, el subtítulo y las señales claras al comienzo del cuerpo. Identifica la gravedad de un hecho, la valoración de un gesto y las advertencias expresas de riesgo. La negación se interpreta dentro de la frase y los contrastes dan prioridad a la afirmación principal. Las preguntas y los posibles desenlaces carecen de puntuación por sí solos. El umbral de polaridad exige una diferencia mínima de dos puntos y del 20 % de la puntuación combinada.

El detector de adjetivos usa un modelo contextual entrenado con [Universal Dependencies Spanish-AnCora, versión 2.17](https://github.com/UniversalDependencies/UD_Spanish-AnCora/tree/r2.17), derivado de M. Taulé, M. A. Martí y M. Recasens (2008), «AnCora: Multilevel Annotated Corpora for Catalan and Spanish», LREC 2008. Los pesos y el léxico derivados se distribuyen bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). El modelo se puede regenerar con `python scripts/entrenar_adjetivos.py /ruta/es_ancora-ud-train.conllu`. La detección es automática y aplica reglas para excluir gentilicios, determinantes y usos relacionales frecuentes.

## Conectar el backend

Crea `.env.local` y configura `VITE_API_BASE_URL=/api` cuando el mismo servidor atienda la web y la API. En desarrollo puede apuntar a la URL del backend, que deberá permitir el origen `http://localhost:5000` si usa otro puerto. Reinicia Vite después del cambio. Las variables `VITE_` son públicas y solo deben contener configuración del cliente.

El adaptador de `src/data/observatory.js` consulta `GET /api/v1/overview` con `page` y `limit`, más los filtros presentes `q`, `days`, `from`, `to`, `source`, `topic` y `department`. `days` es una ventana de días calendario contada hacia atrás desde el último día del corpus, en `America/La_Paz`. Para un período personalizado se envían `from` y `to` en formato `YYYY-MM-DD` y se incluyen ambos días en esa zona horaria. `days` se omite para un rango personalizado. El backend valida los parámetros, consulta PostgreSQL y devuelve estos campos.

| Campo | Contenido |
| --- | --- |
| `window` | Rango disponible `{ from, to }` en fechas ISO `YYYY-MM-DD`; `null` si el corpus está vacío. |
| `facets` | `{ sources, topics }`. Los medios y temas proceden del corpus. |
| `articles` | Página ordenada por fecha descendente. Cada registro incluye `id`, `title`, `summary`, `source`, `topic`, `publishedAt` ISO con zona, `departmentMentions` y un `url` HTTP(S) opcional. El titular enlaza directamente a esta URL cuando está disponible. |
| `total` | Cantidad de publicaciones que cumplen los filtros, antes de paginar. |
| `newsTotal` | Cantidad mostrada en Noticias, antes de paginar. Si hay una selección de Sentimiento, se aplican `polarity` (`positive` o `negative`), `sentimentTopic` y `sentimentSubtopic` a `newsTotal` y `articles`. `total` y `analytics` siguen reflejando los filtros generales. |
| `analytics` | Agregados detallados abajo, calculados sobre todas las coincidencias. |

| Campo de `analytics` | Contenido |
| --- | --- |
| `sourceCount`, `topicCount` | Conteos de medios y temas distintos. |
| `daily` | `{ date, count, topics, sentiment }` por día calendario en orden ascendente, incluidos los días con cero coincidencias. `topics` cuenta por tema y `sentiment` contiene los conteos positivo y negativo. |
| `topics`, `terms` | Listas `{ label, count }` en orden descendente de frecuencia. |
| `subtopics` | Por tema principal, una lista `{ label, count }` con los subtemas detectados. |
| `actors` | `{ mentions, adjectives, articleMentions }`. `mentions` contiene `{ id, label, count, topics }` por actor monitoreado. `adjectives` cuenta los adjetivos `{ label, count }` de toda la selección. `articleMentions` incluye `{ topic, actors, adjectives }` por publicación con actores y permite cruzar los adjetivos con las menciones sin duplicar publicaciones. |
| `sentiment` | `{ counts, emotions, headlineOnly, breakdown }`. `headlineOnly` cuenta las notas evaluadas con el título y el subtítulo disponible. `breakdown` agrupa `emotions` y `subtopics` por `positive` y `negative`. Cada subtema contiene `{ id, label, topic, count, emotions }` y cada emoción contiene `{ label, count }`. |

Los conteos de polaridad tienen la forma `{ positive, negative }`. Las listas con `count` siguen el orden descendente. La proyección pública conserva `sentiment` como `positive`, `negative` o `null` cuando la evidencia es insuficiente. Incluye `subtopic`, `sentimentSource` y `emotions` para Sentimiento, `subtopics` para Agenda y `adjectives` para Actores.

`departmentMentions` contiene los nombres de los departamentos como claves y listas con `title`, `subtitle` o `text` como valores. El backend aplica `department` a las menciones y `q` a palabras completas del titular antes de calcular agregados y paginar. El cliente cancela las solicitudes obsoletas. Sin `VITE_API_BASE_URL`, el adaptador lee el JSON de la publicación estática.
