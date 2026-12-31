# Tiempo Popayán 0.3.4 · Verificación de las correcciones

30 de diciembre de 2026 · Windows x64, Go 1.27.5, Chrome con Playwright y servidor local en modo histórico.

## Resultados

| Caso | Antes, en 0.3.3 | Resultado en 0.3.4 |
|---|---|---|
| F1 · Mapa ampliado, Municipio, 844 × 390 | Tres de cinco toques en el centro de los iconos abrieron otra estación. | Las cinco selecciones coincidieron con el identificador esperado. El enlace de cada ficha quedó accesible. |
| F2 · Ficha del aeropuerto | La ficha se cerraba al renovar el resumen. | Dos actualizaciones automáticas conservaron la ficha y el foco. El primer ciclo mantuvo los 26 °C. El segundo mostró el valor de prueba de 21 °C. |
| F3 · Error HTTP 503 del resumen | El encabezado decía «Sin conexión» y Fuentes perdía el diagnóstico del radar. | La aplicación indica «Sin resumen». Fuentes conserva ambos productos de radar y distingue un fallo adicional del radar. Al recuperarse las consultas vuelven las cuatro fichas. |

La prueba de F1 usa toques en coordenadas de pantalla, sin activar los elementos por código. Los iconos se separan en píxeles sin cambiar las coordenadas del catálogo ni la posición del radar. En horizontal con poco espacio, el panel de radar se oculta mientras está abierta la ficha.

![Municipio en horizontal](municipio-horizontal-034.png)

![Lectura de Puente Carretera](ficha-horizontal-034.png)

En F2 y F3 se simularon las respuestas y el paso del tiempo en el navegador. Los valores de prueba no son observaciones actuales. La ficha se retira si desaparece la estación o el resumen deja de estar disponible.

![Diagnóstico del radar con el resumen temporalmente fuera de servicio](fuentes-parcial-034.png)

## Repetición

Desde la raíz del proyecto, inicia el servidor con `./bin/tiempo-popayan --replay` en WSL o con `Ver-piloto.cmd` en Windows. Los scripts de navegador requieren Chrome, Node y Playwright. En otra terminal con acceso al puerto 8788 ejecuta estos comandos.

```sh
node scripts/estaciones.cjs
node scripts/regression.cjs
node scripts/browser.cjs
node scripts/estimate-test.cjs testdata/raw-grids.json
go vet ./...
go test -count=1 -cover ./...
```

Pasaron las tres pruebas de navegador, la prueba del estimador con las cinco cuadrículas de referencia y las 22 pruebas principales de Go. La cobertura de sentencias en Go fue del 76,2 %. Se comprobaron también los anchos de 320, 390, 768 y 1024 px. El callejero externo se bloqueó en las pruebas para que los resultados dependieran solo del paquete local.

Se generaron los binarios de Windows y Linux para x86-64. Solo se ejecutó el de Windows en esta verificación. La emulación táctil no sustituye una prueba con un teléfono físico. No se validaron la disponibilidad actual de los proveedores ni un despliegue público.
