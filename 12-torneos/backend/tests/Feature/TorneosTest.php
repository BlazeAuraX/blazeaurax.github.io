<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Pruebas de la API de torneos. Ejecutar con:  composer test
 */
class TorneosTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Crea un torneo con los participantes indicados y devuelve su id.
     *
     * @param  list<string>  $nombres
     */
    private function torneo(array $nombres, int $cupos = 8): int
    {
        $datos = ['nombre' => 'Copa', 'disciplina' => 'Ajedrez', 'cupos' => $cupos];
        $id = $this->postJson('/api/torneos', $datos)
            ->assertCreated()
            ->assertJsonPath('estado', 'inscripcion')
            ->json('id');
        foreach ($nombres as $nombre) {
            $this->postJson("/api/torneos/{$id}/participantes", ['nombre' => $nombre])->assertCreated();
        }
        return $id;
    }

    /**
     * Id del partido en una ronda y posición.
     */
    private function partido(int $torneo, int $ronda, int $posicion): int
    {
        return DB::table('partidos')
            ->where(['torneo_id' => $torneo, 'ronda' => $ronda, 'posicion' => $posicion])
            ->value('id');
    }

    /**
     * Envía el resultado de un partido.
     */
    private function resultado(int $partido, int $local, int $visita): TestResponse
    {
        $puntos = ['puntos_local' => $local, 'puntos_visita' => $visita];
        return $this->postJson("/api/partidos/{$partido}/resultado", $puntos);
    }

    public function test_sortea_con_siembra_clasica_y_byes_para_los_mejores_sembrados(): void
    {
        $id = $this->torneo(['Ana', 'Beto', 'Cata', 'Dani', 'Eli']);
        $this->postJson("/api/torneos/{$id}/iniciar")->assertCreated()->assertJsonPath('estado', 'en_curso');

        $rondas = $this->getJson("/api/torneos/{$id}")->assertOk()->json('rondas');
        $this->assertSame(['Cuartos de final', 'Semifinal', 'Final'], array_column($rondas, 'nombre'));
        $cruces = array_map(fn ($p) => [$p['local'], $p['visita']], $rondas[0]['partidos']);
        $this->assertSame([['Ana', null], ['Dani', 'Eli'], ['Beto', null], ['Cata', null]], $cruces);
        // Los que pasan directo ya esperan en semifinal.
        $this->assertSame(['Ana', null], [$rondas[1]['partidos'][0]['local'], $rondas[1]['partidos'][0]['visita']]);
        $this->assertSame(['Beto', 'Cata'], [$rondas[1]['partidos'][1]['local'], $rondas[1]['partidos'][1]['visita']]);
    }

    public function test_el_ganador_avanza_hasta_ser_campeon(): void
    {
        $id = $this->torneo(['Ana', 'Beto', 'Cata', 'Dani'], 4);
        $this->postJson("/api/torneos/{$id}/iniciar")->assertCreated();

        $this->resultado($this->partido($id, 1, 0), 0, 3)
            ->assertOk();
        $this->resultado($this->partido($id, 1, 1), 2, 1)
            ->assertOk();
        $final = $this->partido($id, 2, 0);
        $cruce = DB::table('partidos')->join('participantes as l', 'l.id', '=', 'local_id')
            ->join('participantes as v', 'v.id', '=', 'visita_id')->where('partidos.id', $final)
            ->first(['l.nombre as local', 'v.nombre as visita']);
        $this->assertSame(['Dani', 'Beto'], [$cruce->local, $cruce->visita]);
        $this->resultado($final, 1, 4)->assertOk();

        $this->getJson("/api/torneos/{$id}")->assertJsonPath('estado', 'finalizado')->assertJsonPath('campeon', 'Beto');
    }

    public function test_no_permite_empates_ni_partidos_incompletos(): void
    {
        $id = $this->torneo(['Ana', 'Beto', 'Cata', 'Dani'], 4);
        $this->postJson("/api/torneos/{$id}/iniciar")->assertCreated();

        $this->resultado($this->partido($id, 1, 0), 2, 2)
            ->assertUnprocessable()
            ->assertJsonPath('errors.puntos_visita.0', 'No puede haber empate: alguien debe avanzar.');
        $this->resultado($this->partido($id, 2, 0), 1, 0)
            ->assertStatus(409);
    }

    public function test_corrige_un_resultado_solo_si_la_ronda_siguiente_no_se_jugo(): void
    {
        $id = $this->torneo(['Ana', 'Beto', 'Cata', 'Dani'], 4);
        $this->postJson("/api/torneos/{$id}/iniciar")->assertCreated();
        $semi = $this->partido($id, 1, 0);
        $this->resultado($semi, 3, 0)->assertOk();
        // Corrección: ahora gana la visita y reemplaza al ganador anterior en la final.
        $this->resultado($semi, 0, 3)->assertOk();
        $final = DB::table('partidos')->find($this->partido($id, 2, 0));
        $this->assertSame('Dani', DB::table('participantes')->where('id', $final->local_id)->value('nombre'));

        $this->resultado($this->partido($id, 1, 1), 1, 0);
        $this->resultado($final->id, 1, 0)->assertOk();
        $this->resultado($semi, 5, 0)
            ->assertStatus(409)
            ->assertJsonPath('message', 'No se puede cambiar: la ronda siguiente ya se jugó.');
    }

    public function test_inscripcion_valida_cupos_duplicados_y_cierre(): void
    {
        $id = $this->torneo(['Ana', 'Beto', 'Cata', 'Dani'], 4);
        $this->postJson("/api/torneos/{$id}/participantes", ['nombre' => 'Eli'])
            ->assertStatus(409)->assertJsonPath('message', 'No quedan cupos.');

        $otro = $this->postJson('/api/torneos', ['nombre' => 'Liga', 'disciplina' => 'Pádel', 'cupos' => 8])
            ->json('id');
        $this->postJson("/api/torneos/{$otro}/participantes", ['nombre' => 'Ana'])->assertCreated();
        $this->postJson("/api/torneos/{$otro}/participantes", ['nombre' => 'Ana'])
            ->assertUnprocessable()->assertJsonPath('errors.nombre.0', 'Ese participante ya está inscrito.');
        $this->postJson("/api/torneos/{$otro}/iniciar")->assertStatus(409);

        $this->postJson("/api/torneos/{$id}/iniciar")->assertCreated();
        $this->postJson("/api/torneos/{$id}/iniciar")->assertStatus(409);
        $this->postJson('/api/torneos', ['nombre' => 'Copa', 'disciplina' => 'Ajedrez', 'cupos' => 8])
            ->assertUnprocessable()->assertJsonPath('errors.nombre.0', 'Ya existe un torneo con ese nombre.');
        $this->postJson('/api/torneos', ['nombre' => 'Copa 2', 'disciplina' => 'Ajedrez', 'cupos' => 6])
            ->assertUnprocessable()->assertJsonValidationErrors(['cupos']);
    }

    public function test_el_seeder_carga_torneos_en_los_tres_estados(): void
    {
        $this->seed();

        $estados = array_column($this->getJson('/api/torneos')->assertOk()->json(), 'estado', 'nombre');
        $this->assertSame([
            'Ajedrez interfaenas 2026' => 'en_curso',
            'Pádel primavera' => 'inscripcion',
            'Taca-taca de aniversario' => 'finalizado',
        ], $estados);
    }
}
