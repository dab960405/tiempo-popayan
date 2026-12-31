# Tiempo Popayán · Implementación y validación 06

**Versión 0.3.0 · 29 de diciembre de 2026**

El núcleo, la interfaz y la reproducción de radar funcionan juntos en Windows. La adquisición automática en vivo se comprobó en una ronda real y se verificó la recuperación local después de un reinicio. El producto permanece local. No se aprovisionaron servicios ni se publicó la aplicación.

## Qué se entregó

| Área | Resultado y límite |
|---|---|
| F01 · Condiciones | Temperatura y variables del aeropuerto SKPP, con hora y estado. No se extrapolan al municipio. |
| F02 · Lluvia | Muestras IDEAM de diez minutos por punto, marca original y primera recepción. La zona horaria y el extremo del intervalo siguen sin verificarse. |
| F03 · Pronóstico | Horizonte de 12, 24 o 48 h, gráfica y tabla con probabilidades. La captura conserva 34 horas vigentes. |
| F04–F05 · Exploración | Municipio DANE y cinco estaciones, controles de vista y capas, filtros de sensor y ventanas de 24, 48 o 168 h. La lista funciona sin callejero. |
| F06–F08 · Confianza y acceso | Estado de proveedores, vigencia por lectura, navegación sin cuenta, teclado y disposición adaptable. Pendiente verificación en dispositivos físicos y otros motores de navegador. |
| C01 · Radar | Munchique como producto inicial y compuesto como opción explícita. Reproducción, selección de imagen, controles de presentación y acceso al original. Integración experimental. |
| C02–C03 | Satélite y alertas fuera de esta iteración. |

## Decisiones de implementación

Se partió de los fuentes Go corregidos del paquete validado, con el diagnóstico estricto y sus ocho casos de regresión. Se mantuvo SQLite y el contrato de los siete recursos del núcleo. La API añade un manifiesto de radar y una ruta de recursos. El navegador solo solicita datos meteorológicos a la aplicación local. Leaflet se distribuye localmente y el callejero se solicita directamente a OpenStreetMap. La capa vectorial del DANE permanece disponible ante un fallo de teselas.

El procesador se integró en Go para que ambos binarios funcionen sin instalar Python ni Tesseract. Decodifica secuencialmente los rectángulos de los GIF y verifica los caracteres impresos con plantillas binarias de 16 × 24, obtenidas de la primera muestra del usuario. Valida los textos fijos del renglón de fecha, la hora colombiana, el orden y las dimensiones esperadas. Se rechaza el lote completo ante ambigüedad. La cuadrícula se contrasta con la calibración inicial, con un límite de deriva de tres píxeles. De la leyenda se extraen colores saturados y se conservan coincidencias exactas en el recorte reproyectado a Mercator por vecino más cercano.

La fecha HLC identifica la observación dentro de cada producto. La huella identifica el contenido de la representación. Si una versión se solapa con la anterior se conserva la primera recepción de los instantes repetidos. Una publicación sustituye la secuencia entera, bajo bloqueo breve. Una descarga inválida no sustituye la última secuencia. Una caída del almacenamiento de radar permite seguir entregando datos validados desde memoria con aviso CACHE. El backoff por error es independiente por producto. Las cabeceras de las capturas originales y la base local del usuario quedaron fuera del paquete.

Se eligió la segunda ronda del 29 para la demostración de radar. Mantiene sus huecos reales y usa Date HTTP como referencia de recepción aproximada. El reloj de las estaciones permanece en el día 28. Se distinguen en pantalla. Las diferencias de reloj detectadas en el piloto impiden atribuir exactitud a la latencia histórica.

## Comprobaciones

