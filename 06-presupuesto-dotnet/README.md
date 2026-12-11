# Control de presupuesto en .NET

La API recibe presupuestos, ejecución y compromisos pendientes por centro de costo. Calcula el consumo proyectado, el saldo y el porcentaje de uso.

| Regla | Resultado |
| --- | --- |
| Proyectado por encima del presupuesto | `sobregiro` |
| Proyectado desde 90% hasta 100%, con presupuesto positivo | `alerta` |
| Resto | `en_rango` |

Si el presupuesto es cero, el porcentaje se devuelve como `null`. Los montos son enteros en CLP.

## Ejecutar

Usa el **SDK de .NET 8**. Desde esta carpeta:

```powershell
dotnet run --urls http://127.0.0.1:5050
```

En otra consola prueba el ejemplo precargado:

```powershell
$base = 'http://127.0.0.1:5050'
$ejemplo = (Invoke-WebRequest "$base/api/presupuesto/ejemplo").Content
Invoke-RestMethod "$base/api/presupuesto/evaluar" -Method Post -ContentType application/json -Body $ejemplo
```

Operaciones queda en alerta con 90% proyectado. Tecnología presenta un sobregiro de $60.000 CLP. Administración queda en rango. Para ver la validación, envía el mismo centro dos veces en un arreglo.

## Demo en el navegador

[`demo/index.html`](demo/index.html) replica estas reglas en JavaScript para probarlas sin instalar nada. Sirve para mostrar el comportamiento; el código de referencia es el de esta carpeta.

## Pruebas y estilo

Este proyecto no usa base de datos: evalúa los datos que recibe.

```powershell
dotnet test tests/Presupuesto.Tests
```

Las reglas están en `EvaluadorPresupuesto.cs`, separadas de los endpoints de `Program.cs`, para probarlas sin servidor. Las pruebas usan xUnit y cubren el ejemplo, los límites del 90% y del 100%, el presupuesto cero, el redondeo, los centros duplicados (sin importar mayúsculas ni espacios) y los montos inválidos. El código sigue las convenciones de C# y tiene comentarios XML (`///`). El proyecto genera la documentación y avisa si falta en un miembro público.
