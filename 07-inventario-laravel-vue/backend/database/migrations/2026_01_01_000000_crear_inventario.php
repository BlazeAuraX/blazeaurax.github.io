<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('productos', function (Blueprint $table): void {
            $table->id();
            $table->string('sku', 24)->unique();
            $table->string('nombre', 80);
            $table->unsignedInteger('stock')->default(0);
        });

        Schema::create('movimientos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('producto_id')->constrained('productos');
            $table->string('tipo', 7);
            $table->unsignedInteger('cantidad');
            $table->timestamp('creado_en');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('movimientos');
        Schema::dropIfExists('productos');
    }
};
