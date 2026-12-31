# Tiempo Popayán · Validación técnica y funcional 05

**Go 0.2 · 29 de diciembre de 2026 (hora de Colombia).**

Registro histórico de la primera validación del núcleo Go, anterior al radar y a la interfaz definitiva. Complementa el [dimensionamiento previo de fase 03](decisiones-arquitectura.md) y precede a la [implementación y validación 06 (0.3.0)](Informe-06.md). No describe la disponibilidad, cobertura ni rendimiento actuales del servicio desplegado.

## Alcance, entorno y criterio

Se auditó el paquete inicial `Tiempo-Popayan-Go-v0.2.0(1).zip` (SHA-256 `03d67f23bdbe9a10ea93dd620b927018f1b11226a63ec40d65a6ae9bae363bb3`) y posteriormente sus fuentes corregidas. La versión Node 0.1 dejó de ser la referencia de adquisición; sus capturas REPLAY se conservaron únicamente para comprobar compatibilidad. La aplicación Go se ejecutó en Ubuntu 24.04 bajo WSL2, Linux amd64, Go 1.27.5, con SQLite (esquema 1) y base independiente de validación. La adquisición real se probó con un ejecutable compilado desde fuente con CGO desactivado. Se excluyeron radar, satélite, alertas y despliegue de esta fase, no del alcance de versiones futuras.

## 1. Adquisición real, fallos y recuperación

Arranque en LIVE a las 08:55:16 con una base vacía; ventana inicial de 63 minutos hasta las 09:58:48, seguida de otras verificaciones hasta las 11:04. Diez ciclos registrados en la ventana inicial: 5 OK, 2 DEGRADED con datos y 3 ERROR.

| Fuente (intervalo nominal de consulta) | Evidencia de esa ejecución |
| --- | --- |
| METAR SKPP (15 min) | TIMEOUT inicial a los 15.001 ms; recuperación automática con 48 valores en 9.217 ms. Posterior HTTP 502, nuevo éxito y dos lotes de 48 repeticiones sin inserciones. Tres ciclos OK y dos errores. |
| IDEAM (30 min) | 603 aceptados, uno rechazado, estado DEGRADED/PARTIAL. El siguiente lote repitió los 603 sin insertar filas. Un HTTP 503 posterior conservó la última descarga válida. A las 10:29 volvió a recibir datos. |
| Open-Meteo (60 min) | Dos ciclos OK, cada uno con 48 horas aceptadas; 667 y 599 ms. La consulta no identifica la emisión del modelo. |

A las 09:12 se verificaron cuatro lecturas SKPP con estado FRESH, observadas a las 09:00 (12,1 minutos de edad): 21 °C, punto de rocío 18 °C, viento 2 kt y ajuste altimétrico 1020 hPa. A las 10:37 se mostraron 47 horas todavía vigentes del pronóstico de 48 horas.

Se observaron aislamiento entre proveedores, conservación de datos y recuperación sin reiniciar el servicio ante los fallos transitorios. Los pequeños retrasos observados respecto del próximo intento no se investigaron. **El intervalo de consulta no garantiza nuevas mediciones, ni un resultado OK demuestra frescura de todos los datos.** No se midió continuidad prolongada ni un SLA.

### Calidad y cobertura de origen IDEAM

