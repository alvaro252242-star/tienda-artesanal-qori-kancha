# 10 · Fase 5 (parte 1): panel del dueño

Fecha: 28 de noviembre de 2026. Se adelantó a pedido del dueño, antes de la Fase 4.

## Qué se construyó (`/admin`)

| Sección | Qué hace |
|---|---|
| Resumen | Pagos por verificar, pedidos pagados por preparar, solicitudes personalizadas nuevas, ventas de las últimas 24 horas, productos publicados y borradores. Aviso si no hay ningún método de pago activo |
| Productos | Lista con estado. Crear (siempre nace como borrador con una variante), editar datos, precio, categoría, materiales, origen, cuidados, cantidad mínima |
| Ficha de producto | Fotos (subida al bucket `catalog`, texto alternativo, orden, borrar), variantes con opciones ("color: Rojo; talla: M"), precio y costo, stock por ubicación con historial de movimientos, atributos de la categoría, publicar / despublicar / archivar |
| Pedidos | Lista y detalle: productos, totales, contacto (con enlace a WhatsApp), cambio de estado, notas internas |
| Pagos por verificar | Aprobar o rechazar pagos informados. Al aprobar se descuenta el stock una sola vez |
| Categorías | Árbol con edición en línea, nueva categoría o subcategoría, archivar y restaurar |
| Personalizados | Solicitudes de "Crea tu artesanía" agrupadas (por atender, esperando al cliente, en taller, cerradas). Detalle con fotos de referencia (enlaces privados de 1 hora), cotizador por líneas con envío, anticipo, días y vigencia; propuestas de diseño con imágenes (marcadas si son IA); conversación, pedir información, notas internas, estados e historial |
| Pagos y entregas | Activar Yape, Plin y transferencia con sus instrucciones (no se activan sin instrucciones), opciones de entrega, datos de la tienda y modo prueba |

Todo pasa por las reglas de la base (RLS y `has_permission`): la web no salta ningún permiso. Un producto solo se publica cuando el dueño pulsa "Publicar".

## Cuenta del cliente: `/cuenta/personalizados/[id]`

Línea de tiempo del avance, cotización con "Aceptar" o "No por ahora", propuestas de diseño con "Aprobar" o "Pedir cambios", conversación con el taller y pago del anticipo y luego del saldo (Yape, Plin o transferencia con número de operación).

## Base de datos (`supabase/migrations/20261129000000_personalizados_pagos.sql`)

- `submit_custom_payment`: el cliente informa el pago de su pedido personalizado. **La base calcula el monto**: primero el anticipo pendiente, después el saldo. Un pago a la vez y número de operación único.
- Se retira `submit_manual_payment` del acceso público, porque aceptaba el monto que mandaba el navegador.
- Cuando el cliente escribe, el taller recibe aviso y, si se le había pedido información, la solicitud vuelve sola a "En revisión".
- El personal puede quitar imágenes de una propuesta mientras sigue en borrador.

## Movimiento y estética

Animaciones suaves y lentas, todas desactivadas si el sistema pide "reducir movimiento": aparición de secciones al hacer scroll, nichos que se elevan con luz cálida al pasar el cursor, íconos con vaivén lento, brillo que recorre los listones de madera, subrayado que crece en el menú y entrada suave de página. Cabecera fija con fondo difuminado.

## Pruebas

| Prueba | Resultado |
|---|---|
| Tipos, lint y compilación de Next.js | Sin errores; todas las rutas `/admin/*` compiladas |
| `/admin` sin sesión | Redirige a `/ingresar?siguiente=%2Fadmin` |
| `/admin` con usuario sin rol | "No tienes permiso" (comprobado por el dueño) |
| `/admin` con rol de dueño | Entra (comprobado por el dueño) |
| `supabase/tests/rls_y_reglas.sql` en base local | 85 de 85 (9 nuevas: monto de anticipo y saldo calculado por la base, pago duplicado, otro cliente no paga ni escribe, respuesta del cliente vuelve a revisión, aviso al dueño, pedido pagado no admite más pagos) |
| Aviso "Date.now() durante el prerender" en `/admin`, `/cuenta`, `/trabajo` | Corregido: la sesión siempre se lee en tiempo de petición |

## Qué debe probar el dueño en la web

1. Productos → Nuevo producto → llenar datos → Guardar (queda en borrador).
2. En la ficha: subir fotos, revisar la variante y su precio, registrar stock de entrada, Publicar.
3. Pagos y entregas: activar Yape o Plin con su número real en las instrucciones.
4. Comprar ese producto desde la tienda como invitado e informar un número de operación de prueba.
5. Pagos por verificar: aprobar el pago y comprobar que el stock baja.
6. Pegar en el SQL Editor de Supabase `fase5-1-aplicar.sql` y luego `fase5-2-pruebas.sql` (debe decir 85 de 85).
7. Con otra cuenta de cliente, enviar una solicitud en "Crea tu artesanía"; en Personalizados, cotizarla y enviarla; desde la cuenta del cliente, aceptarla e informar el anticipo; aprobarlo en Pagos por verificar.

## Pendiente de la Fase 5

Clientes, finanzas, trabajadores, edición masiva y CSV.
