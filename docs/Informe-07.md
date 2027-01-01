# Tiempo Popayán · Validación del despliegue inicial (fase 07)

**Versión 0.4.0 · 30 de diciembre de 2026, hora de Colombia (31 de diciembre en UTC).**

Registro histórico del paso de la versión distribuida en ZIP a un servicio público en Azure. Continúa el [informe de evaluación de la interfaz 0.4.0](Informe-040.html), que aún no había ejecutado Linux en WSL ni Docker, y contrasta con el [dimensionamiento preliminar](decisiones-arquitectura.md) y las [pruebas del núcleo Go 0.2](Informe-05.md). No es una guía para recrear la infraestructura existente ni una certificación del estado actual del servicio.

## 1. Criterio de despliegue y decisiones

El proyecto había cumplido su propósito de portafolio; se congeló el alcance funcional y se trató el despliegue como un laboratorio reproducible, sin modificar el backend, la interfaz ni el esquema SQLite. El objetivo era verificar que el mismo artefacto probado localmente podía operar en una VM pequeña con HTTPS, persistencia y un procedimiento de recuperación.

| Decisión | Justificación y límites |
| --- | --- |
| Contenedor Go para Linux amd64, imagen multietapa con runtime `scratch` y usuario 1000 | El ejecutable incorpora interfaz, API, esquema y fixtures; no requiere Node ni un servidor web separado para el frontend. La compilación y las pruebas quedan fuera de la VM. El contenedor final no dispone de un shell general; se usa el propio binario para su diagnóstico. |
| Laboratorio con puerto y volumen independientes | Permite probar datos LIVE sin reutilizar la base del desarrollo ni afectar producción. |
| VM única y disco administrado en Azure | Apropiados al alcance y la carga normal observada. No se introdujeron servicios administrados de base de datos, balanceador, registro comercial propio, clúster ni infraestructura de alta disponibilidad. |
| Compose con volumen nombrado, publicación de puerto en loopback y Caddy como proxy inverso | Se preservan la aplicación y su almacenamiento durante una recreación de contenedor. Caddy centraliza TLS y la redirección HTTP a HTTPS; el puerto del backend no se publica directamente a Internet. |
| Traslado inicial de la imagen por archivo comprimido y verificación SHA-256 | Antes de existir el flujo de CI/CD, permitía promover exactamente la imagen probada, evitando compilar en la VM o introducir un registro adicional. No es el mecanismo de entrega actual. |

La selección de infraestructura se basó en la política regional y cuotas observadas en Azure for Students, en la disponibilidad real de SKU y en el costo estimado de operación. Las regiones de Chile Central y Brasil Sur eran alternativas permitidas. La familia B1s tradicional figuraba como no disponible para la suscripción en ellas. Entre las variantes x64 B de segunda generación, `Standard_B2ats_v2` (2 vCPU, 1 GB nominal) ofrecía una alternativa menor frente a las opciones de 4 GB. En la consulta histórica de tarifas minoristas, Chile Central mostraba 0,0132 USD/h para B2ats v2, frente a 0,0146 para B2ts v2, 0,0526 para B2als v2 y 0,0582 para B2ls v2; son tarifas de aquella consulta, no cargos efectivos ni precios vigentes garantizados. La misma cuenta mostraba una franquicia mensual de 750 horas para Linux B2ats v2 y beneficios de disco P6, IP pública y transferencia. Esto justificó probar la opción pequeña sin ampliar recursos. El consumo facturado posterior y la aplicación efectiva de las franquicias no se verificaron durante esta fase; no se puede concluir costo cero.

## 2. Laboratorio Docker local

Entorno: Ubuntu 24.04 en WSL2, Docker Engine 29.10.1, Compose v5.8.1, Docker con 8 CPU y aproximadamente 3,826 GiB de memoria disponible. Se verificaron las huellas de los binarios Linux y Windows del ZIP original. Su SHA-256 era `019578f108f9f64710177b5538b6fdc502f60791c2d0d30e260f294479790678`. El Dockerfile de aquella entrega compilaba con Go 1.27.5, `CGO_ENABLED=0`, verificación de módulos y `go test ./...` como requisito para construir la imagen final.

Se generó `tiempo-popayan:0.4.0-lab` para `linux/amd64`, sin caché de build; se ejecutó con `--init`, volumen `tiempo-popayan-lab-data`, publicación `127.0.0.1:18787:8787` y rotación de logs de 10 MB × 3. No se incorporaron el directorio de datos local ni sus snapshots al contexto Docker. La base inicial del contenedor fue independiente.

| Comprobación | Resultado observado |
| --- | --- |
| Build completo, incluidos tests Go | Correcto |
| Imagen, uso de disco / tamaño de contenido según Docker | 38 MB / 15 MB |
| Diagnóstico interno y `GET /healthz` desde WSL | Correctos; LIVE y `ok: true` |
| Frontend raíz | HTTP 200; una consulta local de 1,954 ms |
| Primera ingesta del núcleo | METAR 48, IDEAM 667, pronóstico 48 aceptados; los tres proveedores OK |
| Radar | Eventos `radar_ok` para Munchique y compuesto |
| `--check-live` | Temperatura METAR reciente, pronóstico FRESH de 48 horas; frescura temporal IDEAM no verificable |
| Detención controlada | Código 0; volumen conservado |

