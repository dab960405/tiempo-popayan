# Investigación de radar y cartografía — 29 de diciembre de 2026

> **Registro histórico previo a la integración de radar en Go.** Complementa el [piloto de fuentes del día 28](Investigacion-fuentes-piloto-2026-12-28.md) y el [informe de implementación 06](Informe-06.md). Recoge evidencia que motivó la elección de productos y la calibración experimental; no describe la disponibilidad actual del servicio ni establece requisitos nuevos. Todas las horas de imagen y captura se expresan en hora de Colombia (HLC, UTC−05), salvo indicación explícita.

## 1. Selección de los productos de radar

El caso de uso prioritario era explorar la evolución de los ecos sobre una cartografía legible de Popayán. Ampliar la imagen raster original ampliaba también sus rótulos y límites, sin aportar detalle geográfico. Se investigaron productos separados, antes de decidir extraer los colores de los GIF oficiales.

### Captura inicial de IDEAM

Aproximadamente a las 11:54 se descargaron cuatro recursos de [la carpeta de radar de IDEAM](https://bart.ideam.gov.co/ospa/gifs/Radar/). Todos respondieron HTTP 200.

| Recurso relativo a esa carpeta | Tamaño (bytes) | Dimensiones | Resultado |
| --- | ---: | --- | --- |
| `Munchique_Basemap.gif` | 4.797.452 | 1309 × 1137 | 17 imágenes, 06:41–08:01. Última imagen de unas 3 h 53 min de antigüedad al descargar. |
| `composite_Basemap.gif` | 3.389.287 | 3845 × 3710 | 16 imágenes, 10:15–11:30. Última de unos 24 min de antigüedad. |
| `Transp/Munchique/Munchique_z.gif` | 23.127 | 800 × 800 | Una imagen. Last-Modified del 10 dic a las 00:52:11 UTC, mucho anterior a la captura. No se verificó su instante meteorológico ni su georreferenciación. |
| `Transp/Munchique/Munchique_z.txt` | 1 | — | Solamente un salto de línea; sin metadatos útiles de tiempo o posición. |

El producto transparente no ofreció una vía verificable para integrar radar actualizado. Una respuesta correcta, un ETag o un Last-Modified reciente no prueban que los ecos sean recientes. El compuesto puede excluir radares por retrasos o indisponibilidad, según la descripción del [producto de datos abiertos IDEAM](https://www.datos.gov.co/Ambiente-y-Desarrollo-Sostenible/Imagen-Compuesta-de-Radares-Meteorol-gicos/uxcq-3pq7); no demuestra que Munchique contribuya a cada fotograma ni que todos los puntos tengan cobertura.

### Prueba 03: RainViewer

Se consultó [el manifiesto de mapas de RainViewer](https://api.rainviewer.com/public/weather-maps.json) y se descargaron la tesela de cobertura y los tres fotogramas recientes para zona `256/7/2.45/-76.621667`, usando el host que devolvía el manifiesto. Las cinco respuestas fueron HTTP 200.

- Radar a las 12:10, 12:20 y 12:30: cada PNG de 334 bytes, 256 × 256, con los 65.536 píxeles RGBA (0, 0, 0, 0).
- Cobertura: PNG de 914 bytes, 256 × 256, con todos sus píxeles RGBA (0, 0, 0, 255).
- Los bytes permiten comprobar estos resultados negativos sin confiar en una captura de pantalla. No se acreditó una secuencia útil para Popayán en ese ensayo; el color de la tesela no se interpretó como certificación de cobertura ni la transparencia como ausencia de precipitación.

No se incorporó RainViewer como fuente del producto. Este resultado puntual no permite concluir que nunca tenga datos para Colombia o Popayán. Tampoco se duplicó el archivo RAW de IDEAM como flujo en vivo: el [piloto del 28](Investigacion-fuentes-piloto-2026-12-28.md) solo había comprobado metadatos de histórico; posteriormente los RAW sí se emplearon para pruebas de la estimación experimental, no como fuente de producción (véase [Informe 0.3.2](Informe-032.md)).

## 2. Prueba 04: procedencia de la cartografía

Se consultaron servicios públicos de geometrías el 29 de diciembre. El criterio era obtener un límite de referencia completo, no inferir barrios a partir de nombres del callejero ni confundir la cartografía con la resolución del radar.

| Capa y servicio consultado | Resultado del ensayo |
| --- | --- |
| [SIGPOP Comunas nuevo](https://sig.popayan.gov.co/serverwa/rest/services/Hosted/COMUNAS_POPAYAN_NUEVO/FeatureServer), [Comunas](https://sig.popayan.gov.co/serverwa/rest/services/Hosted/Comunas_Popayan/FeatureServer) y [Barrios](https://sig.popayan.gov.co/serverwa/rest/services/Hosted/BARRIOS_POPAYAN/FeatureServer) | Tres tiempos de espera agotados al solicitar los metadatos; ninguna geometría descargada. |
| [DANE MGN 2025, municipio](https://geoportal.dane.gov.co/mparcgis/rest/services/Hosted/Serv_Mpio_MGN_2025/FeatureServer/317) | Metadatos, conteo (1) y descarga del GeoJSON completo HTTP 200, con filtro `mpio_cdpmp = '19001'`. |
| [DANE MGN 2025, cabecera](https://geoportal.dane.gov.co/mparcgis/rest/services/MGN2025/Serv_CapasMGN_2025/MapServer/305) | Metadatos HTTP 200; conteo HTTP 500. Segundo intento con FeatureServer/305 y filtro `MPIO_CDPMP='19001' AND CLAS_CCDGO='1'`, HTTP 500. Sin geometría urbana en este piloto. |
| [IGAC vías](https://mapas.igac.gov.co/server/rest/services/carto/carto2000popayan19001000/MapServer/17) y [drenaje](https://mapas.igac.gov.co/server/rest/services/carto/carto2000popayan19001000/MapServer/26), cartografía 1:2000 | Metadatos HTTP 200, conteos agotaron el tiempo de espera. Sin geometrías descargadas. |

El municipio obtenido tiene código DIVIPOLA **19001**, un Polygon con 6.523 vértices (incluido el cierre), coordenadas WGS84 (consulta `outSR=4326`) y extremos [−76,7732841; 2,3113823; −76,3853416; 2,5734653] en orden longitud mínima, latitud mínima, longitud máxima, latitud máxima. El SHA-256 del GeoJSON original, de 256.885 bytes, es `01b110ccb14ebafd93442aa8e72391724ee8b8a1db1a167ec3a579964d53fe41`. Se comprobó en la consolidación que el blob de Git de [web/popayan.geojson](../web/popayan.geojson) es idéntico al archivo del piloto, y que sus propiedades identifican el municipio.

Este es un **límite geoestadístico municipal**, no un deslinde jurídico ni el perímetro de la cabecera. La vista Ciudad es un acercamiento; no implica disponer de una capa oficial de barrios, comunas o perímetro urbano. Los errores de los servicios no prueban la inexistencia de esas capas. Se utilizó Leaflet con callejero interactivo de OpenStreetMap, atribución y límite DANE local disponible aunque falle la cartografía en red. Referencias de uso: [Geoportal DANE](https://geoportal.dane.gov.co/acerca-del-geoportal/licencia-y-condiciones-de-uso/) y [política de teselas de OSM](https://operations.osmfoundation.org/policies/tiles/). No se acreditó la autorización específica de redistribución de todos los productos del radar.

## 3. Calibración y extracción experimental

El primer prototipo separó la cartografía de los ecos: de 33 fotogramas originales se generaron 33 PNG transparentes mediante un ajuste aproximado a la cuadrícula visible de latitud y longitud, recorte alrededor del municipio, selección por coincidencia RGB exacta con colores saturados de la leyenda de cada imagen y remuestreo por vecino más cercano en Web Mercator. Se conservaron las horas impresas y los colores seleccionados; el resto quedó transparente. El recorte aproximado abarcaba latitudes 1,9–3,05 y longitudes −77,2 a −75,95.

El ajuste inicial estimó una escala de la **imagen dibujada** de unos 0,43 km/píxel en Munchique y 0,71 km/píxel en el compuesto. La cuadrícula visible permite controles de consistencia, no validar la posición de un eco frente a una medición independiente. No son la resolución física del radar ni una precisión por calle; el recorte tampoco representa cobertura. Los rótulos, símbolos y colores no identificados pueden ocultar información.

La revisión en el navegador de escritorio del usuario confirmó la utilidad de animar la secuencia sobre el mapa y la necesidad de suavizar visualmente sus píxeles. Se añadió un modo suavizado exclusivamente de presentación, conservando la inspección de píxeles originales. No aumentó la resolución ni reconstruyó las observaciones. La estimación urbana opcional de versiones posteriores es otro cálculo, con sus propias limitaciones y pruebas descritas en los [informes 0.3.1](Informe-031.md) y [0.3.2](Informe-032.md). La evaluación del diseño definitivo se conserva en [Informe 0.4.0](Informe-040.html); los prototipos previos no forman parte de la interfaz vigente.

## 4. Prueba 05: dos rondas de actualización

Dos capturas con `curl`, iniciadas a las 14:57:48 y 15:03:20 (separación de 5 min 32 s). Los cuatro GIF oficiales respondieron HTTP 200, con longitudes coincidentes con las cabeceras y las huellas de la consola. El procesamiento independiente del piloto usó Pillow, NumPy y Tesseract para decodificar, reconocer los títulos, comprobar la cuadrícula y extraer capas PNG. Se reconocieron sintácticamente los 64 títulos; no se infirieron horas por posición de fotograma, momento de descarga ni cadencia esperada.

| Ronda | Producto | Bytes GIF | Fotogramas | Intervalo de horas de imagen | Edad de la última imagen al inicio local |
| --- | --- | ---: | ---: | --- | --- |
| 1 | Munchique | 4.805.891 | 17 | 13:26–14:51 | 6 min 48 s |
| 1 | Compuesto | 3.814.462 | 15 | 13:30–14:45 | 12 min 48 s |
| 2 | Munchique | 4.810.324 | 17 | 13:31–14:56 | 7 min 20 s |
| 2 | Compuesto | 3.880.691 | 15 | 13:35–14:50 | 13 min 20 s |

La cabecera Date HTTP estaba unos 120 s adelantada respecto de los inicios locales. La edad calculada desde esa cabecera sería aproximadamente 8:48 y 9:20 para Munchique y 14:49 y 15:20 para el compuesto (min:s). No se verificó la sincronización entre relojes; no atribuir esa diferencia a una latencia exacta de transmisión. En ambas rondas salta un intervalo nominal de cinco minutos: Munchique de 13:56 a 14:06 y compuesto de 13:50 a 14:00. La hora meteorológica debe prevalecer sobre el índice o la recepción.

### Repeticiones, consistencia y costo medido

- 64 apariciones, 34 identidades únicas por producto e instante observado, 30 repeticiones (16 Munchique y 14 compuesto) y dos nuevos instantes en la segunda ronda. Ninguno de los 30 pares de recortes RGB o PNG con hora compartida fue idéntico byte a byte.
- La similitud de máscaras de píxeles seleccionados (intersección/unión en una misma cuadrícula) fue, en promedio, 99,998 % en Munchique y 97,709 % en el compuesto; mínimos de 99,989 % y 96,046 %, respectivamente. **No es una medida de precisión meteorológica** y no identifica por qué cambió el contenido. Fundamenta distinguir identidad temporal de versión del contenido; una nueva descarga no rejuvenece una imagen repetida.
- Deriva máxima de la cuadrícula respecto de la referencia: 1 px Munchique y 3 px compuesto. Residuos máximos al excluir una línea de la calibración: 2,333 y 3,467 px. Se comprobó la decodificación de los 64 PNG; los píxeles opacos pertenecían a la paleta seleccionada. Persistencia de una zona coloreada no prueba que sea un artefacto, ni que sea un eco auténtico.
- El ensayo Python duró 33,67 s para los cuatro GIF, con un pico RSS observado de unos 333 MiB en el entorno de análisis. La salida total de las capas fue 1.185.563 bytes. No son métricas del procesador Go, de la VM ni de la aplicación actual.
- El volumen de entrada de unos 8,6 MB por ronda implicaría aproximadamente 2,5 GB/día si se descargaran ambos productos completos cada cinco minutos con tamaños iguales a los de la muestra. Es una extrapolación ilustrativa, no consumo de producción. No se validó GET condicional contra el servidor real ni continuidad durante períodos prolongados.

El segundo ensayo aportó evidencia suficiente para integrar de forma experimental los GIF, no para certificar el radar. Munchique resultó más pertinente por su escala regional, la escala de dibujo menor y la antigüedad inferior en esas dos rondas; el compuesto aporta una alternativa. El [informe de implementación 06](Informe-06.md) explica cómo la solución Go sustituyó el procesamiento de investigación y cómo contrastó los cuatro GIF; el [README](../README.md) describe la política efectiva de adquisición, frescura, caché y selección automática. Las reglas actuales no se deducen de la periodicidad usada en este experimento.

## 5. Trazabilidad y reproducción

En la auditoría documental del 31 de diciembre se contrastaron los archivos locales originales, sus registros de análisis y el árbol de Git de la versión 0.4.0. Los archivos de prueba versionados corresponden a la segunda ronda: sus blobs coinciden con los GIF originales. Se compararon las 64 horas y recuentos de píxeles opacos de la evidencia independiente con [testdata/expected.json](../testdata/expected.json); coincidencia en los 64 casos.

| Entrada original histórica | SHA-256 |
| --- | --- |
| Ronda 1 · Munchique | `30129a10b60f38cd8dc73364592f40cb35d71cee44b255cb0ebd538e102013a7` |
| Ronda 1 · Compuesto | `38bff1d5cdd43f0b45ff0c91d3f03a2d072302bf465960d1b76d3db38809309b` |
| Ronda 2 · [Munchique](../fixtures/radar/munchique.gif) | `3a6a212a8e498dc3ecf5931af77d1057c05a3351b483bc95ada08768abb66bcf` |
| Ronda 2 · [Compuesto](../fixtures/radar/composite.gif) | `22350f88cbf97674f2000d9b6d1fd6a620a3e96834efc971d0c70ba8ad99cb70` |

La calibración y las muestras de caracteres utilizadas por Go están en [fixtures/radar/fit.json](../fixtures/radar/fit.json). La prueba [TestRadarCaptures](../radar_decode_test.go) utiliza el archivo de resultados esperados y, por defecto, verifica solo las dos secuencias incluidas de la ronda 2 (32 fotogramas). Para repetir los 64 casos con los cuatro GIF originales se necesita disponer de la ronda 1 y preparar el directorio `RADAR_TEST_DIR` como indica el README. No se ejecutó nuevamente esa prueba durante la consolidación documental: se comprobaron la identidad de los archivos y la concordancia de los valores esperados.

Los archivos externos de investigación se conservaron como `muestra_radar_popayan.tar.gz`, `prueba03_rainviewer.tar.gz`, `prueba04_cartografia_20261229T191807Z.tar.gz`, `prueba05_radar_20261229T195748Z.tar.gz` y `06_Evidencia_Validacion_Radar_Prueba05.zip`. El último reúne las verificaciones por fotograma, comparación de máscaras y diagnósticos. No todos estos archivos están en Git; se evita duplicar los binarios incluidos, las cabeceras con cookies de sesión, los prototipos o los datos derivados de investigación. Se mantienen las limitaciones de la muestra, la trazabilidad y la posibilidad de contrastar la selección con la imagen original.
