# 13 · Fase 7 · Inventario avanzado, producción y punto de venta

## Parte 1 · Inventario avanzado (hecha)

Migración `20261129040000_inventario_avanzado.sql`, aplicada vía MCP el 2026-11-29.

- **Existencias** (`/admin/inventario`, permiso `inventory.view`): una fila por producto u opción y una columna por ubicación, con las unidades reservadas por pedidos y lo disponible en total. Los productos con stock bajo o agotados salen primero, y hay un filtro "Solo stock bajo". El buscador acepta nombre, SKU o código de barras. Un lector USB o Bluetooth funciona como teclado. En Chrome para Android también se puede escanear con la cámara (BarcodeDetector); en los navegadores que no lo soportan el botón no aparece.
- **Transferencias** entre ubicaciones (`inventory.transfer`): se identifica el producto por su SKU o código y se mueve en una sola operación con dos movimientos.
- **Movimientos** (`/admin/inventario/movimientos`): con `inventory.history` se ven todos, sin ese permiso solo los propios. Se pueden filtrar por tipo.
- **Conteos físicos** (`/admin/inventario/conteos`, permiso `inventory.count`): se abre un conteo por ubicación (solo uno abierto a la vez) y se anota lo contado, a mano o escaneando (cada lectura suma 1). El avance se puede guardar y seguir después. Aplicar el conteo requiere `inventory.adjust`: cada producto contado queda con esa cantidad y la diferencia se registra como movimiento "Conteo". No se puede aplicar si lo contado es menor que lo reservado por pedidos.
- **Ubicaciones** (`/admin/inventario/ubicaciones`, permiso `settings.manage`): se crean tiendas, almacenes y talleres. En cada una se decide si su stock se vende en la web o en caja. Una ubicación que todavía tiene stock no se puede desactivar.

Funciones: `inventory_stock`, `find_variant_by_code`, `start_inventory_count`, `record_count_lines`, `apply_inventory_count` y `cancel_inventory_count`. Pruebas: sección 12 de `supabase/tests/rls_y_reglas.sql` (en local pasan 150 de 150).

## Parte 2 · Producción artesanal (hecha)

Migraciones `20261129050000_produccion.sql`, `050100_nombres_del_equipo`, `050200_costo_de_produccion` y `050300_avances_para_el_cliente`, todas aplicadas vía MCP el 2026-11-29.

- **Órdenes de producción** (`/admin/produccion`, permiso `production.view`). Sirven para dos cosas:
  - Reponer un producto del catálogo, que se elige por SKU o escaneando. Se indica a qué ubicación entra al terminar.
  - Fabricar un pedido personalizado ya aprobado, con el anticipo verificado.

  Cada orden tiene cantidad, fecha objetivo, artesano a cargo y notas.
- **Estados**: planificada → en taller → control de calidad, con la opción de devolverla al taller. Cualquier orden se puede cancelar. Avanzar requiere `production.manage`.
- **Aprobación** (`production.approve`): se indica cuántas piezas pasaron el control. Si la orden repone un producto, esas piezas entran al stock como movimiento "Producción". Si es un pedido personalizado, la orden queda terminada.
- **Avances con fotos**: se guardan en el bucket privado `production` y se pueden tomar con la cámara del celular. En los pedidos personalizados el taller puede marcar "Mostrar al cliente". El cliente los ve en su pedido, en la sección "Así va tu pieza", y recibe un aviso. Las órdenes y las notas internas nunca le llegan.
- **El pedido personalizado avanza solo**: cuando la orden pasa al taller, la solicitud pasa a "en producción". Con el control de calidad pasa a "control de calidad", y al aprobar pasa a "terminado". El cliente recibe un aviso en cada cambio.
- **Costo de producción**: es un dato de finanzas. Se guarda en la tabla aparte `production_costs` y solo lo ve quien tiene `finance.view`. Para registrarlo hace falta `finance.manage`. La pantalla muestra también el costo por pieza.

Pruebas: sección 13. En local pasan 167 de 167.

## Parte 3 · Punto de venta con caja (hecha)

Migración `20261129060000_punto_de_venta.sql`, aplicada vía MCP el 2026-11-29.

- **Caja** (`/admin/caja`). Para vender hace falta `pos.sell`, y para abrir, cerrar o mover efectivo, `pos.cash`. Las pantallas tienen botones grandes, pensados para tablet. Se busca el producto o se escanea su código (lector o cámara) y se toca para agregarlo. Solo aparecen productos publicados, con el stock que hay en esa ubicación, y no se puede vender más de lo disponible.
- **Cobro**: los medios son los que estén activos para caja en "Pagos y entregas". El efectivo es el que viene activo de entrada. Al pagar en efectivo la pantalla sugiere montos y calcula el vuelto. Con tarjeta, Yape, Plin o transferencia el monto debe ser exacto y se puede anotar el código de operación. Los descuentos requieren `pos.discount`. Opcionalmente se escribe el correo del cliente para guardar la compra en su historial.
- **Mismo stock que la web**: la venta descuenta el inventario de la ubicación de la caja con el movimiento "Venta en tienda". Los precios salen siempre de la base de datos.
- **Finanzas**: la venta queda como pedido de canal POS, entregado, y su pago aprobado. Así cuenta en Finanzas igual que las ventas online. Solo el dueño puede marcar una "venta de prueba", que no cuenta.
- **Apertura y cierre**: solo una caja abierta por ubicación. Se puede registrar un ingreso o retiro de efectivo con su motivo. Al cerrar se compara el efectivo contado con el esperado (apertura + ventas en efectivo ± ingresos y retiros), y si hay diferencia la nota es obligatoria.
- **Anular una venta** (`pos.refund`): solo en la caja abierta. Devuelve el stock, registra la salida del dinero y marca la venta como reembolsada. Para ventas de días anteriores se usa Devoluciones.
- **Comprobante** imprimible (`/admin/caja/ticket/QK-…`). Es un comprobante interno, no una boleta electrónica de SUNAT. La facturación electrónica requiere un proveedor autorizado y queda para una fase posterior.

Pruebas: sección 14. En local pasan 189 de 189.

## Pendiente

- Boleta y factura electrónica SUNAT: requiere contratar un proveedor (OSE/PSE) y sus credenciales.
- Pagos con tarjeta integrados (pasarela o POS conectado) en la Fase 9. Por ahora "Tarjeta" significa el POS físico del banco, que se registra a mano.
