<?php

namespace Database\Seeders;

use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Carga los datos ficticios de semilla.json (los mismos que usa la demo publicada).
 *
 * Ejecutar con:  php artisan migrate --seed
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $semilla = json_decode((string) file_get_contents(__DIR__ . '/semilla.json'), true, 512, JSON_THROW_ON_ERROR);
        $hoy = CarbonImmutable::today();

        DB::transaction(function () use ($semilla, $hoy): void {
            $empresas = array_map(fn ($empresa) => DB::table('empresas')->insertGetId($empresa), $semilla['empresas']);
            $protocolos = [];
            foreach ($semilla['protocolos'] as $protocolo) {
                $protocolos[$protocolo['codigo']] = DB::table('protocolos')->insertGetId($protocolo);
            }
            foreach ($semilla['trabajadores'] as $datos) {
                $id = DB::table('trabajadores')->insertGetId([
                    'rut' => $datos['rut'],
                    'nombre' => $datos['nombre'],
                    'cargo' => $datos['cargo'],
                    'empresa_id' => $empresas[$datos['empresa']],
                ]);
                foreach ($datos['exposiciones'] as $codigo) {
                    DB::table('exposiciones')->insert(['trabajador_id' => $id, 'protocolo_id' => $protocolos[$codigo]]);
                }
                foreach ($datos['examenes'] as $examen) {
                    DB::table('examenes')->insert([
                        'trabajador_id' => $id,
                        'protocolo_id' => $protocolos[$examen['protocolo']],
                        'fecha' => $hoy->subDays($examen['dias_atras'])->toDateString(),
                        'resultado' => $examen['resultado'],
                    ]);
                }
            }
        });
    }
}
