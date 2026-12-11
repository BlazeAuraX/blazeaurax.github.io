# Cotizador de impresión 3D

Interfaz web que estima el costo de fabricar una pieza y sugiere un precio con el margen deseado. Funciona desde el archivo, sin instalar paquetes.

![Cotizador de impresión 3D](../docs/capturas/cotizador-3d.png)

## Ejecutar

Abre `index.html` en un navegador. Prueba el ejemplo de una deck box, cambia el peso y el margen, y descarga el CSV.

Con los valores iniciales, el costo total es **$7.592** y el precio sugerido es **$11.680 CLP**.

## Cálculo

| Componente | Fórmula |
| --- | --- |
| Filamento | gramos / 1.000 × precio por kg |
| Electricidad | potencia (W) / 1.000 × horas × tarifa por kWh |
| Uso de impresora | horas × costo por hora |
| Precio sugerido | costo total / (1 − margen) |

El margen se aplica sobre el precio de venta, no sobre el costo. Cada componente se redondea a pesos y el precio se redondea hacia arriba. La potencia media y el costo de uso por hora son supuestos editables.

El CSV usa punto y coma y BOM para abrirse bien en Excel en español. Los textos que empiezan con `=`, `+`, `-` o `@` se escapan para evitar inyección de fórmulas.

## Pruebas y estilo

Este proyecto no usa base de datos: todo ocurre en el navegador.

```powershell
node --test
```

Las pruebas verifican el desglose del ejemplo, que el precio nunca quede bajo el margen objetivo y el formato del CSV. También verifican la protección contra fórmulas en Excel: un nombre como `=HYPERLINK(...)` se guarda como texto. Las funciones están documentadas con JSDoc y el código pasa ESLint.
