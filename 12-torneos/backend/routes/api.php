<?php

use App\Http\Controllers\TorneosController;
use Illuminate\Support\Facades\Route;

Route::get('/torneos', [TorneosController::class, 'listar']);
Route::post('/torneos', [TorneosController::class, 'crear']);
Route::get('/torneos/{id}', [TorneosController::class, 'detalle'])->whereNumber('id');
Route::post('/torneos/{id}/participantes', [TorneosController::class, 'inscribir'])->whereNumber('id');
Route::post('/torneos/{id}/iniciar', [TorneosController::class, 'iniciar'])->whereNumber('id');
Route::post('/partidos/{id}/resultado', [TorneosController::class, 'resultado'])->whereNumber('id');
