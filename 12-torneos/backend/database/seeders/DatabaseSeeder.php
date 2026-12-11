<?php

namespace Database\Seeders;

use App\Torneos\Llaves;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Carga los datos ficticios de semilla.json (los mismos que usa la demo publicada).
 *
 * Usa las mismas reglas de la API (Llaves) para sortear y registrar resultados.
 * Ejecutar con:  php artisan migrate --seed
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $semilla = json_decode((string) file_get_contents(__DIR__ . '/semilla.json'), true, 512, JSON_THROW_ON_ERROR);

        foreach ($semilla['torneos'] as $datos) {
            $id = DB::table('torneos')->insertGetId([
                'nombre' => $datos['nombre'],
                'disciplina' => $datos['disciplina'],
                'cupos' => $datos['cupos'],
            ]);
            foreach ($datos['participantes'] as $nombre) {
                DB::table('participantes')->insert(['torneo_id' => $id, 'nombre' => $nombre]);
            }
            if ($datos['iniciar']) {
                Llaves::iniciar($id);
            }
            foreach ($datos['resultados'] as [$ronda, $posicion, $local, $visita]) {
                $partido = DB::table('partidos')
                    ->where(['torneo_id' => $id, 'ronda' => $ronda, 'posicion' => $posicion])
                    ->value('id');
                Llaves::registrar((int) $partido, $local, $visita);
            }
        }
    }
}
