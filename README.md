# MeteoPubenza · Clima en Popayán · 0.4.0

[La mascota, el estado actual y los paisajes](docs/paisajes.md) usan la observación del aeropuerto SKPP. Se conserva el contrato predeterminado de la API 0.3.4 y se añade una opción de lectura para la tarjeta de SKPP.

Backend en Go, SQLite y cliente HTML, CSS y JavaScript. El ejecutable incluye el frontend, la API, el esquema y las capturas del piloto. No necesitas Node.js, npm, Go ni un servidor adicional para ejecutar los binarios incluidos. Los datos en vivo requieren conexión a Internet.

La [investigación de producto y experiencia de usuario](docs/producto-y-ux.md) recoge el propósito de Tiempo Popayán, el análisis de referentes, los requisitos funcionales y las decisiones de alcance que guiaron el desarrollo.

El [informe de validación del despliegue inicial (fase 07)](docs/Informe-07.md) recoge el ensayo Docker, las decisiones de dimensionamiento y operación en Azure, HTTPS, la prueba de persistencia y la transición posterior a CI/CD. Las mediciones corresponden al laboratorio histórico; no certifican el estado actual.

El [Informe 08 — CI/CD](docs/Informe-08.md) documenta el flujo operativo GitHub Actions → GHCR → Azure, la promoción manual por digest, la autenticación federada, las pruebas aisladas de rollback e idempotencia y la evidencia de la primera actualización en producción. Un push a `main` ejecuta CI; la publicación y el despliegue son operaciones manuales independientes.

## Inicio rápido

Extrae el ZIP completo en una carpeta nueva. El directorio raíz es `meteopubenza`. Usa el mismo directorio de trabajo en todas las ejecuciones para localizar la base relativa.

| Modo | Windows x64 | Ubuntu WSL x86-64 | Navegador |
|---|---|---|---|
| Captura histórica | Abre `Ver-piloto.cmd` | `./bin/tiempo-popayan --replay` | http://127.0.0.1:8788 |
| Consultas reales | Abre `Iniciar.cmd` | `./bin/tiempo-popayan` | http://127.0.0.1:8787 |

En WSL, si el ZIP perdió el permiso de ejecución, usa `chmod +x bin/tiempo-popayan`. Mantén abierta la terminal. Ctrl+C solicita un cierre ordenado. La reproducción utiliza una base en memoria con reloj fijo al 28 de diciembre de 2026, independiente de la base real. Comprueba 26 °C en el aeropuerto, 0 mm en El Tablazo, 1,6 mm en Puente Carretera y 34 horas futuras cuando seleccionas 48 h.

### Cambios de la versión 0.4.0

- La pantalla inicial reúne la lectura del aeropuerto y el mapa en móvil. El reproductor se sitúa bajo el mapa y distingue la hora de la imagen de la hora de las observaciones.
- El pronóstico resume solo las horas disponibles en cada ventana. Estaciones conserva el historial de los sensores y Fuentes muestra el estado de cada consulta antes de sus detalles.
- Se mantiene el comportamiento de la estimación urbana y se indica cuándo falta medición directa. Los colores de los ecos se leen como referencia cualitativa.
- Abre la [comparación visual y las pruebas](docs/Informe-040.html) en tu navegador. Las capturas de informes anteriores describen sus respectivas versiones.

### Cambios de la versión 0.3.4

- Los marcadores cercanos se separan al cambiar la escala. Las líneas indican la posición de las estaciones cuando el icono se aparta de ella. En el mapa ampliado en horizontal, la ficha tiene prioridad sobre el panel del radar en pantallas de poca altura. Cierra la ficha para volver al panel.
- Si la estación sigue disponible al actualizar, su ficha permanece abierta y muestra la nueva lectura. Se conserva el foco del enlace al historial.
- Si falla el resumen, el aviso identifica las estaciones y el pronóstico. Fuentes sigue mostrando el diagnóstico del radar. Si falla también la consulta de radar, la aplicación identifica el último informe conservado.
- Se mantienen el esquema de la base, los intervalos de consulta y el cálculo experimental del radar. Para las pruebas de esta versión consulta [la verificación de los tres casos](docs/Informe-034.md).

