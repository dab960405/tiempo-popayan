# Investigación de producto y experiencia de usuario

**Investigación funcional:** 28 de diciembre de 2026 · **Contraste con la versión 0.4.0 (API 0.3.4):** 31 de diciembre de 2026.

Este documento conserva el razonamiento de producto que precedió a la implementación. Distingue las hipótesis y decisiones iniciales de lo entregado. No sustituye el [README](../README.md), el [contrato de la API](openapi.json) ni los informes técnicos, y no compromete nuevas funcionalidades.

## Propósito

Tiempo Popayán nace de una necesidad cotidiana: consultar, antes de desplazarse, qué información meteorológica existe para Popayán y sus alrededores sin tener que interpretar por separado datos abiertos, reportes aeronáuticos, pronósticos y productos de radar.

Se plantea como un portal público, informativo y localizado que integra fuentes existentes. SIATA es una referencia de utilidad ciudadana, no de infraestructura, capacidad científica u operación. El objetivo no es reproducir un sistema de alerta temprana ni competir en precisión meteorológica con instituciones especializadas.

La precipitación es el eje inicial de consulta; temperatura, viento, humedad y otras variables complementan la experiencia cuando están disponibles, tienen significado verificable y aportan utilidad. La escala municipal no implica cobertura de todos los barrios ni precisión en una calle.

### Usuarios y recorridos prioritarios

| Necesidad | Recorrido | Resultado esperado |
| --- | --- | --- |
| Consultar antes de salir | Vista inicial → lluvia por estación → pronóstico | Distinguir observaciones puntuales y condiciones pronosticadas en próximas horas. |
| Explorar dónde se registraron condiciones | Mapa o listado → estación → sensor e historial | Comprender la ubicación y naturaleza de las observaciones, sin extrapolarlas a toda la ciudad. |
| Evaluar la confianza de un dato | Lectura → fuente, tiempo y estado → metodología | Reconocer retrasos, ausencias, incertidumbre o conflictos sin conocimientos especializados. |

El acceso no exige cuenta, ubicación precisa del visitante ni selección inicial de ciudad. La experiencia se adapta a escritorio y móvil; el listado constituye una alternativa a la exploración geográfica.

## Investigación de referentes

La revisión de diciembre de 2026 fue documental y funcional; consideró las prestaciones declaradas en páginas oficiales y públicas, no una auditoría exhaustiva de sus interfaces ni pruebas comparativas con usuarios.

