# 09 · Fase 3: tienda pública

Fecha: 28 de noviembre de 2026.

## Qué se construyó

### Páginas

| Ruta | Qué hace |
|---|---|
| `/` | Portada con categorías leídas de la base y sección "Novedades" (solo aparece cuando hay productos publicados) |
| `/categorias/[slug]` | Categoría o subcategoría con sus subcategorías, productos, filtros por atributos dinámicos, orden y paginación |
| `/buscar` | Búsqueda sin tildes ni mayúsculas (por ejemplo "jarron" encuentra "Jarrón"). Sin texto lista todo el catálogo |
| `/productos/[slug]` | Ficha: fotos aprobadas, opciones (variantes), precio, disponibilidad en vivo, cantidad mínima, materiales, atributos, origen, cuidados, artesano y botón "Personalizar esta pieza" |
| `/carrito` | Carrito con cambio de cantidades, quitar productos y avisos (agotado, stock insuficiente, cantidad mínima) |
| `/checkout` | Compra como invitado o con cuenta: datos, entrega, método de pago y aceptación de condiciones |
| `/pedido/[numero]` | Seguimiento: estado, productos, totales, instrucciones de pago y formulario "Ya pagué" (número de operación) |
| `/seguimiento` | Buscar un pedido con número y código de seguimiento |
| `/crea-tu-artesania` | Formulario real de solicitud (requiere cuenta), con hasta 5 fotos o PDF que se suben a una carpeta privada |
| `/cuenta` | Ahora lista "Mis pedidos" y "Mis solicitudes personalizadas" |

Los filtros y el orden son un formulario normal: funcionan sin JavaScript y la URL se puede compartir.

### Base de datos (`supabase/migrations/20261128230000_tienda_checkout.sql`)

- `shipping_options`: opciones de entrega definidas por el dueño. Solo viene activo "Recojo en tienda" (gratis); no se inventó ninguna tarifa de envío.
- `search_products`, `category_filters`: catálogo público con filtros (O dentro de un atributo, Y entre atributos), incluye subcategorías y variantes.
- `get_cart`, `add_cart_item`: carrito de invitado por token (la cookie es httpOnly y la base solo guarda el hash).
- `place_order`: convierte el carrito en pedido en un solo paso. Valida datos, productos publicados, moneda y cantidad mínima, **calcula precios y total en la base**, reserva el stock (todo o nada), pasa la reserva al pedido por 48 horas y vacía el carrito. Devuelve un código de seguimiento de 16 caracteres una sola vez (se guarda solo su hash).
- `get_order_summary`: seguimiento sin notas internas ni costos. Lo ve el cliente con sesión, quien tiene el código o personal con permiso.
- `submit_order_payment`: el comprador informa su pago (Yape, Plin o transferencia) con número de operación. El monto lo pone la base. Queda "en verificación" hasta que alguien con `payments.verify` lo aprueba; recién ahí se descuenta el stock.
- Reservas: un pedido con pago en verificación no pierde su reserva. Un pedido sin pago informado en 48 horas se cancela solo y libera el stock (tarea programada cada 10 minutos).
- Límites: máximo 5 solicitudes "Crea tu artesanía" por cliente al día, y máximo 5 pedidos sin pagar por correo de invitado al día. Supabase limita además las peticiones por IP.

### Seguridad añadida en la web

- Cabeceras `Referrer-Policy`, `X-Content-Type-Options` y `X-Frame-Options`.
- Imágenes remotas solo desde el almacenamiento público del catálogo en Supabase.
- El código de seguimiento también queda en una cookie privada del navegador que hizo la compra.

## Pruebas

| Prueba | Resultado |
|---|---|
| `supabase/tests/rls_y_reglas.sql` | 76 de 76 en base local (48 de la Fase 2 + 28 nuevas) |
| `concurrencia.sh 30 pedido`: 30 invitados confirman a la vez la compra de la última unidad | 1 pedido creado, 29 rechazados por falta de stock |
| `concurrencia.sh 30` (solo reserva) | 1 reserva, 29 rechazadas |
| Lint, tipos y compilación de Next.js | Sin errores |
| Páginas sin base conectada | Muestran estados vacíos honestos ("Aún no hay productos publicados", "Tu carrito está vacío") sin errores |
| Ancho de celular (390 px) | Sin desplazamiento horizontal |
| Supabase (producción), 28/11/2026 | Migración aplicada y 76 de 76 pruebas |
| Asesor de seguridad de Supabase | Solo avisos esperados: las funciones públicas son exactamente las de la tienda y la compra como invitado (`search_products`, `category_filters`, `get_cart`, `add_cart_item`, `place_order`, `get_order_summary`, `submit_order_payment` y las del carrito de la Fase 2); cada una valida token, código o permisos por dentro |

Las pruebas nuevas cubren: búsqueda sin tildes, filtros, borradores ocultos, token falso, método de pago no habilitado, pedido de invitado con total de la base, reserva que pasa al pedido, segundo comprador rechazado, seguimiento con y sin código, pago informado con monto de la base, pago duplicado, reserva protegida durante la verificación, venta que descuenta stock una sola vez, cancelación automática a las 48 horas y límite de solicitudes.

## Publicación

- Vercel: proyecto `qori-kancha` enlazado a GitHub (`alvaro252242-star/tienda-artesanal-qori-kancha`, rama `main`). Cada push publica.
- Dirección: https://qori-kancha.vercel.app
- Variables cargadas en Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (públicas por diseño, RLS protege los datos) y `NEXT_PUBLIC_SITE_URL`.

## Pendiente del dueño

1. ~~Aplicar la migración y correr las pruebas~~ Hecho el 28/11/2026 (76 de 76).
2. En Supabase → Authentication → URL Configuration: Site URL `https://qori-kancha.vercel.app` y Redirect URL `https://qori-kancha.vercel.app/auth/confirm`.
3. Registrarse en la web y pedir el rol de dueño (`select private.bootstrap_owner('correo');`).
4. Activar los métodos de pago con sus datos reales (número de Yape/Plin, cuenta bancaria). Hasta entonces el checkout muestra "Las compras en línea se activan muy pronto". El panel para hacerlo es de la Fase 5; mientras tanto se puede hacer con SQL.
5. Cargar productos reales (panel en Fase 5).

## Limitaciones conocidas

- La compra completa en la web con un producto real se prueba cuando exista el primer producto publicado y un método de pago activo. Hoy está probada en la base (pruebas 8.x) y por compilación de la web; el entorno de desarrollo no tiene red hacia Supabase.
- Subir la captura del comprobante desde la web queda para la Fase 4 (con cuenta). Hoy se informa el número de operación, que es lo que se verifica.
- Los costos de envío a domicilio y por país se configuran en la Fase 9.
- Correos de confirmación de pedido: Fase 10 (Resend).
