# Informe 08 — Control de versiones, integración y despliegue continuo

**Proyecto:** Tiempo Popayán · **Versión de referencia:** v0.4.0

**Evidencia histórica:** 31 de diciembre de 2026 (hora de Colombia) · **Consolidación:** 1 de enero de 2027.

## 1. Alcance y decisiones

La aplicación ya estaba en producción antes de esta fase. El [Informe 07](Informe-07.md) conserva la elección de la VM, el despliegue manual inicial, HTTPS, las métricas de recursos y la prueba de persistencia. Esta fase incorporó control de versiones, validación reproducible, distribución de imágenes y actualización controlada de esa misma instalación, sin cambiar el objetivo funcional del producto.

Se adoptó **integración continua automática y entrega continua con despliegue de disparo manual**. El operador decide qué versión publicar y qué digest promover, mientras Actions automatiza las verificaciones y la ejecución. Un push a `main` no debe confundirse con una actualización de producción. Esta separación permite validar cambios, incluso documentales, sin modificar el servicio público.

GHCR distribuye la imagen ya construida y probada; la VM no recompila el proyecto. Se eligió la referencia por digest en lugar de una etiqueta móvil para identificar exactamente el artefacto promovido. El contenedor final es Linux/amd64, ejecutado con usuario `1000:1000`, y conserva `THIRD_PARTY.txt` dentro de la imagen. La publicación pública permite recuperar el artefacto sin credenciales personales de GitHub en Azure; no constituye por sí sola una licencia ni una autorización de reutilización de los datos de terceros (véase [atribuciones](../THIRD_PARTY.txt)).

El diseño reutiliza la VM y GHCR en vez de incorporar ACR, un runner permanente en la VM o un nuevo orquestador. Son decisiones de alcance y simplicidad del laboratorio, no resultados de una comparación de rendimiento o costes de esas alternativas.

## 2. Flujo operativo

| Etapa | Workflow | Disparador y alcance |
| --- | --- | --- |
| CI | [test.yml](../.github/workflows/test.yml) | Push y PR hacia `main`, ejecución manual o llamada reutilizable. No publica ni despliega. |
| Publicación | [publish.yml](../.github/workflows/publish.yml) | Manual desde `main`, entrada `version`. Reutiliza las pruebas, construye, comprueba y publica la imagen. |
| CD | [deploy.yml](../.github/workflows/deploy.yml) | Manual desde `main`, entorno `production`, operación `verify` o `deploy`. Solo esta última actualiza el servicio. |

