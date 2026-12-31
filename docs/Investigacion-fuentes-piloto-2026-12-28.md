# Investigación exploratoria de fuentes y piloto de ingesta — 28 de diciembre de 2026

> **Registro histórico de investigación, no especificación vigente del producto.** Este ensayo se ejecutó antes de la aplicación en Go. Sus resultados no demuestran continuidad operativa a largo plazo, precisión meteorológica ni cobertura completa del municipio. Para el comportamiento implementado, consultar [README](../README.md), [Informe 06](Informe-06.md) e [Informe 0.3.1 del radar](Informe-031.md).

## Propósito y alcance

Antes de desarrollar Tiempo Popayán se evaluó si era posible **recuperar y agrupar datos meteorológicos públicos ya existentes**, sin instalar sensores ni replicar la infraestructura científica de SIATA. El objetivo del producto es facilitar la consulta ciudadana y distinguir observaciones, pronósticos, alertas y productos remotos. La investigación favoreció una integración pequeña, con trazabilidad de fuentes y comunicación explícita de datos faltantes o antiguos.

El laboratorio se realizó en Ubuntu 24.04 (WSL2), con Python 3.12 y SQLite 3.45. El recolector experimental de Python es **distinto del servicio en Go** y utiliza una base de datos con esquema incompatible: no es origen de migración ni dependencia de producción.

Se ejecutó una primera consulta de las siete fuentes y, a continuación, un seguimiento corto aproximadamente entre las 14:20 y las 16:56, hora colombiana (28 de diciembre). La ejecución fue detenida manualmente. Se descartó ampliar ese ensayo a 24 horas; por ello no permite inferir una disponibilidad mensual, estacional ni anual.

## Resultados verificables del ensayo

- **12 pruebas unitarias superadas** en el laboratorio de Python (parsing, marcas temporales, deduplicación, respuestas parciales y errores).
- **83 ciclos por fuente** en total (7 iniciales y 76 durante el seguimiento), con **77 ciclos correctos** y **6 HTTP 404**, todos de una **ruta experimental de radar compuesto**. La tasa de 77/83 (92,8 %) es una proporción de ese ensayo, **no un SLA**; excluyendo la ruta errónea, 77/77 ciclos respondieron correctamente.
- **103 solicitudes HTTP** registradas, distintas de los 83 ciclos porque determinadas fuentes requieren varias solicitudes.
- **3.443 ítems únicos** almacenados; **44 cuerpos de respuesta** comprimidos. SQLite informó `PRAGMA integrity_check = ok` tras la primera consulta y `PRAGMA quick_check = ok` al cerrar el ensayo; la verificación inicial de huellas SHA-256 fue **11/11**. No se verificaron posteriormente las 44 huellas en esa misma comprobación.
- No se observaron revisiones de ítems (`revised=0`) durante la muestra; esto no demuestra que los proveedores nunca revisen registros.

| Fuente piloto | Ciclos correctos / totales | Ítems únicos al cierre | Naturaleza y conclusión |
|---|---:|---:|---|
| IDEAM estaciones (`ideam_stations`) | 6/6 | 782 | Observaciones de cuatro estaciones del municipio; datos medidos, pero sin zona horaria confirmada en la fecha de origen. |
| METAR SKPP (`metar_skpp`) | 17/17 | 14 | Observaciones aeroportuarias, en la muestra aproximadamente horarias. |
| Open-Meteo (`open_meteo`) | 3/3 | 48 | **Horas de pronóstico**, no mediciones reales; repetir las mismas horas no representa nueva publicación de modelo. |
| GOES-19 C13 (`goes19_c13`) | 17/17 | 23 | **Metadatos de objetos NetCDF**, no imágenes descargadas ni interpretadas sobre Popayán; durante el ensayo se observaron objetos nuevos a intervalos cercanos a 10 min. |
| Alertas IDEAM CAP (`ideam_cap`) | 33/33 | 33 | **Entradas nacionales de un feed**; no se comprobó que correspondieran a alertas específicas para Popayán. |
| Radar RAW Munchique (`radar_archive`) | 1/1 | 2.543 | **Metadatos de objetos históricos**, no 2.543 volúmenes descargados o decodificados; solo se muestreó una vez. |
| Radar compuesto experimental (`radar_composite_experimental`) | 0/6 | 0 | La URL probada devolvió HTTP 404; **no significa que el radar compuesto oficial no exista o no pueda usarse**. |

Los conteos son de ítems únicos conservados y **no** sumas de lecturas meteorológicas comparables: mezclan observaciones, horas pronosticadas, índices CAP y metadatos de ficheros. El ensayo breve aportó 194 nuevos ítems además de los 3.249 de la primera ronda.

### Observaciones IDEAM localizadas

La consulta filtrada al municipio identificó **cuatro estaciones automáticas**, no 23 estaciones. Las 23 agrupaciones corresponden a pares estación/sensor.

| Estación | Código externo | Sensores con datos | Observaciones |
|---|---|---:|---:|
| El Tablazo | `0026015010` | 8 | 329 |
| Arrayanales | `0026015040` | 7 | 286 |
| Puente Carretera | `0026027200` | 4 | 119 |
| Molinos | `2601700104` | 4 | 48 |
| **Total** | | **23 pares** | **782** |

