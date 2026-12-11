namespace ControlPresupuesto;

/// <summary>Datos de un centro de costo tal como llegan en la solicitud.</summary>
/// <param name="Centro">Nombre del centro, de hasta 80 caracteres.</param>
/// <param name="Presupuesto">Presupuesto aprobado, en CLP.</param>
/// <param name="Gastado">Gasto ya ejecutado, en CLP.</param>
/// <param name="Comprometido">Compromisos pendientes (órdenes de compra, contratos), en CLP.</param>
public sealed record Entrada(string? Centro, decimal? Presupuesto, decimal? Gastado, decimal? Comprometido);

/// <summary>Resultado de evaluar un centro de costo.</summary>
/// <param name="Centro">Nombre del centro, sin espacios al inicio ni al final.</param>
/// <param name="Presupuesto">Presupuesto aprobado, en CLP.</param>
/// <param name="Proyectado">Gastado más comprometido, en CLP.</param>
/// <param name="Saldo">Presupuesto menos proyectado; negativo si hay sobregiro.</param>
/// <param name="PorcentajeUso">Proyectado sobre presupuesto, con dos decimales; <c>null</c> si el presupuesto es cero.</param>
/// <param name="Estado"><c>en_rango</c>, <c>alerta</c> o <c>sobregiro</c>.</param>
public sealed record Evaluacion(string Centro, decimal Presupuesto, decimal Proyectado, decimal Saldo,
    decimal? PorcentajeUso, string Estado);

/// <summary>Totales de la evaluación y detalle por centro.</summary>
/// <param name="PresupuestoTotal">Suma de los presupuestos.</param>
/// <param name="ProyectadoTotal">Suma de los proyectados.</param>
/// <param name="SaldoTotal">Suma de los saldos.</param>
/// <param name="Centros">Evaluación de cada centro, en el orden recibido.</param>
public sealed record Resumen(decimal PresupuestoTotal, decimal ProyectadoTotal, decimal SaldoTotal,
    IReadOnlyList<Evaluacion> Centros);

/// <summary>
/// Reglas de control presupuestario. Está separada de la API para poder probarla sin servidor.
/// </summary>
public static class EvaluadorPresupuesto
{
    /// <summary>Monto máximo aceptado: un billón de pesos.</summary>
    public const decimal MontoMaximo = 1_000_000_000_000m;

    /// <summary>Uso desde el cual un centro queda en alerta (90%).</summary>
    public const decimal UmbralAlerta = 0.9m;

    /// <summary>Datos de ejemplo que devuelve <c>GET /api/presupuesto/ejemplo</c>.</summary>
    public static IReadOnlyList<Entrada> Ejemplo { get; } =
    [
        new("Operaciones", 1_000_000, 690_000, 210_000),
        new("Tecnología", 700_000, 610_000, 150_000),
        new("Administración", 500_000, 260_000, 70_000),
    ];

    /// <summary>
    /// Evalúa entre 1 y 100 centros de costo. Si alguna fila no es válida, no se evalúa
    /// ninguna y se devuelven todos los errores encontrados, indexados por posición.
    /// </summary>
    /// <param name="entradas">Centros de costo a evaluar.</param>
    /// <returns>
    /// El resumen y un diccionario vacío si todo es válido; si no, <c>null</c> y los errores
    /// con el formato de <c>ValidationProblem</c>.
    /// </returns>
    public static (Resumen? Resumen, Dictionary<string, string[]> Errores) Evaluar(IReadOnlyList<Entrada?> entradas)
    {
        if (entradas.Count is < 1 or > 100)
        {
            return (null, new Dictionary<string, string[]>
            {
                ["centros"] = ["Envía entre 1 y 100 centros de costo."]
            });
        }

        var centros = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var filas = new List<Evaluacion>();
        var errores = new Dictionary<string, string[]>();
        for (var indice = 0; indice < entradas.Count; indice++)
        {
            var entrada = entradas[indice];
            var centro = entrada?.Centro?.Trim();
            if (entrada is null || string.IsNullOrWhiteSpace(centro) || centro.Length > 80 ||
                !EsMontoValido(entrada.Presupuesto) || !EsMontoValido(entrada.Gastado) ||
                !EsMontoValido(entrada.Comprometido))
            {
                errores[$"centros[{indice}]"] =
                [
                    "Se requiere un nombre de hasta 80 caracteres y tres montos enteros entre 0 y 10^12 CLP."
                ];
                continue;
            }
            if (!centros.Add(centro))
            {
                errores[$"centros[{indice}]"] = ["El centro de costo está duplicado."];
                continue;
            }
            filas.Add(EvaluarCentro(centro, entrada.Presupuesto!.Value,
                entrada.Gastado!.Value + entrada.Comprometido!.Value));
        }

        if (errores.Count > 0) return (null, errores);
        return (new Resumen(
            filas.Sum(fila => fila.Presupuesto),
            filas.Sum(fila => fila.Proyectado),
            filas.Sum(fila => fila.Saldo),
            filas), errores);
    }

    /// <summary>Calcula saldo, porcentaje de uso y estado de un centro ya validado.</summary>
    /// <param name="centro">Nombre del centro.</param>
    /// <param name="presupuesto">Presupuesto aprobado.</param>
    /// <param name="proyectado">Gastado más comprometido.</param>
    /// <returns>La evaluación del centro.</returns>
    public static Evaluacion EvaluarCentro(string centro, decimal presupuesto, decimal proyectado)
    {
        decimal? porcentaje = presupuesto == 0
            ? null
            : Math.Round(100 * proyectado / presupuesto, 2, MidpointRounding.AwayFromZero);
        var estado = proyectado > presupuesto ? "sobregiro" :
            presupuesto > 0 && proyectado >= UmbralAlerta * presupuesto ? "alerta" : "en_rango";
        return new Evaluacion(centro, presupuesto, proyectado, presupuesto - proyectado, porcentaje, estado);
    }

    /// <summary>Indica si un monto existe, es entero y está entre 0 y <see cref="MontoMaximo"/>.</summary>
    /// <param name="monto">Monto recibido.</param>
    /// <returns><c>true</c> si el monto es válido.</returns>
    public static bool EsMontoValido(decimal? monto) =>
        monto is >= 0m and <= MontoMaximo && decimal.Truncate(monto.Value) == monto.Value;
}