Tras una consulta diagnóstica que también devolvió HTTP 503, una consulta directa exitosa al conjunto [57sv-p2fu](https://www.datos.gov.co/d/57sv-p2fu), filtrada por los cuatro códigos de estación del catálogo y ordenada por `fechaobservacion DESC,codigoestacion,codigosensor,:id` (límite de 1.000), devolvió 604 filas:

| Estación | Filas de origen | Aceptadas |
| --- | ---: | ---: |
| El Tablazo (`0026015010`) | 269 | 269 |
| Arrayanales (`0026015040`) | 230 | 229 |
| Puente Carretera (`0026027200`) | 105 | 105 |
| Molinos (`2601700104`) | 0 | 0 |
| Total | 604 | 603 |

El rechazo localizado en Arrayanales correspondió al sensor `0103` (velocidad del viento), marca original `2026-12-28T13:10:00.000`, valor **201,7 m/s**, fuera del rango técnico de 0–150 m/s del [catálogo](../catalog.json). Así se explicó la parcialidad de la muestra, sin ampliar el rango ni afirmar que todos los demás valores tengan validación meteorológica. No se atribuye el mismo rechazo a lotes posteriores. La ausencia de Molinos en la respuesta no demuestra un error del adaptador ni su cierre permanente. La presión de Arrayanales también faltaba; inicialmente había valores utilizables en 19 de 24 sensores IDEAM configurados.

Los 603 registros conservaron `observed` nulo y marca original, sin zona confirmada. La API los mostró como UNVERIFIED_TIME. La primera recepción y las repeticiones no acreditan antigüedad de observación, extremo del intervalo ni lluvia reciente. No se calcularon sumas horarias. Los límites de producto vigentes se explican en el [README](../README.md).

## 2. Integridad y operación local

| Prueba realizada | Resultado histórico |
| --- | --- |
| Base LIVE, inspección SQLite de solo lectura | 651 observaciones únicas (603 IDEAM + 48 valores METAR); `quick_check = ok`, `foreign_key_check = []`, cero discrepancias; 48 horas de pronóstico almacenadas. |
| Repeticiones reales | Los 603 registros IDEAM y 48 METAR repetidos conservaron `first_seen` y actualizaron `last_seen`, sin incrementar filas. Otros cuatro valores METAR elevaron después el total a 655. |
| Copia de base con el servicio activo (`--backup`, VACUUM INTO) | 248 KB; verificación independiente de integridad y claves foráneas correcta; esquema 1, 651 observaciones y 48 horas. |
| Restauración aislada | Se modificó solamente `nextAttempt` en una copia del respaldo para impedir consultas externas durante el ensayo. Una instancia separada respondió a salud y resumen con cinco estaciones, tres fuentes y 47 horas vigentes. Terminó con código 0. El respaldo original quedó intacto. |
| Reinicio real con SIGTERM | Se liberó el puerto, se comprobó integridad y se abrió la misma base; 655 observaciones antes y después, salud correcta y próximos intentos conservados. |

Los ensayos automatizados de deduplicación, conflictos, retención, rollback, última información válida y copia/restauración completaron las comprobaciones reales. Cero discrepancias en una captura no garantiza que nunca existan conflictos. El ensayo no consistió en una prueba de retención operando durante 30 días reales ni en una restauración en producción.

## 3. Contrato y regresión del diagnóstico

- Línea base en WSL: 13 pruebas principales aprobadas, 70,4 % de cobertura de sentencias. `go mod verify`, `go vet` y detector de carreras correctos. `TestNodeParity` cotejó 37 respuestas contra cada una de dos bases de referencia (74 comparaciones); no era una prueba LIVE.
- 11/11 respuestas representativas del binario Linux en REPLAY contrastadas con JSON Schema Draft 2020-12 y comprobación de formatos según OpenAPI. No se certificó exhaustivamente todo el contrato.
- 15/15 comprobaciones HTTP en LIVE: salud, resumen, listado, detalle, fuentes, pronóstico y series de 24/168 h (200); ventanas 0/9999 (400); estación/sensor inexistentes y rutas a la base o fixtures (404); POST (405).
- La interfaz básica de escritorio confirmó lecturas recibidas, gráfica/tabla de pronóstico con horas vigentes, serie de El Tablazo (70 filas en la ventana de 24 h), cero distinto de ausencia y estados de fuente. No se extendió esta prueba a accesibilidad o dispositivos móviles físicos.

**VAL-001 — falso positivo de `--check-live`.** Antes de la corrección, el diagnóstico podía devolver 0 con estados de proveedor OK pero observaciones METAR y pronóstico antiguos, o con cero registros aceptados. Se reprodujo mediante una copia de datos históricos servida en modo LIVE con consultas externas suspendidas y respuestas controladas. No era un fallo de la adquisición o almacenamiento.

Se corrigió únicamente el diagnóstico en [main.go](../main.go): exige modo LIVE, las tres fuentes conocidas una sola vez, estado OK y aceptados positivos, temperatura SKPP disponible y FRESH, y pronóstico FRESH con horas vigentes. [`TestProbeLiveValidation`](../probe_test.go) incorpora ocho casos: válido, REPLAY, cero aceptados, METAR antiguo, temperatura ausente, pronóstico antiguo, pronóstico vacío y fuente degradada.

Después de corregir: 14 pruebas principales, 74,2 % de cobertura de sentencias, ocho subcasos aprobados, `go vet` y detector de carreras correctos. Se reconstruyeron y verificaron las huellas de los binarios Windows y Linux amd64; la compilación Windows corregida y Docker no se ejecutaron en esta fase.

En la verificación real final de las 11:04, `--health` devolvió 0; METAR reciente y pronóstico FRESH con 47 horas vigentes, pero IDEAM seguía DEGRADED/PARTIAL (577 aceptados en ese intento). `--check-live` devolvió 1, **resultado esperado** de la condición estricta, no una caída del servicio. Documenta un motivo concreto para mantener separados el diagnóstico local de salud y el de adquisición. La frescura temporal de IDEAM no queda probada aunque el diagnóstico estricto devuelva 0. Esta corrección y su contrato se conservan en las fuentes y el README posteriores.

## 4. Rendimiento HTTP y dimensionamiento del núcleo Go

A diferencia del ensayo preliminar de fase 03, se probó la API del sistema implementado (Go y esquema SQLite reales) en WSL, con 8 CPU lógicas. Dos pasadas: 400 GET locales por pasada, 100 por ruta y diez clientes concurrentes, con lectura y parseo JSON, cero errores. La segunda usó una copia aislada con 23 sensores × 144 muestras/día × 30 = 99.360 registros sintéticos IDEAM y 48 valores METAR históricos (99.408 observaciones totales), 35,42 MiB de archivo e integridad correcta. La adquisición externa quedó deshabilitada en esa instancia.

| Ruta del núcleo | Base LIVE: p95 / máximo (ms) | 30 días sintéticos: p95 / máximo (ms) |
| --- | ---: | ---: |
| `/api/v1/overview` | 39,83 / 184,75 | 37,89 / 52,02 |
| `/api/v1/forecast` | 7,59 / 170,45 | 5,60 / 23,16 |
| `/api/v1/stations` | 35,78 / 182,95 | 36,00 / 47,99 |
| `/api/v1/stations/0026015010/observations?sensorId=0240&hours=24` | 7,65 / 175,13 | 6,71 / 27,39 |

Duraciones: 0,78 s con datos LIVE y 0,671 s en escenario sintético. En la segunda pasada la memoria residente del proceso pasó de 12,46 a 19,34 MiB (pico medido 19,34 MiB); tiempo CPU 1,060 s, equivalente a 1,58 núcleos durante esa pasada.

Las cuatro rutas cumplieron el criterio histórico p95 ≤ 500 ms con diez clientes en lectura local. El volumen sintético supone la misma cadencia para todos los sensores solo para dimensionar; no constituye 30 días de observaciones reales. Son mediciones breves del núcleo sin radar, no del contenedor, la VM, el frontend actual ni la operación sostenida con escrituras concurrentes. No proyectar sus recursos ni latencias a versiones posteriores.

## 5. Conclusión y continuidad

La fase 05 se cerró con el backend Go apto para continuar al desarrollo de la experiencia de usuario: adquisición comprobada de las tres fuentes del núcleo, fallos aislados, almacenamiento recuperable, contrato de lectura y rendimiento local proporcionado. La semántica temporal y la cobertura de IDEAM siguieron siendo limitaciones de fuente; no se certificaron precisión meteorológica, disponibilidad a largo plazo, accesibilidad, Docker o preparación de producción. Las versiones y verificaciones posteriores tienen sus propios informes, incluido [0.4.0](Informe-040.html).

Para volver a ejecutar las regresiones conservadas, desde la raíz con Go disponible:
```sh
go mod verify
go test -count=1 -cover ./...
go vet ./...
go test -race -count=1 ./...
go test -count=1 -v -run '^(TestProbeLiveValidation|TestNodeParity)$' .
```

Los resultados originales proceden del informe `05_Informe_validacion_tecnica_y_funcional_Tiempo_Popayan_V0.2.md`, las salidas de terminal de WSL y las capturas aportadas el 29 de diciembre de 2026, y las comprobaciones independientes del binario REPLAY. La base temporal LIVE, los scripts ad hoc de carga y el registro integral de terminal no fueron versionados. Las cifras se recuperan como evidencia histórica documentada, no como pruebas repetidas durante esta consolidación ni puntos de referencia obligatorios para la versión actual. Las pruebas versionadas y sus datos reproducen los casos de regresión; pueden dar coberturas y tiempos distintos en la versión actual.