### Cambios de la versión 0.3.3

- En modo en vivo se consulta el resumen de la API local cada minuto con la pestaña visible para actualizar la mascota en todas las secciones. El intervalo de descarga de cada proveedor se mantiene. El panel de Estaciones y la tabla abierta del pronóstico conservan su contenido mientras los consultas.
- Un guion sobre fondo gris indica que falta una lectura utilizable para el marcador. La lluvia de 0 mm conserva su símbolo azul. Una temperatura antigua en el aeropuerto se identifica con un marcador ocre. En Estaciones puedes comprobar cuántos sensores tienen valores y cuáles faltan. El recuento indica disponibilidad, sin garantizar actualidad.
- Si falla la primera imagen del radar se muestra «Sin imagen». Si falla un cambio de fotograma dentro de la misma secuencia se mantiene la última imagen visible con su hora.
- El [informe de validación](docs/Informe-033.md) detalla los resultados y cómo repetir las pruebas.

### Cómo leer la vista inicial

El mapa abre el municipio. Pulsa Ciudad para acercarte. Al seleccionar un marcador puedes pasar del mapa al historial de su sensor. En Capas puedes cambiar la opacidad, ver los píxeles originales, ocultar el radar, las estaciones, el límite municipal o el callejero. El botón de ampliación y Escape permiten entrar y salir del mapa a pantalla completa.

La reproducción usa dos archivos históricos independientes. Las estaciones y el modelo corresponden al **28 de diciembre de 2026**. El radar reproduce **la segunda captura del día 29**, con 17 imágenes de Munchique y 15 del compuesto. Ningún proveedor meteorológico recibe peticiones en este modo. El navegador intenta cargar la cartografía de OpenStreetMap por Internet. Sin conexión se conservan el contorno DANE y los puntos locales.

Elige el radar y pulsa reproducir. Cada paso corresponde a una imagen observada, con su hora de Colombia. Hay saltos de diez minutos. La ubicación es aproximada. Los colores se extraen de la imagen publicada y no permiten determinar milímetros ni lluvia exacta en una calle. Las zonas sin color incluyen puntos sin información. Consulta el GIF original para contrastar el resultado. La aplicación no emite alertas.

### Estimación experimental en el casco urbano

En **Ciudad**, selecciona **Munchique** y abre **Capas → Estimar ecos en Popayán**. La opción se inicia apagada. También funciona con Automático si está mostrando Munchique y se ha reconocido el símbolo de la ciudad. No está disponible en el Compuesto.

El contorno violeta identifica la zona con estimación. Los colores dentro del contorno se calculan a partir del entorno y, cuando es posible, del movimiento reciente. Los puntos sin suficiente señal se quedan sin estimar. El rayado se puede ocultar por separado. Ni la transparencia ni la falta de estimación indican tiempo seco. Para comparar, desmarca la opción o abre el GIF original.

En la reproducción incluida, a las 14:56 HLC solo se estiman 4 de los 97 puntos, cerca del borde sureste. A las 13:31 no hay suficiente señal. El [informe de la versión 0.3.2](docs/Informe-032.md) muestra una segunda secuencia con más ecos y las pruebas realizadas.

### Funcionamiento del radar

La opción **Automático** da prioridad a Munchique si la última imagen tiene menos de 30 minutos. Si falta o está antigua, se usa el compuesto reciente. Cuando solo se conservan secuencias antiguas, se indica su antigüedad y se muestra la más reciente. La selección manual se mantiene durante las actualizaciones de la página abierta. Al recargar se vuelve al modo automático. Cada secuencia procede de un solo producto. Una reproducción en curso puede retrasar el cambio hasta que se detenga.

