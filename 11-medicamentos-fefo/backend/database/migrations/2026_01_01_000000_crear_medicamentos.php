<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Esquema en tercera forma normal.
    //
    // - Cada lote pertenece a un medicamento y tiene su propia fecha de vencimiento.
    // - Una dispensación puede salir de varios lotes: dispensacion_lote guarda cuánto salió
    //   de cada uno, así se puede rastrear un lote hasta la atención en que se entregó.
    // - bajas registra las unidades vencidas que se eliminan.
    // - Cada lote se recibe una sola vez: la entrada es el propio lote (recibido y recibido_en).
    //
    // Excepción justificada: lotes.disponible es un dato derivado (recibido menos lo
    // dispensado y dado de baja). Se guarda para descontarlo con un decremento condicionado
    // dentro de una transacción, de modo que dos entregas simultáneas no dejen un lote en negativo.
    public function up(): void
    {
        Schema::create('medicamentos', function (Blueprint $table): void {
            $table->id();
            $table->string('codigo', 20)->unique();
            $table->string('nombre', 80);
            $table->string('presentacion', 60);
            $table->unsignedInteger('stock_minimo');
        });

        Schema::create('lotes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('medicamento_id')->constrained('medicamentos');
            $table->string('numero', 30);
            $table->date('vence');
            $table->unsignedInteger('recibido');
            $table->unsignedInteger('disponible');
            $table->timestamp('recibido_en')->useCurrent();
            $table->unique(['medicamento_id', 'numero']);
            $table->index(['medicamento_id', 'vence']);
        });

        Schema::create('dispensaciones', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('medicamento_id')->constrained('medicamentos');
            $table->unsignedInteger('cantidad');
            $table->string('motivo', 80);
            $table->timestamp('creado_en');
        });

        Schema::create('dispensacion_lote', function (Blueprint $table): void {
            $table->foreignId('dispensacion_id')->constrained('dispensaciones');
            $table->foreignId('lote_id')->constrained('lotes');
            $table->unsignedInteger('cantidad');
            $table->primary(['dispensacion_id', 'lote_id']);
        });

        Schema::create('bajas', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('lote_id')->constrained('lotes');
            $table->unsignedInteger('cantidad');
            $table->timestamp('creado_en');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bajas');
        Schema::dropIfExists('dispensacion_lote');
        Schema::dropIfExists('dispensaciones');
        Schema::dropIfExists('lotes');
        Schema::dropIfExists('medicamentos');
    }
};
