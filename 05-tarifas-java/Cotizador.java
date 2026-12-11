import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Cotiza despachos por lote a partir de un archivo {@code pedido;zona;peso_kg}.
 *
 * <p>Cada línea se valida por separado: las válidas se cotizan y las inválidas se
 * registran con su motivo, sin detener el proceso. Los montos se calculan con
 * {@link BigDecimal} para evitar errores de redondeo con decimales.
 *
 * <p>Uso: {@code java Cotizador.java pedidos.csv salida}
 */
public class Cotizador {
    private static final String ENCABEZADO = "pedido;zona;peso_kg";
    private static final BigDecimal PESO_MAXIMO = new BigDecimal("50");
    private static final BigDecimal RECARGO_KILO = new BigDecimal("650");

    /** Clase de utilidades: no se instancia. */
    private Cotizador() {
    }

    /** Zonas de despacho con su tarifa por el primer kilo, en CLP. */
    enum Zona {
        LOCAL(2500), REGIONAL(3900), NACIONAL(5900);
        final BigDecimal tarifaBase;

        Zona(long tarifaBase) {
            this.tarifaBase = BigDecimal.valueOf(tarifaBase);
        }
    }

    /**
     * Línea de pedido ya validada.
     *
     * @param codigo código en mayúsculas, único dentro del lote
     * @param zona zona de destino
     * @param peso peso en kilos, mayor que 0 y de hasta 50
     */
    record Pedido(String codigo, Zona zona, BigDecimal peso) {}

    /**
     * Convierte una línea del archivo en un pedido válido.
     *
     * <p>Acepta coma o punto decimal en el peso, con hasta tres decimales.
     *
     * @param linea texto con tres columnas separadas por punto y coma
     * @return el pedido normalizado (código y zona en mayúsculas)
     * @throws IllegalArgumentException con el motivo del rechazo, en español
     */
    static Pedido leerPedido(String linea) {
        String[] partes = linea.split(";", -1);
        if (partes.length != 3) throw new IllegalArgumentException("Se esperaban tres columnas");
        String codigo = partes[0].strip().toUpperCase(Locale.ROOT);
        if (!codigo.matches("[A-Z0-9][A-Z0-9_-]{0,39}")) {
            throw new IllegalArgumentException("Código de pedido inválido");
        }
        Zona zona;
        try {
            zona = Zona.valueOf(partes[1].strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("Zona inválida");
        }
        String entradaPeso = partes[2].strip().replace(',', '.');
        if (!entradaPeso.matches("[0-9]{1,2}(\\.[0-9]{1,3})?")) {
            throw new IllegalArgumentException("Peso inválido");
        }
        BigDecimal peso = new BigDecimal(entradaPeso);
        if (peso.signum() <= 0 || peso.compareTo(PESO_MAXIMO) > 0) {
            throw new IllegalArgumentException("El peso debe ser mayor que 0 y de hasta 50 kg");
        }
        return new Pedido(codigo, zona, peso);
    }

    /**
     * Calcula el precio del despacho: tarifa de la zona más $650 por cada kilo
     * adicional o fracción (por ejemplo, 1,001 kg se cobra como 2 kg).
     *
     * @param pedido pedido válido
     * @return precio en CLP, sin decimales
     */
    static BigDecimal calcular(Pedido pedido) {
        // El primer kilo está incluido. Cada kilo adicional o fracción se cobra completo.
        BigDecimal kilosAdicionales = pedido.peso().setScale(0, RoundingMode.CEILING).subtract(BigDecimal.ONE);
        return pedido.zona().tarifaBase.add(kilosAdicionales.multiply(RECARGO_KILO));
    }

    /**
     * Procesa el archivo de entrada y escribe {@code cotizaciones.csv} y
     * {@code rechazados.csv} en la carpeta de salida.
     *
     * @param entrada archivo CSV con encabezado {@code pedido;zona;peso_kg}
     * @param salida carpeta de destino; se crea si no existe
     * @throws IOException si no se puede leer o escribir un archivo
     * @throws IllegalArgumentException si el encabezado no es el esperado
     */
    static void ejecutar(Path entrada, Path salida) throws IOException {
        List<String> aprobados = new ArrayList<>(List.of("pedido;zona;peso_kg;precio_clp"));
        List<String> rechazados = new ArrayList<>(List.of("linea;motivo"));
        Set<String> pedidos = new HashSet<>();

        try (var archivo = Files.newBufferedReader(entrada, StandardCharsets.UTF_8)) {
            String primera = archivo.readLine();
            if (primera == null || !primera.replaceFirst("^\uFEFF", "").equals(ENCABEZADO)) {
                throw new IllegalArgumentException("Encabezado esperado: " + ENCABEZADO);
            }
            String contenido;
            int numeroLinea = 1;
            while ((contenido = archivo.readLine()) != null) {
                numeroLinea++;
                if (contenido.isBlank()) continue;
                try {
                    Pedido pedido = leerPedido(contenido);
                    if (!pedidos.add(pedido.codigo())) {
                        throw new IllegalArgumentException("Código de pedido duplicado");
                    }
                    aprobados.add(String.join(";", pedido.codigo(), pedido.zona().name(),
                        pedido.peso().toPlainString().replace('.', ','), calcular(pedido).toPlainString()));
                } catch (IllegalArgumentException error) {
                    rechazados.add(numeroLinea + ";" + error.getMessage());
                }
            }
        }
        Files.createDirectories(salida);
        Files.write(salida.resolve("cotizaciones.csv"), aprobados, StandardCharsets.UTF_8);
        Files.write(salida.resolve("rechazados.csv"), rechazados, StandardCharsets.UTF_8);
        System.out.printf("Cotizados: %d | Rechazados: %d%n", aprobados.size() - 1, rechazados.size() - 1);
    }

    /**
     * Punto de entrada por consola.
     *
     * @param args ruta del archivo de pedidos y carpeta de salida
     */
    public static void main(String[] args) {
        if (args.length != 2) {
            System.err.println("Uso: java Cotizador.java <pedidos.csv> <carpeta_salida>");
            System.exit(2);
        }
        try {
            ejecutar(Path.of(args[0]), Path.of(args[1]));
        } catch (IOException | IllegalArgumentException error) {
            System.err.println(error.getMessage());
            System.exit(1);
        }
    }
}