Entre las 21:41:05 y las 21:53:05 HLC se tomaron **1.439 muestras** con `docker stats` durante 12 minutos. En la ventana se registraron una actualización de Munchique y un ciclo METAR con 48 repeticiones sin nuevas inserciones.

| Indicador | Promedio | Máximo observado |
| --- | ---: | ---: |
| CPU de contenedor (métrica Docker) | 0,13 % | 76,88 % |
| Memoria de contenedor | 44,92 MiB | 68,19 MiB |

Fue una observación breve de actividad normal, no un ensayo de concurrencia ni de estrés. El pico CPU muestra que el costo de los ciclos de adquisición no es uniforme; el promedio por sí solo no dimensiona el radar. Tampoco se midió la transferencia acumulada a largo plazo.

## 3. Promoción del artefacto y producción inicial

Se reetiquetó la misma imagen del laboratorio como `tiempo-popayan:0.4.0`. El identificador reportado por Docker fue `sha256:15ca4744e0d008d40bee1fde05c9b00a8ca88410065428ba821230d00cd70b76`. Se exportó mediante `docker image save` y gzip a un archivo de 15 MB, se verificó la integridad de gzip y se generó un SHA-256 del archivo. La comprobación del archivo se repitió después de transferirlo por SCP; después de `docker image load` coincidió el identificador de la imagen. No se conserva en este registro la huella completa del tar.gz: no debe confundirse con la del ZIP ni con el digest de una imagen publicada posteriormente en GHCR.

Entorno observado al provisionar: Chile Central, VM x64 `Standard_B2ats_v2`, Ubuntu Server 24.04.5 LTS (Gen2), Trusted Launch, disco Premium_LRS P6 de 64 GiB y dirección pública estática con nombre DNS. La VM se actualizó y reinició antes de instalar Docker Engine 29.10.2, Compose v5.8.1 y Caddy v2.11.9. SSH quedó restringido a la dirección de administración autorizada, con llave y contraseña deshabilitada; los únicos puertos web públicos previstos eran TCP 80/443.

La configuración de producción se preparó **separadamente** del [Compose de desarrollo](../compose.yaml), con imagen ya cargada, proyecto `tiempo-popayan-prod`, servicio `tiempo` y volumen `tiempo-popayan-prod-data` montado en `/data`. Publicaba únicamente `127.0.0.1:8787:8787`; añadía `init: true`, reinicio `unless-stopped`, parada con 20 s de gracia, healthcheck `/tiempo --health` cada 30 s (timeout 5 s, tres reintentos) y rotación de logs JSON de 10 MB × 3. La política inicial `pull_policy: never` impedía confundir la carga por archivo con una descarga de Docker Hub. El script posterior de actualización por GHCR realiza un pull explícito antes de recrear el servicio y comprueba que sigue montado el volumen nombrado.

```text
Internet → HTTPS:443 / HTTP:80 (redirección)
         → Caddy en la VM
         → 127.0.0.1:8787 (Compose / Go)
         → SQLite + caché de radar en volumen /data
```

Caddy obtuvo un certificado de Let's Encrypt para [el nombre público asignado por Azure](https://tiempo-popayan.chilecentral.cloudapp.azure.com/). En pruebas desde WSL con TLS verificado, `/healthz` devolvió `{"mode":"LIVE","ok":true}`; HTTP devolvió 308 con destino HTTPS. El usuario confirmó las comprobaciones funcionales de la interfaz. No se documentó una auditoría independiente de todos los navegadores o teléfonos físicos en producción.

En el primer arranque (04:15 UTC / 23:15 HLC) se registraron METAR 48, IDEAM 669 y forecast 48, todos OK, además del éxito de ambos productos de radar. El contenedor llegó a healthy tras aproximadamente 31 s. En la comprobación final después de recrearlo, el diagnóstico LIVE seguía satisfecho: METAR 48, IDEAM 669, forecast 48, temperatura METAR reciente y 48 horas de pronóstico FRESH; IDEAM conservó su limitación temporal. Son cantidades de muestras aceptadas por lote, no mediciones nuevas ni cobertura garantizada de estaciones.

| Recurso | Última muestra de esta fase |
| --- | --- |
| CPU de contenedor | 0,01 % |
| Memoria de contenedor | 146,4 MiB de 836,9 MiB (17,50 %) |
| Memoria de la VM | 836 MiB total, 464 MiB usada, 372 MiB disponible; sin swap |
| Disco raíz | 61 G de capacidad, 2,8 G usados, 59 G disponibles (5 %) |
| Servicios Docker y Caddy | Activos |

