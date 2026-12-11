<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Pruebas de la API de exámenes ocupacionales. Ejecutar con:  composer test
 */
class SaludTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-06-15 10:00:00');
        $empresa = DB::table('empresas')->insertGetId(['rut' => '11.111.111-1', 'nombre' => 'Minera']);
        $otra = DB::table('empresas')->insertGetId(['rut' => '22.222.222-2', 'nombre' => 'Transportes']);
        DB::table('protocolos')->insert([
            ['id' => 1, 'codigo' => 'RUIDO', 'nombre' => 'Ruido', 'vigencia_meses' => 12],
            ['id' => 2, 'codigo' => 'SILICE', 'nombre' => 'Sílice', 'vigencia_meses' => 12],
            ['id' => 3, 'codigo' => 'CONDUCCION', 'nombre' => 'Conducción', 'vigencia_meses' => 24],
        ]);
        DB::table('trabajadores')->insert([
            ['id' => 1, 'rut' => '1.111.111-4', 'nombre' => 'Ana', 'cargo' => 'Operadora', 'empresa_id' => $empresa],
            ['id' => 2, 'rut' => '2.222.222-8', 'nombre' => 'Beto', 'cargo' => 'Conductor', 'empresa_id' => $otra],
        ]);
        DB::table('exposiciones')->insert([
            ['trabajador_id' => 1, 'protocolo_id' => 1],
            ['trabajador_id' => 1, 'protocolo_id' => 2],
            ['trabajador_id' => 2, 'protocolo_id' => 3],
        ]);
        DB::table('examenes')->insert([
            ['trabajador_id' => 1, 'protocolo_id' => 1, 'fecha' => '2025-07-01', 'resultado' => 'apto'],
            ['trabajador_id' => 1, 'protocolo_id' => 2, 'fecha' => '2025-03-01', 'resultado' => 'apto'],
            ['trabajador_id' => 2, 'protocolo_id' => 3, 'fecha' => '2026-01-10', 'resultado' => 'apto'],
        ]);
    }

    public function test_lista_trabajadores_con_el_estado_de_cada_protocolo(): void
    {
        $this->getJson('/api/trabajadores')
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonPath('0.nombre', 'Ana')
            ->assertJsonPath('0.empresa', 'Minera')
            ->assertJsonPath('0.habilitado', false)
            ->assertJsonPath('0.requisitos.0.codigo', 'RUIDO')
            ->assertJsonPath('0.requisitos.0.estado', 'por_vencer')
            ->assertJsonPath('0.requisitos.1.estado', 'vencido')
            ->assertJsonPath('1.habilitado', true);
    }

    public function test_filtra_por_empresa(): void
    {
        $this->getJson('/api/trabajadores?empresa_id=2')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.nombre', 'Beto');
    }

    public function test_un_examen_nuevo_rehabilita_al_trabajador(): void
    {
        $this->postJson('/api/examenes', [
            'trabajador_id' => 1, 'protocolo_id' => 2, 'fecha' => '2026-06-14', 'resultado' => 'apto',
        ])
            ->assertCreated()
            ->assertJsonPath('requisitos.1.estado', 'vigente')
            ->assertJsonPath('requisitos.1.vence', '2027-06-14')
            ->assertJsonPath('habilitado', true);
    }

    public function test_un_resultado_no_apto_inhabilita(): void
    {
        $this->postJson('/api/examenes', [
            'trabajador_id' => 2, 'protocolo_id' => 3, 'fecha' => '2026-06-15', 'resultado' => 'no_apto',
        ])
            ->assertCreated()
            ->assertJsonPath('requisitos.0.estado', 'no_apto')
            ->assertJsonPath('habilitado', false);
    }

    public function test_rechaza_protocolo_al_que_el_trabajador_no_esta_expuesto(): void
    {
        $this->postJson('/api/examenes', [
            'trabajador_id' => 2, 'protocolo_id' => 1, 'fecha' => '2026-06-01', 'resultado' => 'apto',
        ])
            ->assertUnprocessable()
            ->assertJsonPath('errors.protocolo_id.0', 'El trabajador no está expuesto a este protocolo.');
        $this->assertSame(3, DB::table('examenes')->count());
    }

    public function test_rechaza_fecha_futura_y_resultado_desconocido(): void
    {
        $this->postJson('/api/examenes', [
            'trabajador_id' => 1, 'protocolo_id' => 1, 'fecha' => '2026-06-16', 'resultado' => 'quizas',
        ])
            ->assertUnprocessable()
            ->assertJsonPath('errors.fecha.0', 'La fecha del examen no puede ser futura.')
            ->assertJsonValidationErrors(['resultado']);
    }

    public function test_historial_del_mas_reciente_al_mas_antiguo(): void
    {
        DB::table('examenes')->insert([
            'trabajador_id' => 1, 'protocolo_id' => 1, 'fecha' => '2024-07-01', 'resultado' => 'apto',
        ]);

        $this->getJson('/api/trabajadores/1/examenes')
            ->assertOk()
            ->assertJsonCount(3)
            ->assertJsonPath('0.fecha', '2025-07-01')
            ->assertJsonPath('2.fecha', '2024-07-01');
        $this->getJson('/api/trabajadores/99/examenes')->assertNotFound();
    }
}
