<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Pruebas de la API de medicamentos. Ejecutar con:  composer test
 */
class MedicamentosTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-06-15 10:00:00');
        DB::table('medicamentos')->insert([
            'id' => 1, 'codigo' => 'PARA-500', 'nombre' => 'Paracetamol',
            'presentacion' => 'Comprimido', 'stock_minimo' => 50,
        ]);
        $fila = fn ($id, $numero, $vence, $cantidad) => [
            'id' => $id, 'medicamento_id' => 1, 'numero' => $numero, 'vence' => $vence,
            'recibido' => $cantidad, 'disponible' => $cantidad,
        ];
        DB::table('lotes')->insert([
            $fila(1, 'VENCIDO', '2026-06-01', 10),
            $fila(2, 'PRONTO', '2026-07-01', 20),
            $fila(3, 'TARDE', '2027-06-01', 30),
        ]);
    }

    public function test_resumen_separa_stock_vigente_vencido_y_alertas(): void
    {
        $this->getJson('/api/medicamentos')
            ->assertOk()
            ->assertJsonPath('0.stock_vigente', 50)
            ->assertJsonPath('0.unidades_vencidas', 10)
            ->assertJsonPath('0.unidades_por_vencer', 20)
            ->assertJsonPath('0.proximo_vencimiento', '2026-07-01')
            ->assertJsonPath('0.alertas', ['vencido', 'por_vencer']);
    }

    public function test_dispensa_primero_el_lote_que_vence_antes_y_nunca_uno_vencido(): void
    {
        $this->postJson('/api/medicamentos/1/dispensaciones', [
            'cantidad' => 25, 'motivo' => 'Atención 1042',
        ])
            ->assertCreated()
            ->assertJsonPath('lotes', [
                ['numero' => 'PRONTO', 'cantidad' => 20],
                ['numero' => 'TARDE', 'cantidad' => 5],
            ]);

        $this->assertSame([10, 0, 25], DB::table('lotes')->orderBy('id')->pluck('disponible')->all());
        $this->assertSame(2, DB::table('dispensacion_lote')->count());
    }

    public function test_rechaza_entrega_mayor_al_stock_vigente_sin_tocar_nada(): void
    {
        $this->postJson('/api/medicamentos/1/dispensaciones', [
            'cantidad' => 51, 'motivo' => 'Atención 1043',
        ])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Stock vigente insuficiente: hay 50 unidades.');
        $this->assertSame(0, DB::table('dispensaciones')->count());
        $this->assertSame([10, 20, 30], DB::table('lotes')->orderBy('id')->pluck('disponible')->all());
    }

    public function test_recibe_un_lote_y_valida_numero_y_vencimiento(): void
    {
        $this->postJson('/api/medicamentos/1/lotes', [
            'numero' => ' nuevo-1 ', 'vence' => '2027-12-31', 'cantidad' => 40,
        ])
            ->assertCreated()
            ->assertJsonPath('numero', 'NUEVO-1')
            ->assertJsonPath('disponible', 40)
            // La entrada queda registrada con su fecha de recepción.
            ->assertJsonPath('recibido_en', '2026-06-15 10:00:00');
        $this->postJson('/api/medicamentos/1/lotes', [
            'numero' => 'NUEVO-1', 'vence' => '2027-12-31', 'cantidad' => 5,
        ])
            ->assertUnprocessable()
            ->assertJsonPath('errors.numero.0', 'Ese número de lote ya existe para este medicamento.');
        $this->postJson('/api/medicamentos/1/lotes', [
            'numero' => 'X1', 'vence' => '2026-06-15', 'cantidad' => 0,
        ])
            ->assertUnprocessable()
            ->assertJsonPath('errors.vence.0', 'No se puede recibir un lote vencido o que vence hoy.')
            ->assertJsonValidationErrors(['cantidad']);
    }

    public function test_da_de_baja_solo_lotes_vencidos(): void
    {
        $this->postJson('/api/lotes/2/baja')->assertStatus(409);
        $this->postJson('/api/lotes/1/baja')->assertCreated()->assertJsonPath('disponible', 0);
        $this->postJson('/api/lotes/1/baja')->assertStatus(409);
        $this->assertSame(10, DB::table('bajas')->value('cantidad'));
        // El lote queda como "dado de baja" y la baja aparece en el historial del medicamento.
        $this->getJson('/api/medicamentos/1')
            ->assertJsonPath('lotes.2.numero', 'VENCIDO')
            ->assertJsonPath('lotes.2.estado', 'dado_de_baja')
            ->assertJsonPath('bajas.0.numero', 'VENCIDO')
            ->assertJsonPath('bajas.0.cantidad', 10);
        $this->getJson('/api/medicamentos')->assertJsonPath('0.alertas', ['por_vencer']);
    }

    public function test_detalle_con_lotes_ordenados_agotados_al_final_y_trazabilidad(): void
    {
        $this->postJson('/api/medicamentos/1/dispensaciones', [
            'cantidad' => 22, 'motivo' => 'Atención 1044',
        ])->assertCreated();

        $this->getJson('/api/medicamentos/1')
            ->assertOk()
            ->assertJsonPath('lotes.0.numero', 'VENCIDO')
            ->assertJsonPath('lotes.0.estado', 'vencido')
            // PRONTO quedó sin unidades: pasa al final como agotado.
            ->assertJsonPath('lotes.1.numero', 'TARDE')
            ->assertJsonPath('lotes.1.estado', 'vigente')
            ->assertJsonPath('lotes.2.numero', 'PRONTO')
            ->assertJsonPath('lotes.2.estado', 'agotado')
            ->assertJsonPath('dispensaciones.0.motivo', 'Atención 1044')
            ->assertJsonPath('dispensaciones.0.lotes.1.numero', 'TARDE');
        $this->getJson('/api/medicamentos/9')->assertNotFound();
    }

    public function test_alerta_de_stock_bajo_el_minimo(): void
    {
        $this->postJson('/api/medicamentos/1/dispensaciones', [
            'cantidad' => 10, 'motivo' => 'Atención 1045',
        ])->assertCreated();

        $this->getJson('/api/medicamentos')->assertJsonPath('0.alertas', ['vencido', 'bajo_minimo', 'por_vencer']);
    }
}
