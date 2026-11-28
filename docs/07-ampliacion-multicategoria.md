# 07 · Ampliación: tienda multicategoría y "Crea tu artesanía"

Fecha: 28 de noviembre de 2026. Pedido del dueño: Qori Kancha no es una tienda solo de ropa, sino de artesanías de todo tipo, y los pedidos personalizados son prioritarios.

Nada de lo anterior se elimina. Estos cambios amplían la arquitectura, la base de datos y el plan de la Fase 1.

## Marca

- Título: **ARTESANÍAS QORI KANCHA**
- Subtítulo: **Arte, cultura y tradición hecha a mano.**
- La portada ya no usa una imagen de ropa como representación de la marca.

## Qué cambia en cada capa

### Arquitectura (`02-arquitectura.md`)

| Cambio | Detalle |
|---|---|
| Nuevo módulo `src/modules/custom-orders/` | Solicitudes, mensajes, cotizaciones, propuestas de diseño, transición de estados |
| Nuevo módulo `src/modules/catalog/attributes` | Atributos dinámicos por categoría, formularios generados a partir de las definiciones |
| Nuevas rutas | `/crea-tu-artesania` (tienda), `/categorias/[slug]`, `/cuenta/personalizados`, `/admin/personalizados`, `/trabajo/personalizados` |
| Nuevos permisos | `custom.view`, `custom.respond`, `custom.quote`, `custom.manage`, `catalog.attributes` |
| Notificaciones | Nueva solicitud, cliente respondió, cotización aceptada, anticipo recibido, propuesta aprobada o con cambios |

### Base de datos (`03-base-de-datos.md`)

| Cambio | Para qué |
|---|---|
| `categories` con subcategorías ilimitadas, icono, archivado seguro y `accepts_custom_requests` | Que el dueño cree, ordene y oculte categorías sin código |
| `attribute_definitions`, `category_attributes`, `product_attribute_values` | Campos diferentes por categoría (alto y acabado para cerámica, capacidad para mochilas, texto a grabar para recuerdos) |
| `products.product_type` (`stock`, `unique`, `made_to_order`, `custom_special`), `is_listed`, `min_order_qty` | Piezas únicas, producción en cantidad y productos especiales que no aparecen en el catálogo |
| `custom_requests`, `custom_request_attachments`, `custom_request_messages`, `custom_quotes`, `custom_quote_lines`, `design_proposals`, `design_proposal_images`, `custom_request_status_history` | Todo el flujo de personalización con historial de versiones |
| `orders.channel = custom`, `orders.custom_request_id`, `payments.kind` (`deposit`, `balance`, `full`) | Anticipos y saldo dentro del mismo sistema de pedidos y pagos |
| `production_orders.custom_request_id`, estado `quality_check`, `production_photos` | Producción personalizada con fotos del proceso y del producto terminado |
| Buckets privados `custom-requests` y `production` | Archivos de clientes protegidos con URLs firmadas |

Reglas que impone la base de datos:
- Una solicitud no cuenta como venta hasta que el cliente acepta la cotización y se verifica el anticipo.
- Las unidades de una producción personalizada entran al inventario ya reservadas para ese pedido. El inventario sigue siendo uno solo.
- Cotizaciones y propuestas nunca se sobrescriben: cada cambio crea una versión nueva.
- Las imágenes de propuestas generadas con IA llevan la marca `is_ai_representation` y se muestran como "Representación ilustrativa".

### Tienda pública

- Portada con las ocho categorías iniciales como accesos visuales, una composición de artesanías diversas y la sección destacada **"Artesanías personalizadas"** con su botón.
- Página **"Crea tu artesanía"**. En esta etapa explica el proceso. El formulario se activa cuando existan las cuentas de cliente (Fase 3), porque la respuesta llega a la cuenta del cliente.
- Página por categoría con sus subcategorías. Los productos aparecen al conectar la base de datos.
- Filtros del catálogo generados a partir de los atributos marcados como filtrables.

### Panel del cliente

- **"Mis pedidos personalizados"**: solicitudes, mensajes, cotizaciones (aceptar o rechazar), propuestas de diseño (aprobar, pedir cambios, rechazar, comentar), estado de producción, fotos del proceso, pagos y anticipos, saldo pendiente y entrega.

### Panel del dueño y de trabajadores

- **Personalizaciones**: bandeja de solicitudes nuevas, archivos adjuntos, mensajes y pedidos de aclaración, notas internas, cotizador (precio, tiempo, envío, anticipo), propuestas de diseño con versiones, aceptar o rechazar, registrar anticipo, confirmar y crear la orden de producción.
- **Categorías y atributos**: árbol de categorías con arrastrar para ordenar, y editor de atributos por categoría.
- Los trabajadores ven y responden personalizaciones solo con los permisos `custom.*` que el dueño les dé.

## Etapas de implementación

| Etapa | Contenido | Fase |
|---|---|---|
| A (hecha ahora) | Documentación actualizada, portada multicategoría, página por categoría, página "Crea tu artesanía" informativa, lista de categorías iniciales lista para cargarse en la base | 1 |
| B | Migraciones de categorías, atributos, personalizaciones y buckets, con RLS y pruebas | 2 |
| C | Formulario "Crea tu artesanía" funcional, subida de archivos protegida, catálogo con filtros por atributos | 3 |
| D | "Mis pedidos personalizados" en el panel del cliente | 4 |
| E | Bandeja de personalizaciones, cotizador y propuestas en el panel del dueño; editor de categorías y atributos | 5 |
| F | Acceso por permisos en el panel de trabajadores | 6 |
| G | Orden de producción personalizada, fotos de proceso, anticipos y saldo integrados con pagos | 7 y 9 |
