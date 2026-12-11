<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Pruebas de la API de inventario. Ejecutar con:  composer test
 */
class InventarioTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Crea un producto y devuelve su identificador.
     */
    private function crearProducto(string $sku = 'PLA-NEGRO', string $nombre = 'Filamento PLA'): int
    {
        return $this->postJson('/api/productos', ['sku' => $sku, 'nombre' => $nombre])
            ->assertCreated()
            ->json('id');
    }

    public function test_crea_un_producto_con_sku_normalizado_y_stock_cero(): void
    {
        $this->postJson('/api/productos', ['sku' => '  pla-negro ', 'nombre' => 'Filamento PLA'])
            ->assertCreated()
            ->assertJson(['sku' => 'PLA-NEGRO', 'nombre' => 'Filamento PLA', 'stock' => 0]);
    }

    public function test_rechaza_sku_invalido_o_repetido(): void
    {
        $this->crearProducto('PLA-NEGRO');

        $this->postJson('/api/productos', ['sku' => 'pla-negro', 'nombre' => 'Otro'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.sku.0', 'El SKU ya existe.');
        $this->postJson('/api/productos', ['sku' => 'PLA NEGRO', 'nombre' => 'Otro'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('sku');
        $this->postJson('/api/productos', ['sku' => 'BOQ-04', 'nombre' => 'B'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nombre');
    }

    public function test_lista_los_productos_por_nombre(): void
    {
        $this->crearProducto('B-1', 'Boquilla');
        $this->crearProducto('A-1', 'Correa');
        $this->crearProducto('C-1', 'Adhesivo');

        $this->getJson('/api/productos')
            ->assertOk()
            ->assertJsonPath('*.nombre', ['Adhesivo', 'Boquilla', 'Correa']);
    }

    public function test_entradas_y_salidas_actualizan_stock_e_historial(): void
    {
        $id = $this->crearProducto();

        $this->postJson("/api/productos/{$id}/movimientos", ['tipo' => 'entrada', 'cantidad' => 10])
            ->assertCreated()
            ->assertJsonPath('stock', 10);
        $this->postJson("/api/productos/{$id}/movimientos", ['tipo' => 'salida', 'cantidad' => 4])
            ->assertCreated()
            ->assertJsonPath('stock', 6);

        $this->getJson("/api/productos/{$id}/movimientos")
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonPath('0.tipo', 'salida')
            ->assertJsonPath('1.tipo', 'entrada');
    }

    public function test_no_permite_salidas_mayores_al_stock(): void
    {
        $id = $this->crearProducto();
        $this->postJson("/api/productos/{$id}/movimientos", ['tipo' => 'entrada', 'cantidad' => 2]);

        $this->postJson("/api/productos/{$id}/movimientos", ['tipo' => 'salida', 'cantidad' => 3])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Stock insuficiente.');

        // La transacción se revierte: ni el stock ni el historial cambian.
        $this->assertDatabaseHas('productos', ['id' => $id, 'stock' => 2]);
        $this->assertDatabaseCount('movimientos', 1);
    }

    public function test_valida_tipo_y_cantidad_del_movimiento(): void
    {
        $id = $this->crearProducto();

        $this->postJson("/api/productos/{$id}/movimientos", ['tipo' => 'ajuste', 'cantidad' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['tipo', 'cantidad']);
    }

    public function test_responde_404_si_el_producto_no_existe(): void
    {
        $this->postJson('/api/productos/999/movimientos', ['tipo' => 'entrada', 'cantidad' => 1])
            ->assertNotFound();
        $this->getJson('/api/productos/999/movimientos')->assertNotFound();
    }
}