En **Capas** puedes desactivar el rayado de los símbolos del IDEAM. Indica píxeles ocultos por el círculo de ciudad o el triángulo de la antena cuando se identifican en el GIF. La detección depende de la plantilla y omite los textos. El rayado no representa el alcance del radar. Cambiar de producto puede reducir la zona oculta, pero ninguno garantiza una vista completa del centro.

En **Fuentes** se puede consultar el tipo de archivo, estado HTTP, bytes leídos, fallos consecutivos y el próximo intento. Tras el primer fallo transitorio se programa un reintento a los 90 segundos, respetando Retry-After si exige más espera. Los fallos consecutivos llevan al intervalo habitual, después al doble y finalmente al cuádruple. HTTP 429 y errores de calibración siguen el intervalo habitual desde el primer fallo. Un éxito reinicia la cuenta.

[Informe y capturas de la versión 0.3.1](docs/Informe-031.md)

### Cambio seguro desde una versión anterior en WSL

Si ya tienes la versión 0.3.4 en `~/projects/tiempo-popayan-v0.3.4`, detén su servidor con Ctrl+C antes de usar el mismo puerto o base. Evita ejecutar dos recolectores sobre el mismo archivo. La versión 0.4.0 conserva el esquema 1, incluida la tabla de conflictos, así como los formatos de fecha y los datos JSON. No requiere conversión. La opción más prudente para la primera ejecución es generar una copia independiente con la propia aplicación.

Desde la carpeta nueva extraída en WSL ejecuta lo siguiente si existe la base anterior en su ruta predeterminada.

```bash
chmod +x bin/tiempo-popayan
mkdir -p data
DB_PATH="$HOME/projects/tiempo-popayan-v0.3.4/data/tiempo.sqlite" ./bin/tiempo-popayan --backup data/tiempo.sqlite
```

Verifica que el comando finalice correctamente antes de iniciar `./bin/tiempo-popayan`. El destino debe ser nuevo. La copia usa VACUUM INTO y comprueba integridad y claves foráneas. Si no existe una base previa, basta con iniciar el servidor para crear una vacía. La base de desarrollo del piloto en Python tiene otro esquema y no es un origen compatible.

Para volver a la versión anterior, detén la nueva y vuelve a iniciar el proyecto anterior con su propia base. Al usar copias independientes, los registros posteriores al cambio quedan en la base nueva. No copies únicamente el archivo principal mientras WAL esté activo.

### Verificaciones rápidas

En otra terminal, desde el directorio del proyecto, ejecuta `./bin/tiempo-popayan --health` para comprobar el modo en vivo o `./bin/tiempo-popayan --replay --health` para el archivo. El código de salida 0 indica que la aplicación y el almacenamiento responden. En Windows puedes usar `.\bin\tiempo-popayan.exe` con las mismas opciones.

`./bin/tiempo-popayan --check-live` consulta la API local e imprime los estados, causas, cantidades, última recepción y horas futuras disponibles. Exige LIVE, las tres fuentes del núcleo una sola vez, estado OK y aceptados positivos, temperatura SKPP reciente y pronóstico reciente con horas vigentes. Sale con 1 ante incumplimiento, incluso IDEAM parcial. La frescura de IDEAM no se puede verificar. El radar tiene diagnóstico independiente. Puedes comprobarlo también en **Fuentes**. Actualizar vuelve a consultar la API local, sin forzar nuevas descargas. Una respuesta correcta del proveedor no demuestra recencia de cada medida.

## Desarrollo con Go

La entrega se construyó con Go 1.27.5 y CGO desactivado. El módulo declara Go 1.26 como mínimo. La instalación de Windows realizada para el desarrollo está en `tools/go` del espacio de trabajo, fuera del ZIP y sin cambios globales en PATH. Si trabajas en la carpeta original con PowerShell puedes activarla en la sesión con `$env:Path = (Resolve-Path ..\tools\go\bin).Path + ";" + $env:Path`.

