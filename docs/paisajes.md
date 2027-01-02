# Paisajes de Popayán

Implementación sobre [b514b01](https://github.com/dab960405/tiempo-popayan/commit/b514b01ff7aba350e548b545a4653dc99d5a8a0a). La compilación incorpora la interfaz al binario de Go. Las versiones históricas de los informes siguen describiendo sus respectivas entregas.

## Qué ve el visitante

La tarjeta del aeropuerto muestra una de nueve ilustraciones. El botón de pausa detiene la rotación y los efectos. El segundo botón adelanta la escena. La transición dura 1,25 s tras decodificar la siguiente ilustración y el tiempo de permanencia es de unos 36 s de visibilidad. Si el sistema pide reducir el movimiento, la escena comienza detenida y los cambios manuales son directos. El radar conserva su reproducción independiente.

La iluminación es artística. Usa el reloj de la respuesta `asOf` en hora de Colombia (UTC−5) y el tiempo transcurrido en LIVE. En REPLAY se mantiene la hora del archivo de estaciones, independiente de la secuencia del radar. Los tonos se interpolan por minuto entre madrugada, amanecer, mañana, mediodía, tarde, atardecer, crepúsculo y noche. Son horarios locales aproximados. La posición del sol dibujado, las luces de los edificios y el movimiento de las nubes no son mediciones astronómicas, eléctricas ni de dirección del viento.

## Datos y límites

La referencia es **el aeropuerto SKPP**. Las escenas no describen mediciones hechas en cada monumento. La lluvia IDEAM sin hora verificada, la probabilidad del pronóstico y el color de los ecos nunca activan efectos.

El cliente solicita la misma ruta `GET /api/v1/overview` con la cabecera opcional `X-Popayan-Sky: 1`. Sin ella se mantiene la respuesta anterior. La [extensión del resumen](openapi.json) utiliza los campos `cover` y `wxString` del METAR que ya recibe el servidor. Se conserva en memoria el parte más reciente de un lote correcto tras confirmar su transacción. Al reiniciar se espera al siguiente lote válido. No se altera el esquema SQLite ni la frecuencia de consulta y no se abren conexiones a proveedores desde el paisaje.

| Evidencia en SKPP | Interpretación visual |
| --- | --- |
| SKC, CLR, FEW, SCT, BKN, OVC | Cielo despejado o densidad progresiva de las nubes. |
| DZ, RA, SHRA y grupos de lluvia compatibles | Llovizna o lluvia. Los signos − y + regulan la intensidad de la lluvia. |
| TS con o sin precipitación | Luz difusa de tormenta. Se añaden gotas únicamente con precipitación explícita. |
| FG, BR | Niebla o bruma con distinta opacidad. |
| Velocidad de viento del mismo instante | Modula el desplazamiento de las nubes y la inclinación de las gotas. |
| VC, por ejemplo VCSH | Fenómeno cercano. Por sí solo no activa lluvia local. |
| Informe ausente, fallido, antiguo, contradictorio o sin coincidencia con la temperatura | Se conserva la luz horaria y se omiten los efectos sin evidencia. |

Se admite un subconjunto de los [códigos de Aviation Weather Center](https://aviationweather.gov/help/data/). Las combinaciones no reconocidas se ignoran. Se aplica la vigencia de METAR declarada por el catálogo. En la [captura](../fixtures/metar.json) hay BKN y VCSH a las 13:00 del 28 de diciembre de 2026. A las 13:44 del reloj histórico se ven nubes sin lluvia local.

## MeteoPubenza y el estado actual

La mascota de las cuatro secciones y la etiqueta de la temperatura comparten la lectura de SKPP con el paisaje. La prioridad es tormenta, lluvia, llovizna, niebla, bruma y nubosidad. La lluvia fuerte se muestra como «Aguacero». La ligera dice «Lluvia» y usa el perro de llovizna. Para cielo despejado o pocas nubes se usa «Soleado» desde las 06:00 hasta antes de las 18:00 de Colombia y «Despejado» el resto del día.

Si el parte vence o falta evidencia suficiente, la etiqueta se oculta y el perro queda neutro. Por sí solos, CAVOK, NSC y NCD no bastan para identificar cielo despejado. Describen condiciones de visibilidad y nubosidad significativa o el alcance de una detección automática. Véase la [guía METAR del Met Office](https://www.metoffice.gov.uk/binaries/content/assets/metofficegovuk/pdf/services/transport/aviation/ga/getmet.pdf#page=9).

[La imagen de la mascota](../web/mascotas.webp) conserva las nueve ilustraciones aportadas. La primera fila contiene las figuras y la segunda, los detalles separables como gotas, rayos de sol y estrellas. El paraguas acompaña al perro porque pertenece al mismo dibujo. La pausa detiene el movimiento y permite seguir recibiendo cambios de estado. Con movimiento reducido o la pestaña oculta, el perro permanece quieto. Fuera del mapa se actualiza la marca sin dibujar el lienzo.

La tipografía [Fredoka](../web/vendor/fredoka.ttf) se sirve localmente con su [licencia SIL OFL 1.1](../web/vendor/FREDOKA-OFL.txt). El botón de actualización permanece en el encabezado. El aviso «Histórico» identifica el modo REPLAY.

## Arte y rendimiento

Las nueve imágenes JPEG aportadas se conservaron en su archivo original. Se prepararon recortes con transparencia por escena y se corrigieron zonas de cielo en torres, vegetación y cubiertas. Los nueve [WebP derivados](../web/landscapes/) ocupan 734 710 bytes en total. El nombre identifica el contenido mediante los ocho primeros caracteres de SHA-256. Al reemplazar una imagen debe actualizarse su nombre y la referencia en [landscape.js](../web/landscape.js) para evitar reutilizar la versión en caché.

El lienzo usa un máximo de 1000 píxeles internos de ancho. Se reutilizan el fondo, dos estratos de nubes y la iluminación de las fachadas. Cada ilustración tiene un encuadre y luces propios, sin deformación de perspectiva. En una pestaña oculta, otra sección o fuera del área visible se suspende el ciclo. Si falla un archivo se conserva la última imagen completa o el fondo neutro. No hay bibliotecas nuevas en ejecución.

## Comprobaciones locales

Inicia el servidor compilado con `--replay`. Desde otra terminal, con Go, Node, Chrome y Playwright disponibles, usa la raíz del proyecto. La prueba del paisaje simula estados únicamente en el navegador local y exige REPLAY.

```sh
go vet ./...
go test -count=1 -cover ./...
node scripts/marca.cjs
node scripts/paisajes.cjs
node scripts/interfaz.cjs
node scripts/estaciones.cjs
node scripts/regression.cjs
node scripts/browser.cjs
```

La [prueba de la marca](../scripts/marca.cjs) verifica el estado, el icono y la mascota en Chrome a 320, 390 y 1366 px. Simula respuestas, vencimiento del METAR, visibilidad, pausa, reducción de movimiento y recuperación de errores.

### Resultados de la entrega original de paisajes

- Windows x64, Go 1.27.5. Pasaron las 25 pruebas principales de Go y se obtuvo un 76,8 % de cobertura de sentencias. Compilación adicional para Linux amd64.
- Chrome 159. [Prueba de paisajes](../scripts/paisajes.cjs) con 9 ilustraciones × 8 horas × 10 estados. Contraste de muestras de píxeles, ausencia de efectos por pronóstico, antigüedad, error y proximidad. Navegador configurado en otra zona horaria. Se revisaron además controles y reproducción de radar. Las comprobaciones de diferencias gráficas no equivalen a una validación meteorológica.
- Inspección visual de las nueve composiciones de archivo y nocturnas. Comprobaciones puntuales de lluvia, niebla y otras horas en tamaños distintos. La prueba funcional sin teselas externas no comprueba la disponibilidad del callejero.
- Medición puntual en Chrome sin aceleración gráfica a 1366 × 840, durante unos 36 s de animación, incluida una reproducción de radar. Aproximadamente 19,4 actualizaciones del lienzo por segundo. Se solicitaron dos ilustraciones hasta la primera transición y no se detectaron desplazamientos de diseño sin interacción tras la carga inicial. Se comprobó que el dibujo se detuvo al abrir Fuentes.
- La simulación interactiva se distribuye por separado. No hay datos de prueba inyectados en LIVE. No se probaron dispositivos físicos, otros motores, proveedores en vivo, Docker ni despliegues en esta intervención.
