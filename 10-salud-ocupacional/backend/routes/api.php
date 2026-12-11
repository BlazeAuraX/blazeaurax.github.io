<?php

use App\Http\Controllers\SaludController;
use Illuminate\Support\Facades\Route;

Route::get('/empresas', [SaludController::class, 'empresas']);
Route::get('/trabajadores', [SaludController::class, 'trabajadores']);
Route::get('/trabajadores/{id}/examenes', [SaludController::class, 'historial'])->whereNumber('id');
Route::post('/examenes', [SaludController::class, 'registrar']);
