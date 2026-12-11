<?php

namespace Tests\Unit;

use App\Torneos\Llaves;
use PHPUnit\Framework\TestCase;

/**
 * Pruebas de las reglas puras del cuadro, sin base de datos.
 */
class LlavesTest extends TestCase
{
    public function test_tamano_del_cuadro_es_la_potencia_de_2_siguiente(): void
    {
        $this->assertSame([2, 2, 4, 8, 8, 16], array_map([Llaves::class, 'tamano'], [1, 2, 3, 5, 8, 9]));
    }

    public function test_orden_de_siembra_clasico(): void
    {
        $this->assertSame([1, 4, 2, 3], Llaves::ordenSiembra(4));
        $this->assertSame([1, 8, 4, 5, 2, 7, 3, 6], Llaves::ordenSiembra(8));
    }

    public function test_nombre_de_las_rondas(): void
    {
        $this->assertSame('Final', Llaves::nombreRonda(1));
        $this->assertSame('Cuartos de final', Llaves::nombreRonda(4));
    }

    public function test_ganador_por_puntos_o_por_bye(): void
    {
        $partido = (object) [
            'ronda' => 1, 'local_id' => 5, 'visita_id' => 9, 'puntos_local' => 1, 'puntos_visita' => 3,
        ];
        $this->assertSame(9, Llaves::ganador($partido));
        $partido->visita_id = null;
        $partido->puntos_local = $partido->puntos_visita = null;
        $this->assertSame(5, Llaves::ganador($partido));
        $pendiente = (object) [
            'ronda' => 2, 'local_id' => 5, 'visita_id' => null, 'puntos_local' => null, 'puntos_visita' => null,
        ];
        $this->assertNull(Llaves::ganador($pendiente));
    }
}
