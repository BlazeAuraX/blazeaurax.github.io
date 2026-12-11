using Xunit;

namespace ControlPresupuesto.Tests;

/// <summary>Pruebas de las reglas de presupuesto. Ejecutar con <c>dotnet test</c>.</summary>
public class EvaluadorPresupuestoTests
{
    [Fact]
    public void ElEjemploTieneUnCentroDeCadaEstado()
    {
        var (resumen, errores) = EvaluadorPresupuesto.Evaluar(EvaluadorPresupuesto.Ejemplo);

        Assert.Empty(errores);
        Assert.NotNull(resumen);
        var porCentro = resumen.Centros.ToDictionary(c => c.Centro);
        Assert.Equal("alerta", porCentro["Operaciones"].Estado);
        Assert.Equal(90m, porCentro["Operaciones"].PorcentajeUso);
        Assert.Equal("sobregiro", porCentro["Tecnología"].Estado);
        Assert.Equal(-60_000m, porCentro["Tecnología"].Saldo);
        Assert.Equal("en_rango", porCentro["Administración"].Estado);
        Assert.Equal(2_200_000m, resumen.PresupuestoTotal);
        Assert.Equal(1_990_000m, resumen.ProyectadoTotal);
    }

    [Theory]
    [InlineData(8_999, "en_rango")]
    [InlineData(9_000, "alerta")]
    [InlineData(10_000, "alerta")]
    [InlineData(10_001, "sobregiro")]
    public void ClasificaSegunElUmbralDel90Porciento(int proyectado, string estado)
    {
        var evaluacion = EvaluadorPresupuesto.EvaluarCentro("Centro", 10_000, proyectado);
        Assert.Equal(estado, evaluacion.Estado);
    }

    [Fact]
    public void ConPresupuestoCeroElPorcentajeEsNulo()
    {
        Assert.Null(EvaluadorPresupuesto.EvaluarCentro("Centro", 0, 0).PorcentajeUso);
        Assert.Equal("en_rango", EvaluadorPresupuesto.EvaluarCentro("Centro", 0, 0).Estado);
        Assert.Equal("sobregiro", EvaluadorPresupuesto.EvaluarCentro("Centro", 0, 1).Estado);
    }

    [Fact]
    public void RedondeaElPorcentajeADosDecimales()
    {
        Assert.Equal(33.33m, EvaluadorPresupuesto.EvaluarCentro("Centro", 3, 1).PorcentajeUso);
    }

    [Fact]
    public void DetectaCentrosDuplicadosSinImportarMayusculasNiEspacios()
    {
        var (resumen, errores) = EvaluadorPresupuesto.Evaluar(
        [
            new Entrada("Ventas", 100, 10, 0),
            new Entrada(" ventas ", 100, 10, 0),
        ]);

        Assert.Null(resumen);
        Assert.Equal(new[] { "El centro de costo está duplicado." }, errores["centros[1]"]);
    }

    [Theory]
    [InlineData(null, 100.0, 0.0, 0.0)]
    [InlineData("Ventas", -1.0, 0.0, 0.0)]
    [InlineData("Ventas", 100.5, 0.0, 0.0)]
    [InlineData("Ventas", 100.0, null, 0.0)]
    public void RechazaNombresYMontosInvalidos(string? centro, double? presupuesto, double? gastado, double? comprometido)
    {
        var entrada = new Entrada(centro, (decimal?)presupuesto, (decimal?)gastado, (decimal?)comprometido);
        var (resumen, errores) = EvaluadorPresupuesto.Evaluar([entrada]);

        Assert.Null(resumen);
        Assert.True(errores.ContainsKey("centros[0]"));
    }

    [Fact]
    public void ExigeEntreUnoYCienCentros()
    {
        var (resumen, errores) = EvaluadorPresupuesto.Evaluar([]);
        Assert.Null(resumen);
        Assert.True(errores.ContainsKey("centros"));
    }
}