Las cuatro tuvieron registros de **precipitación acumulada en intervalos nominales de diez minutos** (279 observaciones en conjunto). El Tablazo y Arrayanales aportaron también temperatura, humedad y viento; El Tablazo aportó presión; Puente Carretera y Molinos aportaron niveles hidrológicos. Esos intervalos describen **la medición**, no garantizan una publicación pública cada diez minutos. Las coordenadas y variables están también en [catalog.json](../catalog.json).

### Frescura y semántica temporal

- GOES-19 C13: en 17 ciclos válidos se registró una antigüedad de la escena más reciente entre aproximadamente **28 y 441 s**, medida contra la marca temporal extraída del objeto. Esto **no** acredita que el producto sea precipitación medida en superficie.
- METAR SKPP: la antigüedad observada fue aproximadamente **441–3.643 s**; reportes recientes aparecieron de forma aproximadamente horaria.
- IDEAM: `fechaobservacion` se entregó como fecha **sin zona horaria explícita**. El prototipo conservó el texto y dejó `event_at` sin normalizar en sus 782 registros. Por tanto, **no se calculó una latencia fiable** de publicación para IDEAM.
- El dato más reciente del índice RAW de Munchique en esa consulta estaba fechado **2026-12-28 04:58:19 UTC**; no se probó el retardo de una secuencia completa. Los objetos se usaron como evidencia de **acceso a histórico**, no como radar en directo.
- Las entradas CAP incluyen `effective` y `expires`, pero un índice nacional no equivale a una alerta vigente en Popayán. El filtrado por zona debe hacerse sobre la información oficial de la alerta.
- Para pronósticos, la hora de validez no identifica por sí sola la **hora de inicialización del modelo**; no debe confundirse una consulta correcta con un modelo actualizado.

## Fuentes y acceso evaluados

| Producto | Acceso público investigado |
|---|---|
| Observaciones de estaciones IDEAM y terceros | [Socrata / Datos Abiertos](https://www.datos.gov.co/d/57sv-p2fu) |
| Catálogo de estaciones IDEAM | [Datos Abiertos](https://www.datos.gov.co/d/hp9r-jxuu) |
| METAR del aeropuerto SKPP | [NOAA Aviation Weather Center](https://aviationweather.gov/data/api/) |
| Pronóstico para coordenadas de Popayán | [Open-Meteo](https://open-meteo.com/en/docs) |
| Alertas oficiales | [IDEAM CAP Atom/XML](https://alertascap.ideam.gov.co/ospa/xml) |
| Metadatos y archivos históricos de radar | [IDEAM en AWS Open Data](https://registry.opendata.aws/ideam-radares/) |
| Metadatos satelitales | [NOAA GOES Open Data](https://registry.opendata.aws/noaa-goes/) |

Se investigaron adicionalmente estaciones y sistemas locales (incluido el Sistema de Alertas Tempranas municipal), ENANDES, Cenicafé, WRF, IMERG y fuentes históricas. Su mera existencia documental **no acredita** un acceso automatizado ni una actualización útil para este municipio. No se debe engrosar el catálogo de producción con fuentes no comprobadas.

## Lecciones y relación con la implementación posterior

1. **Datos medidos ≠ pronóstico ≠ imagen/archivo ≠ alerta.** Las categorías y las horas relevantes deben preservarse por separado.
2. **Disponibilidad HTTP ≠ novedad ≠ frescura ≠ exactitud.** El 404 de un endpoint experimental no permite descartar todo un producto oficial.
3. **Un cero válido no es ausencia de información.** No interpolar lluvia local ni extender una medición puntual a todos los barrios sin evidencia.
4. Los identificadores de estaciones y sensores, incluidas sus cifras iniciales, deben conservarse como texto; el catálogo puede tener estados administrativos que no reflejan la disponibilidad de telemetría.
5. **No duplicar infraestructura:** un único proceso de adquisición con almacenamiento local y fallos aislados por fuente es suficiente para el alcance del proyecto. El piloto Python sirvió para decidir qué probar, no para prescribir su implementación posterior.
6. La aplicación posterior **sí integró GIF oficiales de Munchique y del compuesto**, y los verificó en vivo: véanse [Informe 06](Informe-06.md) e [Informe 0.3.1](Informe-031.md). Esos resultados **superan** el fallo del endpoint experimental de esta etapa.
7. Las fuentes CAP y GOES examinadas en la investigación **no se convierten automáticamente en requisitos pendientes**. El núcleo implementado y sus limitaciones vigentes están descritos en el [README](../README.md).

## Procedencia y límites de reproducibilidad

Los conteos y resultados proceden de las salidas del recolector experimental Python, de consultas SQLite de solo lectura y del registro de ejecución WSL facilitados durante la investigación del 28 de diciembre de 2026. **La base `pilot.sqlite3` y el registro completo de terminal no se versionaron en este repositorio**; los conteos se documentan como evidencia histórica comunicada, no como ensayo reproducido en CI. Se excluyeron deliberadamente ZIP, SQLite y cuerpos brutos de respuesta para no duplicar datos ni introducir cargas o material de procedencia incierta. Las comprobaciones de la aplicación en Go cuentan con sus propias pruebas y fixtures versionados.
