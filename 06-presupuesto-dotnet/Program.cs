// API de control de presupuesto: evalúa el uso proyectado de cada centro de costo.
// Las reglas están en EvaluadorPresupuesto.cs; este archivo solo define los endpoints.
using ControlPresupuesto;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.MapGet("/", () => Results.Ok(new
{
    servicio = "Control de presupuesto",
    ejemplo = "GET /api/presupuesto/ejemplo",
    evaluar = "POST /api/presupuesto/evaluar"
}));

app.MapGet("/api/presupuesto/ejemplo", () => EvaluadorPresupuesto.Ejemplo);

app.MapPost("/api/presupuesto/evaluar", (Entrada?[] entradas) =>
{
    var (resumen, errores) = EvaluadorPresupuesto.Evaluar(entradas);
    return resumen is null ? Results.ValidationProblem(errores) : Results.Ok(resumen);
});

app.Run();
