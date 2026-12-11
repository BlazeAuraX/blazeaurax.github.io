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
            foreach ($semilla['medicamentos'] as $datos) {
                $id = DB::table('medicamentos')->insertGetId([
                    'codigo' => $datos['codigo'],
                    'nombre' => $datos['nombre'],
                    'presentacion' => $datos['presentacion'],
                    'stock_minimo' => $datos['stock_minimo'],
                ]);
                foreach ($datos['lotes'] as $lote) {
                    DB::table('lotes')->insert([
                        'medicamento_id' => $id,
                        'numero' => $lote['numero'],
                        'vence' => $hoy->addDays($lote['vence_en_dias'])->toDateString(),
                        'recibido' => $lote['cantidad'],
                        'disponible' => $lote['cantidad'],
                        // Stock inicial: recibido hace un mes.
                        'recibido_en' => $hoy->subMonth()->setTime(9, 0),
                    ]);
                }
            }
        });
    }
}