| Prueba | Evidencia de esta versión |
|---|---|
| Go 1.27.5 en Windows amd64 | 19 pruebas principales aprobadas, 76,0 % de cobertura de sentencias, 7,990 s en la última ejecución con ambas rondas. go vet y go mod verify correctos. |
| Compatibilidad | 37 respuestas del núcleo cotejadas con cada una de dos bases de referencia. |
| Radar | Cuatro GIF reales de dos rondas, 64 apariciones de 34 identidades. Coincidencia de las 64 horas y de los 64 recuentos de píxeles opacos con la evidencia independiente. No se midió equivalencia píxel a píxel ni precisión meteorológica. |
| Fallos controlados | HTTP 304 y 429, espera indicada, tipo de contenido y GIF inválidos, producto equivocado, horas fuera de rango, título y cuadrícula ausentes, cancelación, revisión, restauración y caché alterada. |
| Navegación | Chrome sin interfaz gráfica en 1366, 1024, 768, 390 y 320 px. Cambio de radar, reproducción, teclado, ampliación, capas, mapa a estación, series, tabla, recuperación de la API principal y fallo del manifiesto. Teselas bloqueadas durante esta prueba para validar la alternativa sin conexión. |
| Recursos | Resumen local en memoria de referencia, unas 1,23 ms por operación en 920 iteraciones. Pico de memoria residente del proceso Windows de unos 187 MiB durante el recorrido REPLAY. Sin garantía de rendimiento continuo. |
| Distribución | Binarios amd64 de Windows y Linux compilados sin CGO. Windows ejecutado. Compose validado con config --quiet. No hubo acceso a WSL ni al motor de Docker. |

## Nueva adquisición en vivo

La primera ejecución aislada devolvió errores de red. La salud local permaneció disponible y el diagnóstico de adquisición devolvió 1. Al recuperar conectividad se realizó otra prueba contra los proveedores con una base independiente. El 29 de diciembre de 2026 a las 19:31, hora de Colombia, se registraron estos resultados.

| Fuente | Cantidad aceptada | Resultado |
|---|---|---|
| METAR SKPP | 52 valores | Temperatura reciente, 18 °C a las 19:00 |
| IDEAM | 591 registros | Sin rechazos en ese lote. Hora aún sin verificar |
| Open-Meteo | 48 horas | 48 vigentes en la prueba |
| Munchique | 18 imágenes | 18:01 a 19:26 HLC |
| Compuesto | 16 imágenes | 18:00 a 19:15 HLC |

Ambos productos procedían de GIF nuevos respecto a la prueba 05. El servicio procesó las dos secuencias y el cliente de Chrome mostró las tres fuentes del núcleo en estado correcto. Los diagnósticos de salud y adquisición terminaron con 0. Se reinició con la misma base y RADAR_DISABLED=1 para comprobar la restauración sin volver a descargar radar. El mapa mostró ambas horas originales. A través de la configuración de red del entorno se comprobó que el navegador cargó el callejero de OpenStreetMap en ambas vistas. La opción de desactivar la adquisición se empleó solo para la prueba. El programa inicia con adquisición habilitada por defecto.

[Resumen de la ronda real](validacion-live.json) · [Mapa recuperado](municipio.png) · [Vista ciudad](ciudad.png)

## Límites y siguiente validación

No se acreditó continuidad prolongada ni comportamiento de descarga condicional en el servidor real. No se ejecutó el detector de carreras en esta versión. No hay certificación de accesibilidad ni de posicionamiento geográfico.

Antes de publicar, ejecutar el modo en vivo desde una red habilitada. Comprobar dos ciclos con cambios de hora, el manifiesto, los originales y las lecturas reales de cada fuente. Si cambia la plantilla del IDEAM, revisar la calibración y conservar muestras separadas para regresión. Confirmar atribución y condiciones de reutilización antes de distribuir públicamente los derivados.

## Evidencia visual

[Mapa de escritorio](mapa.png) · [Mapa móvil](mapa-390.png) · [Pronóstico](pronostico.png) · [Estaciones](estaciones.png)

Las instrucciones de reproducción y operación están en [README.md](../README.md).
