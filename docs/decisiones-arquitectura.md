# Decisiones de arquitectura y dimensionamiento preliminar

**Origen:** fase 03, Arquitectura y selección de tecnologías, 28 de diciembre de 2026.  
**Alcance:** registro histórico de decisiones y evidencia previa a la implementación, contrastado con la entrega 0.4.0 (API 0.3.4). No sustituye el [README](../README.md), el [contrato de API](openapi.json) ni las pruebas posteriores.

## 1. Decisiones y alternativas

La prioridad del diseño fue preservar la integridad y procedencia de los datos meteorológicos, satisfacer los recorridos de consulta y mantener un servicio que una sola persona pudiera operar a bajo costo. Tiempo Popayán no es un sistema oficial de alerta ni necesita reproducir la escala institucional de SIATA. La complejidad adicional debería responder a un problema observado, no a una escala hipotética ni a una lista de tecnologías para el portafolio.

| Decisión | Justificación y alternativas evaluadas |
|---|---|
| Monolito modular con recolección periódica interna | Una sola unidad de despliegue reduce la operación y permite aislar los ciclos de cada proveedor sin servicios distribuidos. La consulta del visitante no debe provocar una nueva adquisición meteorológica externa. No se justificaban microservicios, colas de eventos, caché distribuida ni Kubernetes ante la carga y el equipo previstos. |
| Go | Python con FastAPI era viable y permitiría reutilizar partes del piloto; Node.js con TypeScript también era una alternativa. Se eligió Go por la distribución compilada, su modelo de concurrencia y el aprendizaje de portafolio. No hubo una comparación experimental que demostrara superioridad de rendimiento frente a esos lenguajes. Python se conservó como herramienta de investigación previa, no como servicio de producción. |
| SQLite en disco local persistente, con WAL | La aplicación tiene un recolector con escrituras acotadas y consultas predominantemente de lectura. Una base embebida evitaba operar otro servicio. Se eligió serializar las escrituras, mantener las descargas fuera de las transacciones y usar copias consistentes. PostgreSQL era una alternativa si la carga o la topología exigían persistencia remota o varios escritores/instancias. No se justificaba mantener dos motores. |
| API de lectura y recursos web del mismo origen | Un contrato REST/JSON evita acoplar la interfaz a los formatos externos; no se necesitaban GraphQL, gRPC ni un servidor de renderizado adicional. Las consultas de meteorología se realizan sobre la información conservada localmente; las teselas cartográficas son una dependencia externa diferenciada. |
| Despliegue en una VM Linux con Docker y disco persistente | Permite ejecutar los ciclos independientemente de las visitas y preservar datos al reemplazar el contenedor. Se prefirió una solución portable a un host equivalente frente a plataformas con suspensión por inactividad o disco local efímero. La decisión por Azure estuvo condicionada a disponibilidad y costos; no se acreditó gratuidad permanente. |

Las decisiones funcionales y la investigación de proveedores se conservan en [producto y UX](producto-y-ux.md) y [piloto de ingesta](Investigacion-fuentes-piloto-2026-12-28.md). La implementación del monolito, el almacenamiento y la API se identifica en la sección de desarrollo del README.

## 2. Ensayo sintético anterior al desarrollo en Go

El 28 de diciembre se realizó un ensayo exploratorio para comprobar la plausibilidad de conservar un mes de observaciones en SQLite. Se partió de los 23 grupos estación/sensor encontrados en el piloto, suponiendo, solo para dimensionar, que cada grupo publicaba cada 10 minutos: 23 × 144 × 30 = 99.360 registros. No todos los grupos tienen esa cadencia real.

Entorno: SQLite 3.55.0 mediante Python, x86-64 con 9 CPU lógicas, tablas sintéticas y no el esquema ni el controlador Go definitivos.

| Prueba | Resultado registrado |
|---|---|
| Inserción inicial y tamaño del archivo | 99.360 filas; 0,184 s; 6,613 MiB tras consolidar WAL. |
| Deduplicación | Reenvío de 23 claves sin aumento del número de filas. |
| Lectura concurrente | Ocho lectores, 800 operaciones de resumen de 23 grupos junto con histórico de 24 h; mediana 76,17 ms, p95 85,42 ms, máximo 105,95 ms. |
| Escritura concurrente con lectores | 30 transacciones de 23 filas cada una; p95 de escritura 14,72 ms; 100.050 filas finales e integridad correcta. |
| Copia consistente | Copia SQLite con 100.050 filas e integridad correcta. |

