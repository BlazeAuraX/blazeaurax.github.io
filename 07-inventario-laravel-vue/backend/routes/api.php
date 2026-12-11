<?php

use App\Http\Controllers\InventarioController;
use Illuminate\Support\Facades\Route;

Route::get('/productos', [InventarioController::class, 'listar']);
Route::post('/productos', [InventarioController::class, 'crear']);
Route::post('/productos/{id}/movimientos', [InventarioController::class, 'mover'])->whereNumber('id');
Route::get('/productos/{id}/movimientos', [InventarioController::class, 'historial'])->whereNumber('id');
