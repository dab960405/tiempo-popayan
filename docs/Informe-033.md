# Tiempo Popayán 0.3.3 · Informe de estabilización

30 de diciembre de 2026 · Popayán, Colombia

## Qué cambió

La aplicación vuelve a consultar el resumen local cada minuto al regresar al mapa desde Estaciones o desde la tabla del pronóstico. Antes seguía detectando los controles ocultos de la página anterior. Cuando un usuario está consultando una tabla abierta o una estación, el contenido permanece estable y se puede actualizar manualmente. Las consultas del radar tienen su propio ciclo.

La hora del radar requiere que se haya cargado un fotograma. Si la primera imagen falla, aparece «Sin imagen» y se bloquea la reproducción. Si una imagen falla dentro de la misma secuencia, se conservan la anterior y su hora.

Las estaciones permanecen visibles aunque falten datos. El mapa utiliza la temperatura del aeropuerto y el sensor de lluvia 0240 en los otros puntos. Un marcador gris con un guion indica que la variable mostrada carece de un valor utilizable. Un 0 mm conserva su símbolo de lluvia. El color ocre distingue una lectura antigua del aeropuerto. Una hora sin verificar del IDEAM no permite calcular su antigüedad. En la lista se cuenta cada sensor con valor numérico, incluidos los ceros, y se excluyen ausencias y conflictos sin valor. La estación seleccionada queda a la vista en pantallas pequeñas.

## Pruebas y resultados

| Recorrido | 0.3.2 | 0.3.3 |
|---|---|---|
| Mapa al iniciar | 1 consulta por minuto | 1 consulta por minuto |
| Regreso desde Estaciones | 0 consultas por minuto | 1 consulta por minuto |
| Regreso desde pronóstico con tabla abierta | 0 consultas por minuto | 1 consulta por minuto |
| Fallo al cargar el primer PNG del Compuesto | Mostraba la hora del primer fotograma | Sin imagen y sin hora |

La prueba utiliza un reloj acelerado en Chrome, datos históricos y respuestas controladas de la API. Se verificaron la recuperación tras un fallo, la conservación del fotograma anterior, los valores ausentes, el paso de ausencia a cero, la temperatura antigua y la posición de la estación en 320 px. En Windows se realizaron las pruebas Go con cobertura de sentencias del 76,2 %, la verificación de módulos, go vet, el ensayo de estimación con las cinco escenas RAW y la navegación en escritorio y móvil. El ejecutable Linux amd64 se compiló de forma cruzada.

## Datos en vivo

La prueba en una base temporal recibió 52 registros METAR, 597 del IDEAM y 48 horas de pronóstico. Se cargaron Munchique y Compuesto. En ese momento Molinos no tenía registros y Arrayanales tenía siete de ocho sensores con datos. Dos consultas específicas al conjunto 57sv-p2fu del IDEAM devolvieron HTTP 200 con listas vacías para Molinos (2601700104) y para la presión de Arrayanales (0026015040, sensor 0255). Esto solo describe la muestra consultada. No acredita un cierre de estación.

![Vista de Molinos en la prueba en vivo](molinos-033.png)

![Sensor de Arrayanales en la prueba móvil](movil-033.png)

## Cómo verificar la versión

Con la aplicación en modo de reproducción, puedes recorrer Estaciones y Pronóstico y volver al mapa. Para ejecutar las pruebas automatizadas desde otra terminal se necesitan Node, Playwright y Chrome. Si se cambia el puerto, hay que definir PORT también en la terminal de pruebas.

```sh
node scripts/regression.cjs
node scripts/browser.cjs
node scripts/estimate-test.cjs testdata/raw-grids.json
```

La reproducción es histórica y puede incluir datos de Molinos. La prueba de regresión simula explícitamente la ausencia de registros sin alterar el archivo original. Para los pasos de inicio, copia de seguridad y retorno a la versión anterior consulta el [README](../README.md).

La versión conserva el esquema SQLite, los proveedores, la frecuencia de descarga y la estimación experimental del radar. No añade dependencias de ejecución.
