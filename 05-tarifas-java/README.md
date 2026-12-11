# Tarifas de despacho en Java

Cotiza pedidos desde un archivo de texto separado por punto y coma. Las tarifas ficticias para el primer kilo son $2.500 local, $3.900 regional y $5.900 nacional. Cada kilo adicional o fracción suma $650. Acepta hasta 50 kg y genera un detalle de rechazos por línea.

## Ejecutar

Usa un JDK 17 o superior. Desde esta carpeta:

```powershell
java Cotizador.java pedidos.csv salida
```

La muestra incluye cuatro cotizaciones y tres rechazos. Revisa `salida/cotizaciones.csv` y `salida/rechazados.csv`. Por ejemplo, el pedido regional de 1,001 kg resulta en **$4.550 CLP**. Los rechazos ilustran un código duplicado, un peso fuera del rango y una zona inválida.

Las columnas de entrada son `pedido;zona;peso_kg`. El peso acepta punto o coma decimal con hasta tres decimales. Las reglas usan `BigDecimal` para operar con decimales y redondeo explícito.

## Demo en el navegador

[`demo/index.html`](demo/index.html) replica estas reglas en JavaScript para probarlas sin instalar nada. Sirve para mostrar el comportamiento; el código de referencia es el de esta carpeta.

## Pruebas y estilo

Este proyecto no usa base de datos: procesa archivos.

```powershell
mvn test
```

Las pruebas usan JUnit 5. Cubren la tarifa por zona y por kilo adicional (incluido 1,001 kg, que se cobra como 2 kg), la normalización del código, la zona y el decimal, cada motivo de rechazo, que el lote no se detenga ante errores y la validación del encabezado. El código sigue las convenciones de Java (clases en PascalCase, métodos en camelCase, constantes en MAYÚSCULAS) y está documentado con Javadoc (`javadoc Cotizador.java`).
