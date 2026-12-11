<?php

namespace App\Http\Controllers;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * API de inventario: productos, movimientos de stock e historial.
 *
 * El stock se guarda en la tabla productos para leerlo rápido, y cada cambio queda
 * registrado en movimientos. Ambos se actualizan dentro de una misma transacción.
 */
class InventarioController
{
    /**
     * Lista los productos ordenados por nombre.
     *
     * @return JsonResponse Arreglo de productos (200).
     */
    public function listar(): JsonResponse
    {
        return response()->json(DB::table('productos')->orderBy('nombre')->orderBy('id')->get());
    }

    /**
     * Crea un producto con stock 0. El SKU se guarda en mayúsculas y sin espacios.
     *
     * @param  Request  $request  Cuerpo con sku y nombre.
     * @return JsonResponse Producto creado (201).
     *
     * @throws ValidationException Si los datos no son válidos o el SKU ya existe (422).
     */
    public function crear(Request $request): JsonResponse
    {
        $sku = $request->input('sku');
        if (is_string($sku)) {
            $request->merge(['sku' => strtoupper(trim($sku))]);
        }
        $campos = $request->validate([
            'sku' => ['required', 'string', 'max:24', 'regex:/\A[A-Z0-9][A-Z0-9_-]*\z/'],
            'nombre' => ['required', 'string', 'min:2', 'max:80'],
        ]);
        try {
            $id = DB::table('productos')->insertGetId($campos);
        } catch (UniqueConstraintViolationException $error) {
            throw ValidationException::withMessages(['sku' => 'El SKU ya existe.']);
        }
        return response()->json(DB::table('productos')->find($id), 201);
    }

    /**
     * Registra una entrada o salida de stock.
     *
     * La salida usa un decremento condicionado (stock >= cantidad) dentro de la
     * transacción, así dos salidas simultáneas no pueden dejar el stock en negativo.
     *
     * @param  Request  $request  Cuerpo con tipo (entrada o salida) y cantidad.
     * @param  string  $id  Identificador del producto.
     * @return JsonResponse Producto con el stock actualizado (201).
     *
     * @throws ValidationException Si el tipo o la cantidad no son válidos (422).
     * @throws HttpException 404 si el producto no existe y 409 si no hay stock suficiente.
     */
    public function mover(Request $request, string $id): JsonResponse
    {
        $campos = $request->validate([
            'tipo' => ['required', 'in:entrada,salida'],
            'cantidad' => ['required', 'integer', 'min:1', 'max:10000'],
        ]);
        $cantidad = (int) $campos['cantidad'];
        $producto = DB::transaction(function () use ($id, $campos, $cantidad) {
            $consulta = DB::table('productos')->where('id', $id);
            if ($campos['tipo'] === 'salida') {
                $cambio = (clone $consulta)->where('stock', '>=', $cantidad)->decrement('stock', $cantidad);
            } else {
                $cambio = $consulta->increment('stock', $cantidad);
            }
            if ($cambio === 0) {
                abort_unless($consulta->exists(), 404, 'Producto no encontrado.');
                abort(409, 'Stock insuficiente.');
            }
            DB::table('movimientos')->insert([
                'producto_id' => $id,
                'tipo' => $campos['tipo'],
                'cantidad' => $cantidad,
                'creado_en' => now('UTC')->toDateTimeString(),
            ]);
            return $consulta->first();
        });
        return response()->json($producto, 201);
    }

    /**
     * Devuelve los movimientos de un producto, del más reciente al más antiguo.
     *
     * @param  string  $id  Identificador del producto.
     * @return JsonResponse Arreglo de movimientos (200).
     *
     * @throws HttpException 404 si el producto no existe.
     */
    public function historial(string $id): JsonResponse
    {
        abort_unless(DB::table('productos')->where('id', $id)->exists(), 404, 'Producto no encontrado.');
        return response()->json(DB::table('movimientos')->where('producto_id', $id)->orderByDesc('id')->get());
    }
}