1. **Ubuntu local (WSL):** trabajar en el repositorio, revisar los cambios, probar, crear el commit y hacer push. El repositorio inicial se creó a partir de la distribución v0.4.0 (commit [`0ee8e58`](https://github.com/dab960405/tiempo-popayan/commit/0ee8e58)); los cambios posteriores se versionan sobre él, sin volver a inicializar Git.
2. **GitHub → Actions → CI:** comprobar que finalizaron las verificaciones en Ubuntu y Windows y el job de imagen. Un resultado verde no implica que exista una nueva imagen publicada.
3. **GitHub → Actions → Publish Docker image → Run workflow:** cuando corresponda una nueva publicación, seleccionar `main` y una versión nueva. El resumen registra versión, commit de construcción y referencia por digest. El workflow comprueba si la etiqueta ya existe antes del push; las etiquetas de un registro no deben tratarse como inmutables.
4. **GitHub → Actions → Azure CD → Run workflow:** con `main`, la operación `verify` verifica acceso a Azure y salud LIVE local y por HTTPS sin cambiar la imagen. Para una actualización intencional, elegir `deploy` e introducir en `digest` únicamente el identificador `sha256:` seguido de los 64 caracteres hexadecimales de la imagen publicada, no la etiqueta ni la URL completa. La entrada vacía o inválida se rechaza antes de autenticarse. Ante una entrada incorrecta, lanzar una ejecución nueva con los parámetros corregidos.
5. Revisar los pasos y los marcadores de resultado de CD, no solo el color del job. Contrastar la imagen y el volumen activos, la salud y, cuando se necesite diagnosticar las fuentes, `/tiempo --check-live`.

**Entornos de administración:** WSL contiene el checkout de desarrollo y la imagen de laboratorio; la sesión SSH con la VM de Azure contiene el Compose de producción y sus datos; Azure Cloud Shell se utiliza para administrar recursos e identidades de Azure; GitHub Actions ejecuta los workflows. No intercambiar sus directorios, volúmenes, credenciales ni comandos. El [Compose versionado](../compose.yaml) construye desde el código local; no sobrescribe el Compose operativo de la VM, que consume una imagen publicada.

### Qué verifica cada etapa

CI comprueba formato Go, módulos (descarga y verificación), pruebas JavaScript del estimador, análisis estático, pruebas y compilación Go en ambos sistemas, y detección de carreras en Linux. La compilación ordinaria se realiza sin CGO; la detección de carreras habilita CGO. También valida Compose, construye la imagen Linux/amd64 y ejecuta [ci-smoke.sh](../scripts/ci-smoke.sh) en modo REPLAY: arranque, salud, frontend servido, estaciones/pronóstico y API de radar. El script usa un contenedor temporal y un puerto local dinámico y limpia al finalizar.

El workflow de publicación reusa la matriz de CI omitiendo el job Docker redundante (`skip_image: true`), construye con etiquetas OCI de origen, revisión y versión, y prueba **la misma imagen que publica**. Usa permisos de escritura de paquetes solamente en el job de publicación. CD no reconstruye una imagen: descarga el digest elegido. La prueba HTTP reproducible no equivale a una prueba integral de navegador o a una prueba de disponibilidad de proveedores LIVE.

## 3. Autenticación y alcance de autorización

En el laboratorio se configuró una identidad administrada de usuario específica para GitHub Actions, en Azure for Students, después de registrar `Microsoft.ManagedIdentity`. La federación OIDC establece confianza con el emisor de GitHub Actions y la audiencia `api://AzureADTokenExchange`; se limita al repositorio y al environment `production`, configurado para admitir únicamente la rama `main`. La sesión del runner usa `azure/login` y un token de corta duración; no se introdujo una contraseña de aplicación, un PAT de despliegue ni una clave privada SSH en Actions.

- Los secretos de entorno `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` y `AZURE_SUBSCRIPTION_ID` contienen los identificadores correspondientes, no contraseñas. En la prueba inicial fue necesario corregir un valor de tenant inválido; verificar los identificadores reales sin publicar sus valores.
- La credencial federada se actualizó al sujeto inmutable de GitHub con identificadores de propietario y repositorio: `repo:<owner>@<owner_id>/<repo>@<repo_id>:environment:production`. El sujeto debe coincidir exactamente con el emitido para ese repositorio y entorno; no asumir que el formato anterior sin identificadores sigue siendo el adecuado.
- Se asignó un rol personalizado, limitado a la VM de producción, con `Microsoft.Compute/virtualMachines/read` y `Microsoft.Compute/virtualMachines/runCommand/action`. No se otorgó Contributor a toda la suscripción. VM Run Command utiliza el agente de Azure y evita abrir SSH a los runners de GitHub.

**Límite de seguridad:** Run Command es una capacidad administrativa privilegiada en el sistema invitado, no un permiso circunscrito a un único script. Por eso importa controlar quién puede modificar `main`, ejecutar CD y administrar el environment y la identidad. La selección manual de la operación no equivale a aprobación independiente. El workflow valida rama y digest antes de usar OIDC, limita los permisos del token y evita cancelar otro despliegue en curso. La configuración descrita es histórica; el éxito de las ejecuciones verifica la conexión utilizada, no una auditoría independiente de todos los permisos y ajustes actuales de Azure o GitHub.

## 4. Respaldo, despliegue, reversión e idempotencia

El [script de despliegue](../scripts/deploy-azure.sh) usa un bloqueo exclusivo con `flock` en el directorio de despliegue. Antes de modificar el servicio, comprueba que existe la imagen anterior, que el ID de la imagen coincide con el contenedor activo, que el volumen esperado está montado en `/data` y que responden los endpoints LIVE. Si ya está activo el digest solicitado, la comprobación finaliza correctamente sin recrear el contenedor ni generar otro respaldo.

Para un digest distinto:

1. Conserva el Compose anterior, descarga la imagen por digest y comprueba Linux/amd64.
2. Crea una copia SQLite consistente mediante `/tiempo --backup` y la copia al host, dentro de `deploy-backups/`, con acceso restringido. Comprueba `PRAGMA integrity_check` y `PRAGMA foreign_key_check`.
3. Genera y valida un Compose candidato que cambia solo la referencia de imagen. Recrea el servicio con el volumen existente, sin construir ni volver a descargar durante la recreación.
4. Comprueba el ID de imagen, volumen, salud LIVE, frontend, estaciones y API de radar. Si falla una comprobación después del cambio de configuración, restaura el Compose anterior, recrea con la imagen previa y verifica de nuevo el servicio.

| Marcador | Interpretación |
| --- | --- |
| `DEPLOYMENT_OK` | La imagen solicitada queda verificada localmente; también se emite si ya estaba desplegada. |
| `ROLLBACK_OK` | El fallo se recuperó volviendo a la configuración e imagen previas. La ejecución sigue siendo un despliegue fallido. |
| `ROLLBACK_FAILED` | No se confirmó la recuperación automática; requiere diagnóstico operativo antes de otro intento. |

CD comprueba además la salud LIVE y el frontend por HTTPS desde el runner. El fallo de esa comprobación **posterior y externa** no ejecuta automáticamente el rollback del script: un servicio sano dentro de la VM puede tener un problema de red, proxy o TLS que deba diagnosticarse por separado.

La reversión conserva la base de datos del volumen; no restaura automáticamente el SQLite respaldado. Se necesita mantener la imagen anterior disponible y que el esquema de datos sea compatible. Las migraciones incompatibles futuras requieren un plan específico de reversión/restauración. Las copias creadas en el volumen y el host de la VM no constituyen por sí solas copias fuera de Azure ni comprenden snapshots de radar. El script no garantiza recuperación ante pérdida de la VM, interrupción abrupta del proceso ni ausencia de interrupción de servicio: esta es una instalación de una sola VM y un solo contenedor de aplicación.

## 5. Resultados comprobados

### GitHub Actions y artefacto publicado

| Evidencia | Resultado |
| --- | --- |
| [CI inicial](https://github.com/dab960405/tiempo-popayan/actions/runs/53011096704), commit `834680c` | Ubuntu, Windows y Docker correctos. |
| [CI previa a publicación](https://github.com/dab960405/tiempo-popayan/actions/runs/53013820447), commit `e12b30c` | Las tres verificaciones correctas. |
| [Publicación v0.4.0](https://github.com/dab960405/tiempo-popayan/actions/runs/53014730304) | Matriz correcta, build, smoke test y publicación correctos. |
| [CI del despliegue](https://github.com/dab960405/tiempo-popayan/actions/runs/53028567719), commit `fcb0200` | Verificaciones correctas. |
| [CD: verify](https://github.com/dab960405/tiempo-popayan/actions/runs/53030124129) | Autenticación, consulta de VM, salud local y HTTPS correctas; paso de despliegue omitido. |
| [CD: entrada rechazada](https://github.com/dab960405/tiempo-popayan/actions/runs/53030436041) | Operación `deploy` sin digest: fallo de validación; no llegó a autenticarse ni a cambiar la VM. |
| [CD: primera actualización por digest](https://github.com/dab960405/tiempo-popayan/actions/runs/53031092287) | Éxito (2 min 4 s); respaldo consistente, `DEPLOYMENT_OK` y disponibilidad HTTPS verificada. |

- Imagen publicada: `ghcr.io/dab960405/tiempo-popayan:0.4.0`.
- Digest verificado: `sha256:a0a0bacf6e4836f446d361c59602b310a5b942f1ed2543139794a1ac067b6c03`.
- Commit que construyó la imagen: [`e12b30c`](https://github.com/dab960405/tiempo-popayan/commit/e12b30c459194c37ea347080dde629840de3e41a).
- Commit del script y workflow usados para desplegar esa imagen: [`fcb0200`](https://github.com/dab960405/tiempo-popayan/commit/fcb0200b1d79126889d14fa10b5bd8d37014f33a).

La identidad de una versión publicada se refiere a su commit de construcción y digest, no al HEAD posterior que modifica documentación o automatización. Después de hacer público el paquete se descargó localmente con una configuración temporal de Docker sin credenciales, se comprobó Linux/amd64 y usuario `1000:1000`, y pasó el smoke test por digest. Esto confirma que la imagen era públicamente recuperable en esa prueba.

### Laboratorio aislado de CD (WSL)

Antes de actualizar producción se usaron un directorio temporal, proyecto Compose, volumen y puerto de prueba separados. Se partió de la imagen local `tiempo-popayan:ci-lab` y se probó el mismo digest publicado.

| Caso | Evidencia observada |
| --- | --- |
| Fallo controlado después de arrancar la nueva imagen | Se inyectó el fallo en una copia temporal del script; se restauraron configuración e imagen previas y se obtuvo `ROLLBACK_OK`. |
| Despliegue correcto con el script sin esa modificación | Respaldo SQLite consistente, contenedor healthy, comprobaciones posteriores y `DEPLOYMENT_OK`. |
| Repetición del digest ya activo | `DEPLOYMENT_OK` sin recrear el contenedor; se comprobó que conservaba su ID. |

La prueba confirma el camino de reversión ensayado y la idempotencia del script, no una reversión real de producción ni una recuperación ante cualquier tipo de fallo.

### Auditoría posterior a la actualización de producción

Una comprobación posterior mediante SSH confirmó el contenedor healthy, la referencia GHCR por el digest exacto indicado y el volumen original `tiempo-popayan-prod-data` montado en `/data`. En el directorio de respaldo de la actualización se observaron la copia de Compose (531 bytes) y el SQLite (aproximadamente 548 KiB, según `ls -lh`).

El diagnóstico `--check-live` del mismo 31 de diciembre reportó:

| Fuente | Estado | Registros aceptados del lote reportado | Última recepción (UTC) |
| --- | --- | ---: | --- |
| METAR | OK | 52 | 20:02:56 |
| IDEAM | OK | 686 | 19:46:28 |
| Pronóstico | OK | 48 | 19:16:00 |

METAR tenía temperatura reciente; el pronóstico estaba FRESH, con 47 horas disponibles. La frescura temporal de IDEAM seguía sin poder verificarse. Estos resultados reflejan el estado de datos consultado, incluidos lotes previos conservados; no prueban que todos hubieran llegado después del despliegue ni certifican frescura del radar.

## 6. Límites y trazabilidad de la evidencia

La configuración de los workflows y el script se contrastó con el repositorio, y los resultados de Actions con las ejecuciones enlazadas. Las comprobaciones de identidad en Cloud Shell, descarga anónima, laboratorio aislado y auditoría SSH proceden de las salidas históricas comunicadas durante la fase 08. Se conservan los resultados, no transcripciones, claves, identificadores de suscripción ni datos de producción.

No se acredita restauración completa ni rollback real en producción, retención automática de copias, copias externas periódicas, despliegue sin interrupción, carga sostenida, alta disponibilidad, estado actual de permisos o disponibilidad presente de fuentes. Tampoco se recuperó una medición comparable de recursos posterior a CD. Cualquier afirmación de estado actual requiere comprobaciones nuevas: este informe es el registro del laboratorio, no una instrucción para repetir el despliegue.
