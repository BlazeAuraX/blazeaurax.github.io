<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Esquema en tercera forma normal.
    //
    // - El estado del torneo (inscripción, en curso, finalizado) y el campeón no se guardan:
    //   se deducen de los partidos (si existen y si la final tiene resultado).
    // - El ganador de un partido tampoco se guarda: es quien tiene más puntos, o el único
    //   participante cuando el otro cupo es un "bye" en primera ronda.
    //
    // Excepción justificada: local_id y visita_id de las rondas 2 en adelante repiten al
    // ganador del partido anterior. Se guardan para leer las llaves con una sola consulta y
    // se actualizan en la misma transacción que el resultado que los produce.
    public function up(): void
    {
        Schema::create('torneos', function (Blueprint $table): void {
            $table->id();
            $table->string('nombre', 80)->unique();
            $table->string('disciplina', 40);
            $table->unsignedTinyInteger('cupos');
        });

        Schema::create('participantes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('torneo_id')->constrained('torneos');
            $table->string('nombre', 60);
            $table->unique(['torneo_id', 'nombre']);
        });

        Schema::create('partidos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('torneo_id')->constrained('torneos');
            $table->unsignedTinyInteger('ronda');
            $table->unsignedTinyInteger('posicion');
            $table->foreignId('local_id')->nullable()->constrained('participantes');
            $table->foreignId('visita_id')->nullable()->constrained('participantes');
            $table->unsignedSmallInteger('puntos_local')->nullable();
            $table->unsignedSmallInteger('puntos_visita')->nullable();
            $table->unique(['torneo_id', 'ronda', 'posicion']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partidos');
        Schema::dropIfExists('participantes');
        Schema::dropIfExists('torneos');
    }
};
