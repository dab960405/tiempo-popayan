# Tiempo Popayán 0.3.2 · Estimación de ecos en el centro

El símbolo de ciudad oculta parte del GIF de Munchique. La aplicación permite estimar la continuidad de los ecos en ese espacio. La estimación es opcional y puede equivocarse. No recupera los píxeles originales ni confirma lluvia a nivel de calle.

## Comparación de la misma imagen

Munchique, 29 de diciembre de 2026 a las 19:06 HLC. Capturas de la aplicación con una secuencia de prueba distinta de la reproducción incluida. Se colorearon 51 de 97 puntos. Las áreas rayadas sin color siguen sin estimar. El contorno violeta distingue el área intervenida incluso al ocultar el rayado.

| Capa desactivada | Capa activada |
|---|---|
| ![Símbolo urbano sin estimar](original-032.png) | ![Estimación parcial](estimacion-032.png) |

## Qué calcula el navegador

1. Comprueba que se está viendo Munchique, que el recorte mide 320 × 295 y que se reconoció el símbolo de ciudad en la posición y con el radio previstos. No reconstruye el triángulo de la antena ni el Compuesto.
2. Lee una ventana de 65 × 65 píxeles de los PNG que ya sirve la aplicación. Ordena los colores según una paleta de 72 posiciones. Excluye el interior del círculo en todas las imágenes, incluidas las usadas para estimar el movimiento.
3. Calcula un promedio ponderado por distancia con los colores válidos del anillo exterior hasta 10 píxeles de radio. Exige al menos 10 píxeles con señal en ese anillo y un apoyo local ponderado de al menos el 66 %. La transparencia reduce el apoyo sin convertirse en una medición de cero.
4. Busca desplazamientos locales de hasta 8 píxeles por eje en intervalos consecutivos de cinco minutos, hasta dos imágenes anteriores. Se necesitan al menos 30 coincidencias y una similitud normalizada con penalización de al menos 0,56. Si la imagen anterior es incompatible, falta o hay un salto de tiempo, conserva solo la evidencia disponible sin cruzar el salto.
5. Si el punto de procedencia tiene poco apoyo, se exige más señal local. Si hay acuerdo temporal y la diferencia de color es de hasta ocho posiciones, la estimación previa aporta un 20 % al color. El movimiento por sí solo nunca crea un eco.
6. Dibuja una capa aparte recortada al círculo. El suavizado se limita a las celdas estimadas. Al cambiar de fotograma se descartan resultados atrasados. No se vuelven a usar estimaciones como entrada. El GIF, los PNG, las observaciones y la base de datos quedan intactos.

Los umbrales son heurísticos. La paleta ordena colores sin convertirlos a milímetros ni a reflectividad calibrada. La ubicación del radar en el mapa sigue siendo aproximada. El navegador realiza el cálculo sin servicios nuevos. Los datos RAW se usaron solo en pruebas.

## Validación con datos ocultos

Se evaluaron 34 centros fijos por fotograma, alejados de los dos símbolos. En cada centro se ocultó el mismo disco en tres instantes y se comparó la predicción con los píxeles visibles originales. Se comprobó que dejar los valores originales dentro del disco no altera los resultados. Se consideró coincidencia que ambos mostraran eco, aunque difirieran en el color. Estos puntos están correlacionados y no son mediciones independientes de lluvia.

| Muestra del 29 de diciembre | Método | Puntos con color en la referencia | Estimados | Coinciden | Sin color en la referencia |
|---|---|---:|---:|---:|---:|
| 442 círculos de ajuste | Solo entorno | 9.865 | 8.294 | 7.399 | 895 |
| 442 círculos de ajuste | Entorno y movimiento | 9.865 | 8.157 | 7.302 | 855 |
| 544 círculos de comprobación | Solo entorno | 18.407 | 16.817 | 14.959 | 1.858 |
| 544 círculos de comprobación | Entorno y movimiento | 18.407 | 16.624 | 14.859 | 1.765 |

En la segunda secuencia (18:26 a 19:51 HLC), el 89,4 % de los puntos pintados coincidió con un color en el original y se representó el 80,7 % de los puntos con color. El método combinado pintó 93 puntos menos sin respaldo y omitió 100 coincidencias frente al método espacial. El error absoluto medio de color entre coincidencias fue 4,81 posiciones frente a 4,79. La ventaja en precisión fue pequeña y no demuestra una mejora general de intensidad. La segunda secuencia se reservó para comprobación y no se distribuye como GIF. Su SHA-256 es `c21aeaeec233afe5e6fe4f8ba744d36705e6f27459d418e4a843c6c3b5071cec`.

### Prueba complementaria con archivos RAW de Munchique

Se usaron 15 barridos de diciembre de 2026, agrupados en cinco tríos. Se proyectó el barrido de 0,5° sobre la cuadrícula del mapa y se tomó la puerta más próxima a menos de 350 metros. El umbral de 10 dBZ se usa únicamente para esta prueba. Las posiciones sin dato válido se excluyen de la comparación. Varios puntos pueden compartir una misma puerta de radar.

| Fecha y hora colombiana | Puntos con eco de referencia | Estimados | Coinciden |
|---|---:|---:|---:|
| 25 dic, 15:35 | 96 | 96 | 95 |
| 25 dic, 16:00 | 97 | 97 | 97 |
| 25 dic, 16:30 | 95 | 97 | 95 |
| 28 dic, 14:00 | 0 | 0 | 0 |
| 28 dic, 16:00 | 0 | 0 | 0 |

Se obtuvieron 287 coincidencias en 290 puntos estimados. Tanto las entradas como la referencia de este ensayo se derivaron de los RAW. La pequeña muestra incluye tres escenas de eco extenso y dos sin señal sobre el umbral. No mide la precisión de la capa del GIF sobre el centro real ni permite asignar una probabilidad de lluvia.

## Repetir las pruebas

Desde la raíz del proyecto, Node permite verificar el estimador y las muestras RAW ya procesadas sin instalar paquetes.

```sh
node scripts/estimate-test.cjs testdata/raw-grids.json
```

Con el servidor en modo de reproducción en el puerto 8788 y con Playwright y Chrome instalados se pueden repetir los 442 círculos y las pruebas de interfaz. Para otro puerto define PORT en la terminal de pruebas.

```sh
node scripts/check-hidden.cjs masked.json
node scripts/estimate-test.cjs testdata/raw-grids.json masked.json
node scripts/browser.cjs
```

El script opcional `python3 scripts/raw-check.py directorio-de-prueba` descarga y verifica los archivos enumerados en `testdata/raw-sources.json` y produce `grids.json`. Las dependencias de análisis se enumeran al inicio del script. No se requieren para usar la aplicación.

También se ejecutaron las pruebas Go, go vet, la verificación de módulos y la compilación para Windows y Linux x86-64. Se comprobó la interfaz en Chrome, incluido el ancho de 320 píxeles, y se verificó la recepción en vivo de ambos productos con una base temporal independiente en Windows. La disponibilidad de las imágenes depende del IDEAM.
