<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Esquema en tercera forma normal.
    //
    // - Un trabajador pertenece a una empresa contratista.
    // - Un protocolo (ruido, sílice, altura...) define cada cuántos meses se repite el examen.
    // - exposiciones dice a qué protocolos está expuesto cada trabajador (relación N:M).
    // - Un examen solo puede registrarse para una exposición existente (llave foránea compuesta).
    //
    // El vencimiento no se guarda: se calcula con la fecha del examen y la vigencia del protocolo,
    // así un cambio de vigencia se refleja de inmediato en todos los trabajadores.
    public function up(): void
    {
        Schema::create('empresas', function (Blueprint $table): void {
            $table->id();
            $table->string('rut', 12)->unique();
            $table->string('nombre', 80);
        });

        Schema::create('trabajadores', function (Blueprint $table): void {
            $table->id();
            $table->string('rut', 12)->unique();
            $table->string('nombre', 80);
            $table->string('cargo', 60);
            $table->foreignId('empresa_id')->constrained('empresas');
        });

        Schema::create('protocolos', function (Blueprint $table): void {
            $table->id();
            $table->string('codigo', 20)->unique();
            $table->string('nombre', 80);
            $table->unsignedTinyInteger('vigencia_meses');
        });

        Schema::create('exposiciones', function (Blueprint $table): void {
            $table->foreignId('trabajador_id')->constrained('trabajadores');
            $table->foreignId('protocolo_id')->constrained('protocolos');
            $table->primary(['trabajador_id', 'protocolo_id']);
        });

        Schema::create('examenes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('trabajador_id');
            $table->unsignedBigInteger('protocolo_id');
            $table->date('fecha');
            $table->string('resultado', 16);
            $table->foreign(['trabajador_id', 'protocolo_id'])
                ->references(['trabajador_id', 'protocolo_id'])->on('exposiciones');
            $table->index(['trabajador_id', 'protocolo_id', 'fecha']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('examenes');
        Schema::dropIfExists('exposiciones');
        Schema::dropIfExists('protocolos');
        Schema::dropIfExists('trabajadores');
        Schema::dropIfExists('empresas');
    }
};