**Interpretación:** estos resultados respaldaron la viabilidad preliminar de una base embebida para ese escenario. No constituyen latencia HTTP, capacidad de producción, medición de la VM, estimación de costos ni una prueba del motor integrado en Go. Tampoco acreditan una restauración de la aplicación desplegada. Los resultados se recuperaron del informe de la fase 03 (`03_Arquitectura_y_seleccion_de_tecnologias.md`); el script y sus datos sintéticos originales no están versionados en este repositorio, y el ensayo no se repitió al consolidar este registro. Para la evidencia del sistema implementado, consultar las instrucciones de prueba del [README](../README.md) y las mediciones del [informe de fase 06](Informe-06.md).

## 3. Evolución frente al diseño inicial

- Se propuso React, TypeScript y Vite para la interfaz. La entrega real utiliza HTML, CSS, JavaScript nativo y Leaflet integrados en el binario Go, sin servidor Node en producción. La estructura Go quedó organizada en archivos del módulo raíz. Se conserva el diseño de una unidad de aplicación, no la estructura de carpetas ni el stack web propuestos.
- Se evaluó `modernc.org/sqlite` como candidato. El controlador fijado en [go.mod](../go.mod) es `ncruces/go-sqlite3`. El esquema, límites de adquisición, política de conflictos, retención y copia vigentes se describen en el README y en el código; los valores provisionales de fase 03 no los reemplazan.
- El diseño condicionaba cualquier acumulación de lluvia a la verificación de la semántica de los intervalos. La implementación mantiene la fecha original de IDEAM sin inventar instante UTC ni publicar la suma horaria, tal como documenta el README. Los ensayos sintéticos de acumulación no verificaron la semántica de la fuente real.

### Primera implementación y continuidad de las pruebas

En la fase 04 (28 de diciembre de 2026) se decidió priorizar el backend y utilizar una interfaz básica como consumidor de la API y banco de pruebas de extremo a extremo, antes de desarrollar la experiencia pública definitiva. La interfaz revisada en esa fase mostraba explícitamente una reproducción histórica con reloj fijo del día 28: demostraba consumo y visualización, pero no acreditaba adquisición en vivo ni actualización continua. Por ello se separó la validación técnica del backend de la evolución posterior de la interfaz. Esta decisión de alcance es histórica, no una restricción al diseño actual.

La transición de la primera implementación en Node 0.1 al monolito en Go conserva una referencia concreta: [la base SQLite comprimida](../testdata/node-v01.db.gz) y [las respuestas JSON comprimidas](../testdata/node-v01.json.gz), capturadas exclusivamente en REPLAY, no a partir de datos en vivo del usuario. En [`TestNodeParity`](../store_test.go) se contrastan las respuestas de la API de Go tanto desde una reproducción reconstruida como desde una copia de la base de referencia Node; el [informe de fase 06](Informe-06.md) registra 37 respuestas comparadas con cada una de las dos bases. Esta evidencia permite preservar el comportamiento del contrato al cambiar de implementación, pero no sustituye la prueba de adquisición LIVE, la cual exige un diagnóstico independiente. No es necesario recuperar el código Node como dependencia de producción.

## 4. Criterios para reconsiderar las decisiones

Son criterios históricos de reevaluación, no tareas pendientes ni requisitos nuevos:

- Revisar SQLite si se observa contención sostenida de escritura, necesidad real de varias instancias o incompatibilidad con el almacenamiento local persistente. WAL presupone que los procesos comparten el mismo host y no debe trasladarse sin validación a almacenamiento compartido por red ([documentación SQLite](https://www.sqlite.org/wal.html)).
- Revisar el alojamiento si mediciones de recursos, continuidad de ejecución, persistencia o costos lo justifican; no sustituir la infraestructura por una plataforma incompatible con el recolector continuo sin abordar esas condiciones.
- Añadir servicios, dependencias o una separación de procesos únicamente ante evidencia de un beneficio concreto que compense su costo de mantenimiento.

El objetivo es conservar el razonamiento original sin convertir un diseño preliminar superado en un plan de refactorización.
