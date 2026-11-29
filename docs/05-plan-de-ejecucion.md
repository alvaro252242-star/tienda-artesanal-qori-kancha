# 05 · Plan de ejecución

Cada fase termina con: pruebas, corrección de errores, verificación de integración, documentación actualizada, commit en GitHub, lista de lo terminado y lo pendiente, y variables de entorno faltantes. No se avanza de fase sin revisión del dueño.

| Fase | Contenido | Entregable verificable | Depende de |
|---|---|---|---|
| **1** ✅ | Inspección, arquitectura, estructura, identidad visual, documentación; ampliación multicategoría y personalizados (`07-ampliacion-multicategoria.md`) | Esta carpeta `docs/`, esqueleto Next.js con sistema de diseño que compila | — |
| **2** ✅ | Migraciones: identidad, roles, permisos, catálogo con categorías jerárquicas y atributos dinámicos, personalizaciones, inventario, pedidos, pagos, auditoría. Auth (email + contraseña, recuperación), `proxy.ts`, `has_permission`, RLS, buckets de Storage. Datos de demostración en `supabase/seed/` separados | Pruebas pgTAP de RLS: cliente no ve datos ajenos; staff sin permiso no ve finanzas; dos reservas simultáneas de la última unidad → solo una gana | Aprobación del esquema, repo |
| **3** ✅ | Tienda pública: inicio, catálogo, filtros por atributos, búsqueda, formulario "Crea tu artesanía", ficha de producto, carrito, checkout con reservas, compra como invitado, seguimiento | Compra completa en modo prueba con pago manual | Fase 2 |
| **4** ✅ | Panel del cliente: "Mis pedidos personalizados", perfil, direcciones internacionales, pedidos con estados visuales, favoritos, devoluciones, reseñas tras compra válida | Pruebas de aislamiento entre clientes | Fase 3 |
| **5** 🔶 parte 1 | Panel del dueño: dashboard, personalizaciones (cotizador, propuestas de diseño), categorías y atributos, productos (edición masiva, CSV/Excel), pedidos, clientes, finanzas, trabajadores, configuración | Dashboard con datos reales de la base | Fase 2–3 |
| **6** ✅ | Panel de trabajadores con permisos individuales | Matriz de permisos probada | Fase 5 |
| **7** ✅ | Inventario avanzado (ubicaciones, conteos, transferencias, escáner), producción artesanal y personalizada con fotos de proceso, POS con caja | Venta en POS descuenta el mismo stock que ve la tienda online | Fase 5–6 |
| **8** ✅ | Editor de fotos IA (proveedores intercambiables, aprobación humana, original intacto) (`14-fase-8-editor-fotos-ia.md`; vista 360 retirada a pedido del dueño) | Flujo foto original → propuesta → aprobación → catálogo | Proveedor de IA |
| **9** 🔶 | Pagos (Mercado Pago u otra pasarela, webhooks firmados), envíos, monedas PEN/USD (EUR preparado), aduanas (`15-fase-9-envios-monedas.md`: envíos, aduana y monedas listos; pasarela pendiente de cuenta) | Pago de prueba verificado por webhook; nunca por captura | Cuenta de pasarela |
| **10** 🔶 | CMS por bloques con borradores, versiones, aprobación y programación; notificaciones; correos vía Resend; automatizaciones con reintentos; reportes | Cambio de banner sin romper el diseño; correo real enviado (`16-fase-10-contenido-avisos-reportes.md`: contenido, avisos y reportes listos; correos pendientes de Resend) | Resend, dominio |
| **11** 🔶 | Pruebas integrales (Playwright), auditoría de seguridad, rendimiento, backups, despliegue a producción en Vercel con dominio | Checklist de lanzamiento (`17-fase-11-lanzamiento.md`: seguridad, índices y pruebas listos; dominio pendiente de compra) | Todo lo anterior |

## Riesgos y cómo se manejan

| Riesgo | Mitigación |
|---|---|
| Sobreventa entre POS y tienda online | Funciones SQL con bloqueo de fila y reservas con vencimiento |
| Fotos IA que alteran el producto | Original inmutable, comparación lado a lado, aprobación humana obligatoria, marca `is_ai_generated` |
| Pagos falsos por captura | Estado `pending_verification` hasta revisión manual; webhooks firmados para pasarela |
| Carga de miles de productos | Importación CSV/XLSX por lotes con vista previa y validación por fila |
| Dependencia de un proveedor | Adaptadores intercambiables para pagos, IA, correo, envíos y comprobantes |
| Errores de permisos | RLS en todas las tablas + pruebas automáticas por rol |
