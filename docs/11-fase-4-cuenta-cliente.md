# 11 · Fase 4: cuenta del cliente

Fecha: 29 de noviembre de 2026.

## Qué se construyó

| Ruta | Qué hace |
|---|---|
| `/cuenta` | Resumen con pedidos, solicitudes personalizadas y accesos a todo lo de abajo |
| `/cuenta/perfil` | Nombre, teléfono, país y aceptación de novedades. Direcciones (hasta 10): agregar, editar, borrar con confirmación y elegir la predeterminada |
| `/cuenta/favoritos` | Piezas guardadas con el corazón de la ficha de producto |
| `/cuenta/resenas` | Piezas de pedidos entregados por reseñar (1 a 5 estrellas, título y comentario) y reseñas escritas con su estado |
| `/cuenta/devoluciones` | Pedir la devolución de piezas de un pedido entregado (eligiendo cantidades) y seguir su estado |
| `/cuenta/personalizados/[id]` | (Fase 5) ahora con el mismo menú de la cuenta |
| `/productos/[slug]` | Corazón de favoritos, promedio de estrellas y reseñas publicadas ("compra verificada", nombre abreviado) |
| `/checkout` | Con sesión: elegir una dirección guardada (o escribir otra) y teléfono ya completado |
| `/admin/resenas` | Publicar u ocultar reseñas (nada se publica solo) |
| `/admin/devoluciones` | Aprobar o rechazar, marcar recibida (con opción de devolver la pieza al stock) y marcar reembolsada |

## Base de datos (`supabase/migrations/20261129020000_cuenta_cliente.sql`)

- El cliente puede editar su nombre, teléfono, país y preferencias, pero no su correo, segmento ni marcas internas (trigger).
- `set_default_address`: una sola dirección predeterminada. Máximo 10 direcciones y largos validados.
- Favoritos solo de productos publicados.
- Reseñas: solo de un producto comprado en un pedido entregado, una por producto comprado, quedan pendientes y avisan al dueño. `product_reviews` muestra solo las aprobadas, sin correo ni datos privados.
- Devoluciones: `request_return` valida pedido propio y entregado, cantidades no mayores a lo comprado (descontando devoluciones anteriores) y una sola solicitud abierta por pedido. `resolve_return` sigue el orden pedida → aprobada → recibida → reembolsada (o rechazada con motivo). Al recibir puede devolver al stock con un movimiento de inventario "devolución". Reembolsar requiere el permiso de reembolsos. El cliente recibe avisos de cada cambio.
- Se retiraron las reglas que permitían crear devoluciones sin esas validaciones.

## Pruebas

| Prueba | Resultado |
|---|---|
| `supabase/tests/rls_y_reglas.sql` en base local | 120 de 120 (24 nuevas de la Fase 4) |
| Tipos, lint y compilación | Sin errores |
| Rutas nuevas sin sesión | Redirigen a ingresar |

## Pendiente

- ~~Aplicar en Supabase~~ Hecho el 29/11/2026: 120 de 120 pruebas en producción.
- Plazo máximo para pedir devoluciones: no se inventó; se define con el dueño.

## Plazo de devoluciones (2026-11-29)

Alvaro fijó el plazo en **7 días desde la entrega**. La regla está en la base (migración `20261129070000_plazo_devoluciones.sql`, función `private.return_window_days()`): `request_return` rechaza las solicitudes que llegan después del plazo. La entrega se toma del historial de estados del pedido. La página `/cuenta/devoluciones` muestra la fecha límite de cada pedido y oculta el formulario cuando el plazo ya venció. Para cambiar el plazo basta con redefinir esa función y la constante `RETURN_WINDOW_DAYS` de la página.