La holgura observada respaldó mantener el SKU inicial para operación normal. La muestra remota no es comparable como benchmark con el promedio local: son entornos, instantes y patrones de actividad distintos. No acredita disponibilidad continua, ausencia de picos, seguridad exhaustiva, capacidad máxima de clientes ni un SLA.

## 4. Evidencia de respaldo, recreación y persistencia

1. Con el contenedor en funcionamiento, `/tiempo --backup` creó un SQLite consistente de 260 KiB en el volumen. Se copió a un directorio del host con permisos restringidos y luego a WSL fuera de Azure; la comprobación SHA-256 de la copia local fue correcta. El binario utiliza `VACUUM INTO` y comprueba integridad y claves foráneas.
2. Se recreó el servicio sin reconstruir ni descargar una imagen distinta (`docker compose up -d --force-recreate --no-build --pull never --wait --wait-timeout 120`). La identidad del contenedor cambió y la del volumen nombrado se conservó.
3. Se copió desde el nuevo contenedor el archivo de respaldo que ya existía en `/data`; `cmp` confirmó coincidencia exacta con la copia del host. Se comprobó nuevamente la salud local, el diagnóstico LIVE y la salud HTTPS desde fuera de la VM.

El marcador de respaldo demuestra permanencia byte a byte del archivo a través de la recreación, no una restauración de producción. La copia de SQLite no comprende los snapshots de radar ni el disco de la VM, y no se instaló un calendario automático de copias en esta fase. La caché de radar puede reconstruirse desde la fuente cuando está disponible. Para las pruebas de restauración y reinicio realizadas con el núcleo anterior, véase [Informe 05](Informe-05.md). No eliminar el volumen durante actualizaciones ni copiar únicamente el archivo principal de una base SQLite activa en WAL.

## 5. Continuidad y estado de la automatización

El procedimiento manual fue la referencia operativa de partida, no un requisito de repetirlo. Al consolidar este informe el 31 de diciembre, el repositorio ya incluía un flujo diferente y verificable en GitHub Actions:

- [CI](../.github/workflows/test.yml) valida código y Docker sobre cambios en `main` y PR, con smoke test reproducible, sin depender de producción.
- [Publicación GHCR](../.github/workflows/publish.yml) es manual, verifica el código, construye y comprueba la imagen y registra versión, commit y digest; [ejecución de publicación exitosa](https://github.com/dab960405/tiempo-popayan/actions/runs/53014730304).
- [Azure CD](../.github/workflows/deploy.yml) es manual, en la rama `main`, con operación de verificación o de despliegue por digest, autenticación federada OIDC y Azure VM Run Command. No requiere abrir SSH a runners ni compilar en producción. [Ejecución de verificación](https://github.com/dab960405/tiempo-popayan/actions/runs/53030124129) y [ejecución de despliegue exitosa](https://github.com/dab960405/tiempo-popayan/actions/runs/53031092287) corroboran los pasos exitosos. La [ejecución rechazada en validación de entrada](https://github.com/dab960405/tiempo-popayan/actions/runs/53030436041) no llegó a autenticarse ni a ejecutar un cambio en la VM.
- El [script de despliegue](../scripts/deploy-azure.sh) documenta en código el pull previo, copia consistente de SQLite, reemplazo de la referencia de imagen, comprobaciones de contenedor/volumen/salud y lógica de reversión de configuración e imagen. La existencia de esa lógica no demuestra por sí misma una reversión ejecutada en producción. Revertir la imagen es distinto de restaurar una base de datos.

Una comprobación de salud local o pública correcta no sustituye el diagnóstico de ingesta ni certifica frescura de IDEAM o precisión del radar. No usar el procedimiento manual original para sobrescribir un despliegue posterior por digest. Este informe no ordena nuevos despliegues ni reproduce la propuesta de CI/CD que precedió a su implementación.

El [Informe 08](Informe-08.md) amplía la evidencia de esta transición: publicación y descarga de la imagen por digest, configuración OIDC, rollback e idempotencia ensayados en laboratorio aislado, y verificación posterior de la actualización de producción.

## 6. Procedencia y límites de reproducibilidad

Se recuperaron las salidas de terminal del laboratorio Docker en WSL y de la sesión SSH en Azure del 30 de diciembre de 2026 (HLC), las comprobaciones de inventario y disponibilidad de la suscripción y el registro de transferencia y copia. Los tiempos UTC del servidor corresponden al 31 de diciembre. No se incorporan registros en bruto, claves, datos de suscripción, direcciones personales ni copias de producción. La muestra de métricas completa y el archivo de imagen original no están versionados; los valores se conservan como evidencia histórica resumida. Las referencias de Actions de la sección anterior corresponden a comprobaciones posteriores, contrastadas con la configuración existente, no a reejecuciones durante esta consolidación. La facturación real, las copias programadas, la restauración completa de producción y las pruebas de carga sostenida no quedaron certificadas por el laboratorio inicial.
