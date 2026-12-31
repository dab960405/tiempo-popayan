# Tiempo Popayán 0.3.1 · Validación del radar

29 de diciembre de 2026 · Hora de Colombia

## Dos problemas distintos

En las cuatro animaciones de referencia, los GIF ya traen un símbolo circular sobre Popayán y un triángulo en el emplazamiento del radar. El círculo ocupa una región mayor en el compuesto. Al separar los colores meteorológicos del fondo, desaparecen los símbolos y queda un vacío. El rayado señala la huella aproximada de esos dos símbolos cuando se reconocen. Cada fotograma conserva los ecos originales extraídos. Los rótulos también pueden tapar información. Una zona sin color nunca confirma por sí sola ausencia de lluvia.

La instancia previa mostró RADAR_FORMAT para Munchique. Ese diagnóstico agrupaba varias causas y no quedó una copia del cuerpo rechazado que permita distinguirlas. En el intento del 29 a las 19:54 HLC se registró ese código y, en la consulta de las 20:07, el compuesto ya figuraba reciente. La nueva versión distingue problemas de transporte, encabezados, estructura, dimensiones, lectura de fotogramas y calibración. Conserva la última imagen válida y su hora. Abrir Fuentes permite consultar la causa de cada intento sin forzar otra descarga.

## Prueba real del 29 de diciembre

Comprobación de la compilación de Windows x64 en puerto local 49302 con base independiente. Estado observado a las 20:07 HLC. Ambos servidores de imágenes respondieron HTTP 200 y el tipo fue image/gif. El tamaño leído coincidió con el anunciado en ambos casos.

| Producto | Bytes | Fotogramas | Última hora HLC | Estado |
|---|---:|---:|---|---|
| Munchique | 5 827 767 | 18 | 20:01 | Reciente, elegido automáticamente |
| Compuesto | 4 251 884 | 16 | 19:55 | Reciente |

Se identificaron los dos símbolos en las 34 imágenes de esta prueba. La consulta local --check-live también confirmó respuestas correctas de METAR, IDEAM y pronóstico. La hora de las estaciones IDEAM continúa sin verificación independiente. Esta prueba puntual no demuestra disponibilidad continua. Las capturas en vivo preceden al ajuste final de espacio bajo el mapa y de los avisos de respaldo.

- [Municipio en vivo](municipio-031.png)
- [Vista de ciudad en vivo](ciudad-031.png)

## Regresión y comportamiento ante fallos

- Pruebas de Go con las cuatro animaciones de la prueba 05. Se verificaron horas, recuentos de píxeles, lectura de PNG y detección de ambos símbolos en 64 fotogramas. Cobertura de sentencias del conjunto de pruebas del proyecto del 76,2 %. También se ejecutaron las pruebas con los archivos incluidos, go vet y go mod verify.
- Respuestas simuladas con archivo binario válido, HTML, longitud incorrecta, cabecera errónea y truncamiento. La secuencia anterior se mantuvo. Se probaron el límite de 30 minutos, la selección entre productos antiguos, los reintentos y la espera indicada por el proveedor.
- Chrome con Playwright en modo histórico. Se simuló la caída de Munchique, se verificó el cambio al compuesto y se comprobó que al recuperarse Munchique se mantiene la elección manual. Se probó ocultar y restablecer el rayado. Se revisaron navegación, reproducción y anchos de 1366, 1024, 768, 390 y 320 píxeles. La prueba sin callejero bloquea deliberadamente las teselas. En una prueba histórica independiente de cartografía, la vista municipal no había cargado teselas en la primera comprobación y la vista de ciudad cargó 20. En vivo se cargaron ambas vistas.
- [Respaldo simulado en modo histórico](compuesto-031.png) · [Pantalla de 320 px sin callejero](mapa-320-031.png) · [Histórico con mapa](archivo-031.png).

El ejecutable Linux x86-64 se compiló desde Windows. El acceso a WSL desde la sesión de trabajo no estaba disponible. La instancia anterior y su base permanecieron intactas. Las instrucciones de prueba y migración están en [README.md](../README.md). El informe de la fase 06 y las capturas sin el sufijo 031 corresponden a la entrega anterior.