| Referente | Qué aportó al diseño |
| --- | --- |
| [SIATA](https://siata.gov.co/portalWeb) | Consultar observaciones y precipitación por estación con contexto territorial. |
| [VIDHAG — IDEAM](https://www.ideam.gov.co/nuestra-entidad/servicio-de-pronosticos-y-alertas/vidhag) | Organizar datos de estaciones, radar, satélite y pronósticos de distinta procedencia. |
| [IDEAM en tu Mano](https://www.ideam.gov.co/sala-de-prensa/noticia/ideam-lanza-una-nueva-aplicacion-para-consultar-pronosticos-y-alertas-ambientales-en-tiempo-real) | Comunicar información meteorológica oficial de forma accesible a la ciudadanía. |
| [Windy](https://www.windy.com/) | Presentar capas geográficas y controles de exploración comprensibles. |
| [RainViewer](https://www.rainviewer.com/radars/colombia.html) | Facilitar la lectura temporal y visual de la precipitación; enumera Munchique entre sus radares, lo que no garantiza su continuidad. |
| [Zoom Earth](https://zoom.earth/places/colombia/popayan/) | Contextualizar nubosidad y meteorología regional en una vista localizada. |
| [Meteoblue](https://www.meteoblue.com/es/tiempo/hoy/popay%C3%A1n_colombia_3671916) | Jerarquizar la información meteorológica y las series temporales del pronóstico. |
| [SIGPOP](https://sig.popayan.gov.co/) | Referente municipal de información territorial. En esta investigación no se confirmó que ofreciera monitoreo meteorológico continuo. |

### Diferenciación propuesta

Mapas, pronósticos y radares ya están disponibles en otras herramientas. La hipótesis de valor de Tiempo Popayán consiste en reunir una consulta inmediata centrada en el municipio, observaciones terrestres locales, productos visuales útiles y una presentación explícita de procedencia, validez y limitaciones. No se demostró exclusividad del mercado, demanda de usuarios ni superioridad frente a las plataformas comparadas.

## Prioridades y trazabilidad funcional

La interfaz inicial era una propuesta de dos modos (consulta rápida y exploración). El producto evolucionó hacia cuatro secciones — Mapa, Pronóstico, Estaciones y Fuentes — sin cambiar la necesidad principal. El mapa integra el resumen meteorológico. La navegación y la paleta del prototipo eran provisionales; su código no es una dependencia del producto.

| ID | Requisito inicial | Contraste con v0.4.0 |
| --- | --- | --- |
| F01 | Condiciones observadas con lugar y hora de origen. | La vista inicial muestra la temperatura y variables del aeropuerto SKPP; no representan todo el municipio. |
| F02 | Precipitación por estación y período de acumulación. | Se presentan muestras IDEAM de diez minutos, con marca original y recepción. No se declara lluvia actual mientras la hora no sea verificable. |
| F03 | Pronóstico horario hasta 48 horas. | Ventanas de 12, 24 y 48 horas, gráfica y tabla; se muestran las horas realmente vigentes. |
| F04 | Mapa y listado de puntos de observación. | Cinco puntos (cuatro estaciones IDEAM y SKPP), límite DANE y capas de visualización. El mapa muestra lluvia IDEAM y temperatura aeroportuaria; los demás sensores se consultan en Estaciones. |
| F05 | Detalle de estación, variables, unidades e historial. | Listado, selector de sensor y ventanas de 24, 48 y 168 horas; el historial de estaciones se presenta en tablas. |
| F06 | Identificar procedencia, tiempo y disponibilidad. | Estados de fuente y lectura, con diferencias entre valores ausentes, antiguos, conflictivos y tiempos sin verificar. |
| F07 | Consulta pública adaptable y sin registro. | Navegación y diseño adaptable con validación en Chrome y emulación táctil documentadas; no equivalen a certificación de accesibilidad. |
| F08 | Fuentes y metodología accesibles. | Vista de diagnóstico, explicación de datos y radar, atribución y enlace al contrato de la API. |

Las dos funcionalidades del prototipo que no se conservan literalmente (selector general de variables en el mapa y gráficas de historial de estaciones) son mejoras opcionales, no defectos ni compromisos de desarrollo. No conviene introducir un conteo de estaciones con lluvia reciente hasta contar con una base temporal verificable.

### Cómo leer el resumen del pronóstico (F03)

En la [vista Pronóstico](../web/app.js), «Mayor prob. de lluvia» es el porcentaje horario más alto de la ventana elegida. Para planear una salida, consulta las horas del trayecto en la tabla. El resumen por sí solo no indica la probabilidad de que llueva al menos una vez durante toda la ventana ni cuántas horas lloverá. Los milímetros y el porcentaje de cada marca se refieren a la hora anterior. La temperatura corresponde al instante indicado.

**Ejemplo en REPLAY.** Con el [reloj de reproducción](../fixtures/origin.json) del 28 de diciembre de 2026 a las 13:44 de Colombia, la ventana de 12 h de la [captura de Open-Meteo](../fixtures/forecast.json) muestra un máximo del 100 %. La fila de la 01:00 del día 29 marca un 75 % para el intervalo de 00:00 a 01:00. Al elegir 48 h quedan 34 filas porque la [API](../queries.go) conserva solo las marcas futuras.

La mínima, la máxima y el mayor porcentaje se calculan por separado con los valores numéricos disponibles. Si falta una temperatura, la línea se interrumpe en ese punto. Un guion indica ausencia de valor. Cuando ya no quedan horas vigentes, desaparece el resumen.

### Productos complementarios y límites de alcance

| Candidato | Decisión inicial y evolución |
| --- | --- |
| Radar (C01) | Prioridad alta si existían productos oficiales preparados y utilizables. La implementación posterior integró los GIF de Munchique y el compuesto con tratamiento experimental, diagnóstico, alternativa entre productos y acceso al original. |
| Satélite GOES (C02) | Complemento de nubosidad regional; no forma parte de la interfaz 0.4.0. Solo justificar su incorporación por utilidad, cobertura, acceso, vigencia y condiciones de reutilización. |
| Alertas oficiales IDEAM CAP (C03) | Candidato condicionado a pertinencia territorial y vigencia. La versión 0.4.0 no emite alertas ni integra este módulo. La ausencia de avisos en el portal no permite inferir ausencia de riesgo. |
| Nuevos datos e históricos | Evaluar estaciones municipales o de otras instituciones, históricos y descargas según acceso público autorizado, cobertura, utilidad y costo. Una estación citada en una fuente no equivale a un flujo disponible ni a un punto adicional confirmado. |

## Principios que deben preservarse

- **Procedencia y alcance:** identificar punto, proveedor, unidad y período que corresponde a cada lectura. Las estaciones automáticas pueden proporcionar datos crudos sin validación meteorológica confirmada.
- **Naturaleza del dato:** separar mediciones, pronósticos, estimaciones visuales e históricos. La reproducción histórica no es información actual; los productos de fechas diferentes no se sincronizan artificialmente.
- **Frescura real:** la recepción de un dato no prueba que se haya observado recientemente. Conservar la marca original y no inventar una zona horaria ni un instante de observación. No confundir un proveedor accesible con una lectura válida o reciente.
- **Incertidumbre:** cero observado no equivale a un valor ausente. No rellenar huecos, ocultar errores ni asumir condiciones de toda la ciudad. Mostrar estados mediante texto, además del color.
- **Interpretación del radar:** una imagen procesada o estimada no es lluvia medida en superficie. La capa experimental de estimación urbana, incorporada posteriormente y opcional, debe seguir distinguiéndose de las observaciones y abstenerse cuando no tenga evidencia suficiente. La transparencia no prueba tiempo seco.
- **Proporcionalidad:** preferir fuentes relevantes y accesibles, evitar duplicaciones de una misma estación y no ampliar el alcance solo por sumar tecnologías. No se requieren sensores propios, modelos predictivos propios, tratamiento científico de archivos RAW en producción, infraestructura crítica, aplicación móvil nativa, autenticación ni IA ornamental.
- **Introducción de nuevas fuentes:** confirmar significado de variables (en especial niveles de agua), unidades, pertinencia, retraso, cobertura y condiciones de atribución o redistribución antes de ampliar las capacidades o extraer conclusiones. El portal no emite indicaciones de seguridad ni interpreta niveles como advertencias de inundación.

## Evidencia y verificación

Los criterios iniciales fueron poder consultar y distinguir mediciones y pronósticos, explorar estaciones, reconocer ausencia o antigüedad, utilizar el portal en móvil y escritorio sin registro, y conservar la utilidad ante fallos parciales. No son una garantía de disponibilidad de proveedores ni una certificación del producto.

Los informes posteriores conservan la evidencia de implementación y las limitaciones observadas:

- [Implementación y validación 06 (v0.3.0)](Informe-06.md): contraste explícito de F01–F08, adquisición, radar y límites de las pruebas.
- [Validación del radar (v0.3.1)](Informe-031.md) y [estimación experimental (v0.3.2)](Informe-032.md): evolución del tratamiento de imágenes y sus límites.
- [Estabilización (v0.3.3)](Informe-033.md) y [verificación de correcciones (v0.3.4)](Informe-034.md): datos ausentes, estados y recorridos de interfaz.
- [Evaluación visual y funcional (v0.4.0)](Informe-040.html): comparación antes/después, pruebas automatizadas de navegador y restricciones de accesibilidad y disponibilidad.

La investigación inicial omitió por decisión de alcance el ensayo de adquisición de 24 horas. Las verificaciones puntuales posteriores no demuestran continuidad prolongada de los proveedores. No se realizaron pruebas con usuarios que confirmaran la hipótesis de valor. Por ello, cualquier futuro cambio debe conservar estas distinciones y basarse en evidencia de utilidad.

### Alcance de las pruebas de interfaz en 0.4.0

Los cuatro recorridos de Playwright usan `--replay` y bloquean las teselas de OpenStreetMap. Así se pueden repetir fallos en el navegador sin alterar la captura ni depender de los proveedores. La carga real del callejero se inspecciona por separado con [map-check.cjs](../scripts/map-check.cjs).

| Pregunta de revisión | Evidencia reproducible |
| --- | --- |
| ¿La estimación se distingue del original y se retira si falta señal? | [browser.cjs](../scripts/browser.cjs) compara fotogramas de Munchique con estimación parcial y abstención. También comprueba la selección manual frente al cambio automático de radar. |
| ¿La hora sigue correspondiendo a la imagen visible? | [regression.cjs](../scripts/regression.cjs) interrumpe la carga inicial y luego un cambio de fotograma. En el segundo caso se conserva la imagen anterior con su hora. |
| ¿Se puede usar cada ficha en horizontal? | [estaciones.cjs](../scripts/estaciones.cjs) toca el centro de cada marcador a 844 × 390, contrasta el identificador del enlace y cierra la ficha. Este último paso detecta si el botón Capas tapa el cierre, como ocurrió durante el rediseño. |
| ¿Coinciden los porcentajes con la API y se mantiene el foco en el mapa ampliado? | [interfaz.cjs](../scripts/interfaz.cjs) contrasta el resumen y los porcentajes horarios de las tres ventanas con la API, simula datos parciales y vencidos, y comprueba la navegación con Tab y Escape. |

En cada cambio de `main`, la [CI](../.github/workflows/test.yml) incluye pruebas del estimador y una [comprobación HTTP en Docker](../scripts/ci-smoke.sh). Los recorridos de navegador se ejecutan aparte. En modo real, [live-check.cjs](../scripts/live-check.cjs) puede pasar aunque una fuente falle, como ocurrió con METAR en la [evaluación de la interfaz](Informe-040.html). Para comprobar la ingesta de las tres fuentes del núcleo se usa [`--check-live`](../main.go). El radar tiene diagnóstico independiente.
