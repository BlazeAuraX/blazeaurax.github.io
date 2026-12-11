<?php

use App\Http\Controllers\MedicamentosController;
use Illuminate\Support\Facades\Route;

Route::get('/medicamentos', [MedicamentosController::class, 'listar']);
Route::get('/medicamentos/{id}', [MedicamentosController::class, 'detalle'])->whereNumber('id');
Route::post('/medicamentos/{id}/lotes', [MedicamentosController::class, 'recibir'])->whereNumber('id');
Route::post('/medicamentos/{id}/dispensaciones', [MedicamentosController::class, 'dispensar'])->whereNumber('id');
Route::post('/lotes/{id}/baja', [MedicamentosController::class, 'darDeBaja'])->whereNumber('id');
