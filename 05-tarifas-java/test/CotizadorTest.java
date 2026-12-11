import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Pruebas de las reglas de tarifa y del proceso por lote. Ejecutar con {@code mvn test}. */
class CotizadorTest {

    @ParameterizedTest(name = "{0} kg en {1} cuesta ${2}")
    @CsvSource(delimiter = ';', value = {
        "0,750;LOCAL;2500",
        "1;LOCAL;2500",
        "1,001;REGIONAL;4550",
        "5;NACIONAL;8500",
        "50;LOCAL;34350",
    })
    void calculaLaTarifaPorZonaYKiloAdicional(String peso, String zona, long precio) {
        Cotizador.Pedido pedido = Cotizador.leerPedido("PED-1;" + zona + ";" + peso);
        assertEquals(BigDecimal.valueOf(precio), Cotizador.calcular(pedido));
    }

    @Test
    void normalizaCodigoZonaYDecimal() {
        Cotizador.Pedido pedido = Cotizador.leerPedido(" ped-1 ; regional ; 2,5 ");
        assertEquals("PED-1", pedido.codigo());
        assertEquals(Cotizador.Zona.REGIONAL, pedido.zona());
        assertEquals(new BigDecimal("2.5"), pedido.peso());
    }

    @ParameterizedTest(name = "rechaza \"{0}\"")
    @CsvSource(delimiter = '|', value = {
        "PED-1;LOCAL|Se esperaban tres columnas",
        "PED 1;LOCAL;1|Código de pedido inválido",
        "PED-1;EXTERIOR;1|Zona inválida",
        "PED-1;LOCAL;1,0001|Peso inválido",
        "PED-1;LOCAL;0|El peso debe ser mayor que 0 y de hasta 50 kg",
        "PED-1;LOCAL;50,001|El peso debe ser mayor que 0 y de hasta 50 kg",
    })
    void rechazaLineasInvalidasConSuMotivo(String linea, String motivo) {
        IllegalArgumentException error =
            assertThrows(IllegalArgumentException.class, () -> Cotizador.leerPedido(linea));
        assertEquals(motivo, error.getMessage());
    }

    @Test
    void procesaElLoteSinDetenerseYSeparaRechazos(@TempDir Path carpeta) throws IOException {
        Path entrada = carpeta.resolve("pedidos.csv");
        Files.write(entrada, List.of(
            "pedido;zona;peso_kg",
            "PED-1;LOCAL;0,750",
            "PED-1;REGIONAL;3",
            "",
            "PED-2;EXTERIOR;2"), StandardCharsets.UTF_8);

        Cotizador.ejecutar(entrada, carpeta.resolve("salida"));

        assertEquals(List.of("pedido;zona;peso_kg;precio_clp", "PED-1;LOCAL;0,750;2500"),
            Files.readAllLines(carpeta.resolve("salida/cotizaciones.csv"), StandardCharsets.UTF_8));
        assertEquals(List.of("linea;motivo", "3;Código de pedido duplicado", "5;Zona inválida"),
            Files.readAllLines(carpeta.resolve("salida/rechazados.csv"), StandardCharsets.UTF_8));
    }

    @Test
    void exigeElEncabezadoEsperado(@TempDir Path carpeta) throws IOException {
        Path entrada = carpeta.resolve("pedidos.csv");
        Files.writeString(entrada, "codigo;zona;peso\n", StandardCharsets.UTF_8);
        assertThrows(IllegalArgumentException.class,
            () -> Cotizador.ejecutar(entrada, carpeta.resolve("salida")));
    }
}
