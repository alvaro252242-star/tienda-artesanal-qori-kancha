# 13 · Fase 7 · Inventario avanzado, producción y punto de venta

## Parte 1 · Inventario avanzado (hecha)

Migración `20261129040000_inventario_avanzado.sql`, aplicada vía MCP el 2026-11-29.

- **Existencias** (`/admin/inventario`, permiso `inventory.view`): una fila por producto u opción y una columna por ubicación, con las unidades reservadas por pedidos y lo disponible en total. Los productos con stock bajo o agotados salen primero, y hay un filtro "Solo stock bajo". El buscador acepta nombre, SKU o código de barras. Un lector USB o Bluetooth funciona como teclado. En Chrome para Android también se puede escanear con la cámara (BarcodeDetector); en los navegadores que no lo soportan el botón no aparece.
- **Transferencias** entre ubicaciones (`inventory.transfer`): se identifica el producto por su SKU o código y se mueve en una sola operación con dos movimientos.
- **Movimientos** (`/admin/inventario/movimientos`): con `inventory.history` se ven todos, sin ese permiso solo los propios. Se pueden filtrar por tipo.
- **Conteos físicos** (`/admin/inventario/conteos`, permiso `inventory.count`): se abre un conteo por ubicación (solo uno abierto a la vez) y se anota lo contado, a mano o escaneando (cada lectura suma 1). El avance se puede guardar y seguir después. Aplicar el conteo requiere `inventory.adjust`: cada producto contado queda con esa cantidad y la diferencia se registra como movimiento "Conteo". No se puede aplicar si lo contado es menor que lo reservado por pedidos.
- **Ubicaciones** (`/admin/inventario/ubicaciones`, permiso `settings.manage`): se crean tiendas, almacenes y talleres. En cada una se decide si su stock se vende en la web o en caja. Una ubicación que todavía tiene stock no se puede desactivar.

Funciones: `inventory_stock`, `find_variant_by_code`, `start_inventory_count`, `record_count_lines`, `apply_inventory_count` y `cancel_inventory_count`. Pruebas: sección 12 de `supabase/tests/rls_y_reglas.sql` (en local pasan 150 de 150).

## Parte 2 · Producción (siguiente)

## Parte 3 · Punto de venta con caja (siguiente)