En Ubuntu WSL x86-64 sin Go puedes instalar la misma versión en tu usuario. El script usa curl, tar y sha256sum. Descarga desde [go.dev](https://go.dev/dl/), valida SHA-256 y no edita tu perfil ni necesita sudo.

```bash
bash scripts/instalar-go-wsl.sh
export PATH="$HOME/.local/go-1.27.5/bin:$PATH"
go version
```

Compila desde la raíz. El primer desarrollo con una caché vacía necesita descargar módulos. El frontend está integrado con go:embed, así que debes volver a compilar si cambias los archivos web.

```bash
go mod download
go mod verify
go test -v ./...
go vet ./...
go build -trimpath -o bin/tiempo-popayan .
go run . --replay
```

En Windows cambia la salida a `bin/tiempo-popayan.exe`. Para medir la lectura local del resumen de prueba ejecuta `go test -run '^$' -bench BenchmarkOverview -benchmem`. La prueba usa la captura en memoria sin red. No equivale a una prueba de carga en producción.

### Organización

| Archivo | Responsabilidad |
|---|---|
| main.go | Configuración, servidor, arranque, diagnóstico y apagado |
| model.go, catalog.json | Catálogo de puntos y sensores, modelos, recursos integrados |
| providers.go | Validación y normalización meteorológica |
| ingest.go | Clientes HTTPS, programación por fuente y reproducción |
| store.go, schema.sql | Persistencia, transacciones, conflictos, retención y copia |
| queries.go, http.go | Consultas locales y contrato de lectura |
| radar.go, radar_decode.go, radar_policy.go | Descarga, lectura de títulos, verificación de cuadrícula, caché y entrega de radar |
| web/ | Mapa Leaflet, reproducción, estaciones, series y pronóstico |
| docs/openapi.json | Contrato OpenAPI 3.1 |
| testdata/ | Datos de referencia comprimidos para cotejar con Node 0.1 |

Se conserva el monolito con una goroutine por proveedor. Las descargas ocurren fuera de las transacciones. Una conexión SQLite local serializa las escrituras y mantiene las opciones de conexión. Las consultas compuestas leen un conjunto consistente respecto a los lotes entrantes. Se eligió [ncruces/go-sqlite3](https://pkg.go.dev/github.com/ncruces/go-sqlite3/driver) como controlador database/sql para compilar Windows y Linux sin CGO. Las dependencias se fijan en go.mod y go.sum. Las licencias se incluyen en THIRD_PARTY.txt.

El [registro de decisiones de arquitectura y dimensionamiento preliminar](docs/decisiones-arquitectura.md) conserva las alternativas evaluadas, el ensayo sintético de SQLite y los criterios históricos de reevaluación.

El [informe histórico de validación técnica del núcleo Go (fase 05)](docs/Informe-05.md) documenta la adquisición real, la recuperación ante fallos, la corrección del diagnóstico y la carga HTTP medida antes de integrar el radar.

Para conocer los resultados y límites del ensayo previo a la implementación, consulta la [investigación exploratoria de fuentes y el piloto de ingesta del 28 de diciembre de 2026](docs/Investigacion-fuentes-piloto-2026-12-28.md). Es evidencia histórica, no una descripción de las fuentes activas del producto.

La [investigación de radar y cartografía del 29 de diciembre de 2026](docs/Investigacion-radar-cartografia-2026-12-29.md) documenta las fuentes alternativas descartadas en los ensayos, el origen del límite DANE y la evidencia de las dos rondas de GIF que precedieron a su integración.

## Datos y límites

| Fuente | Consulta | Tratamiento |
|---|---|---|
| [NOAA Aviation Weather Center](https://aviationweather.gov/data/api/) | Cada 15 min | Reportes de 12 h para SKPP. obsTime Unix indica observación. receiptTime indica recepción de AWC. Se conserva qcField. Frescura de 120 min por variable. HTTP 204 conserva registros previos. |
| [IDEAM y terceros](https://www.datos.gov.co/d/57sv-p2fu) | Cada 30 min | Cuatro códigos y hasta cuatro páginas de 1000 filas con orden explícito. Si se alcanza el límite se indica degradación. La paginación sobre una fuente cambiante no garantiza cobertura completa. |
| [Open-Meteo](https://open-meteo.com/en/docs) | Cada 60 min | Tres días calendario para 2,45 / −76,61 y hasta 48 horas futuras. La captura antigua aporta dos días. Se conserva la celda devuelta y se desconoce la emisión. Lote reciente hasta 180 min y con horas vigentes. |

La lluvia de IDEAM 0240 se expresa en mm acumulados en 10 minutos. La marca original no confirma zona ni extremo del intervalo. Se conserva como texto, sin observado UTC ni suma horaria. La ventana de la serie se basa en primera recepción y el desempate se hace por texto original. Los valores de cero, ausentes, incompatibles y en conflicto se distinguen. No se interpolan huecos ni se infieren condiciones de toda la ciudad. Los límites de rango son filtros técnicos de plausibilidad.

La temperatura pronosticada es puntual. La precipitación y la probabilidad de superar 0,1 mm corresponden a la hora anterior a validAt. Un nulo aislado se conserva indicando parcialidad. Unidades inesperadas, horas discontinuas y series totalmente vacías invalidan el conjunto. La recepción de un nuevo lote válido reemplaza al anterior en una sola transacción. La API devuelve EXPIRED al agotarse las horas futuras.

Identidad de una observación por punto, sensor y marca original. Las repeticiones mantienen la primera recepción. Los valores contradictorios se apartan como CONFLICT hasta revisión. Retención objetivo de 30 días por observación o primera recepción, con eliminación de hasta 5000 registros por ciclo. Plazo de solicitud de 15 s, tope de 50 s por ciclo y 2 MiB por respuesta. Los errores esperan al ciclo siguiente, con espera adicional si lo requiere Retry-After. Los reinicios respetan la próxima consulta persistida.

Atribuciones a IDEAM y entidades de origen, NOAA/NWS Aviation Weather Center y [Open-Meteo](https://open-meteo.com/) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) para los datos del último proveedor. Los datos fueron seleccionados y los horarios confirmados se muestran en America/Bogota. Uso local educativo no comercial. Consulta las [condiciones](https://open-meteo.com/en/terms) antes de publicar. Las consultas y horas originales se documentan en fixtures/origin.json.

## API y operación

Solo GET. El núcleo usa mode y asOf. Radar usa mode y checkedAt. HTTP 200 también con ausencia de datos o fallos parciales de fuentes. La salud local es independiente de Internet. Ejemplos para el modo en vivo.

```bash
curl http://127.0.0.1:8787/healthz
curl http://127.0.0.1:8787/api/v1/overview
curl http://127.0.0.1:8787/api/v1/stations
curl http://127.0.0.1:8787/api/v1/stations/SKPP
curl "http://127.0.0.1:8787/api/v1/stations/0026015010/observations?sensorId=0240&hours=24"
curl http://127.0.0.1:8787/api/v1/forecast
curl http://127.0.0.1:8787/api/v1/sources
curl http://127.0.0.1:8787/api/v1/radar
```

Ventanas de 24, 48 y 168 horas, hasta 2000 lecturas. Variables PORT y DB_PATH opcionales. Por defecto se usa 127.0.0.1 y data/tiempo.sqlite. En Docker, `docker compose up --build` construye una imagen multietapa con usuario sin privilegios, volumen local y publicación limitada a localhost. Reserva IN_CONTAINER=1 para este modo. Ejecuta `docker compose down` para detenerlo sin borrar el volumen.


## Radar y conservación de datos

El manifiesto GET /api/v1/radar se consulta independientemente del resumen. Cada producto expone el último intento, la causa, el estado temporal y, cuando existe, la secuencia. Un fallo conserva la última versión válida. Una imagen de 30 minutos o más se muestra antigua. La hora de la información es observedAt. La hora de descarga o renderizado no cambia su antigüedad. Para probar el contenido de los enlaces del manifiesto usa el mismo servidor local.

- RADAR_MINUTES admite enteros entre 5 y 120. Valor predeterminado de 10 minutos para Munchique y el doble para el compuesto. RADAR_DISABLED=1 detiene las consultas externas de radar en LIVE. El resto del núcleo sigue funcionando. Las consultas web no fuerzan descargas.
- Cada consulta tiene hasta 25 s y 12 MiB. Se usa un único trabajador con contexto de 50 s y cancelación entre imágenes. Se permiten hasta 24 imágenes y 290 millones de píxeles codificados por conjunto. El análisis rechaza plantillas incompatibles, horas futuras o con más de 72 h al adquirir, desorden, geometría no reconocida y GIF incompletos. La comparación de caracteres exige suficiente separación entre las dos mejores opciones. La calibración experimental puede rechazar títulos válidos o interpretar mal formas nuevas.
- El proceso mantiene dos versiones por producto en memoria para tolerar lecturas durante una actualización. Guarda únicamente la última versión correcta de cada producto en DB_PATH.radar, junto a la base, en archivos JSON con el GIF y las primeras recepciones. El límite de carga es de 18 MiB por archivo. El GIF se vuelve a analizar al arrancar. No se guardan cookies. La copia SQLite no incluye esta caché. Con el servidor detenido puedes respaldarla aparte o dejar que se regenere por red. Los temporales .incoming- de un cierre abrupto pueden retirarse con el servidor detenido.
- Si una actualización falla, revisa Fuentes y los eventos radar_attempt. RADAR_LENGTH señala una transferencia incompleta, RADAR_MIME un tipo inesperado y los códigos GIF_ indican la comprobación que falló. NETWORK y TIMEOUT indican un problema de acceso. RADAR_TITLE, RADAR_GRID, RADAR_FORMAT y RADAR_TIME requieren revisar las imágenes originales y la calibración antes de aceptar un formato nuevo. CACHE indica que la última versión de memoria no pudo guardarse.
- Para contrastar las 64 apariciones de la prueba 05 define RADAR_TEST_DIR con captura_1-munchique.gif, captura_1-composite.gif, captura_2-munchique.gif y captura_2-composite.gif. Sin esta variable, go test usa la segunda captura incluida. Para probar la navegación inicia REPLAY y ejecuta node scripts/browser.cjs, node scripts/regression.cjs, node scripts/estaciones.cjs y node scripts/interfaz.cjs con Playwright y Chrome instalados. SCREEN_DIR es opcional para capturas. Con el servidor LIVE iniciado, node scripts/live-check.cjs comprueba el contrato de interfaz y node scripts/map-check.cjs permite inspeccionar el mapa y las teselas cargadas.
- Consulta [el informe de la fase 06](docs/Informe-06.md) y [el contrato OpenAPI](docs/openapi.json).

## Procedencia

El radar proviene de los GIF del IDEAM suministrados en la prueba 05. El archivo fit.json contiene parámetros y muestras de caracteres de la primera prueba. Los límites son del DANE, municipio 19001. Callejero © [OpenStreetMap y colaboradores](https://www.openstreetmap.org/copyright). Se incluye la [licencia de Leaflet](web/vendor/LEAFLET-LICENSE.txt). El uso es local y experimental. Antes de una publicación hay que confirmar condiciones de reutilización, atribución, redistribución de las imágenes y capacidad del proveedor cartográfico.
