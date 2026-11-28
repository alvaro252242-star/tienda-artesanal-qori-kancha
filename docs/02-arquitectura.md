# 02 · Arquitectura

## Principios

1. **Una sola base de datos, un solo inventario.** Tienda online, POS, panel del dueño y panel de trabajadores leen y escriben las mismas tablas. No hay copias de stock.
2. **La base de datos protege los datos, no solo la interfaz.** Toda tabla tiene RLS. Las operaciones críticas (reservar stock, confirmar venta, ingresar producción, cerrar caja) son funciones SQL transaccionales (`security definer`, con verificación de permisos dentro).
3. **Secretos solo en el servidor.** El navegador solo recibe `NEXT_PUBLIC_SUPABASE_URL` y la clave publicable. Las claves de servicio, pagos, correo e IA viven en variables de entorno del servidor (Vercel) o en secretos de Supabase.
4. **Integraciones por adaptadores.** Pagos, correo, IA de imágenes, transportistas y comprobantes electrónicos se definen como interfaces. Cada proveedor es una implementación intercambiable. Si no hay credenciales, el adaptador responde `no_configurado` y la interfaz lo muestra claramente; nunca simula éxito.
5. **Monolito modular, no desordenado.** Una sola app Next.js (más simple de desplegar en Vercel) dividida por dominios de negocio en `src/modules/*`. Cada módulo tiene sus consultas, acciones de servidor, validaciones y componentes.

## Vista general

```
                ┌──────────────────────── Next.js 16 (Vercel) ────────────────────────┐
 Navegador ───▶ │  (tienda)   (cuenta)   admin/   trabajo/   pos/                      │
                │      │          │         │         │        │                       │
                │      └──── Server Components / Server Actions / Route Handlers ────┐ │
                │                         src/modules/* (lógica de negocio)          │ │
                │                         src/lib/integrations/* (adaptadores)       │ │
                └────────────────────────────────────┬───────────────────────────────┘ │
                                                     │                                 │
          ┌──────────────────────────── Supabase ────┴──────────────┐      Webhooks firmados
          │ Postgres + RLS · funciones transaccionales · Auth       │ ◀──── (pagos, transportistas)
          │ Storage (originales / procesadas / CMS) · pg_cron · pgmq│
          └─────────────────────────────────────────────────────────┘
                     │ cola de trabajos (correos, IA, automatizaciones)
                     ▼
          Proveedores externos: Resend · pasarela de pagos · IA de imágenes · transportistas
```

## Interfaces y rutas

| Interfaz | Ruta | Quién entra | Prioridad de diseño |
|---|---|---|---|
| Tienda pública | `/` (grupo `(tienda)`) | Cualquiera | Elegancia, fotos grandes, SEO |
| Crea tu artesanía | `/crea-tu-artesania` | Clientes con cuenta | Formulario guiado por pasos, subida de fotos |
| Panel del cliente | `/cuenta` | Clientes con sesión | Claridad, pocos pasos |
| Panel del dueño | `/admin` | Rol `owner` (y `admin` si se crea) | Densidad de información, sidebar, búsqueda global |
| Panel de trabajadores | `/trabajo` | Rol `staff` con permisos | Rapidez, botones grandes, uso en celular o tablet |
| POS | `/pos` | Staff con permiso `pos.sell` | Pantalla completa, teclado y lector de códigos |

La protección es doble: `src/proxy.ts` (antes llamado *middleware* en Next.js) refresca la sesión y redirige a `/ingresar`; cada página y acción vuelve a verificar el permiso en el servidor; y RLS impide el acceso aunque alguien llame directamente a la API de Supabase.

## Roles y permisos

- **Roles base:** `owner`, `staff`, `customer`. Un usuario puede tener varios.
- **Permisos por módulo**, con formato `modulo.accion` (por ejemplo `inventory.adjust`, `orders.update_status`, `pos.discount`, `cms.publish`, `finance.view`).
- El dueño tiene todos los permisos de forma implícita.
- Un trabajador recibe solo los permisos que el dueño marque. `finance.*`, `users.*` y `settings.*` nunca se asignan por defecto.
- La función SQL `has_permission(perm text)` se usa en las políticas RLS y en las funciones transaccionales.

## Catálogo flexible y personalizaciones

- La tienda vende artesanías de muchos tipos. Las categorías son un árbol sin límite de niveles y los campos de cada producto salen de **atributos dinámicos** por categoría (ver `03-base-de-datos.md` y `07-ampliacion-multicategoria.md`).
- El formulario de producto del panel y los filtros de la tienda se generan desde esas definiciones: agregar un campo nuevo no requiere programar.
- "Crea tu artesanía" es un flujo propio (solicitud → cotización → propuesta → anticipo → producción → envío) que se une a pedidos, pagos, producción e inventario existentes.

## Inventario y concurrencia (prioritario)

- `inventory` guarda existencias por **variante × ubicación** (`on_hand`, `reserved`). Disponible = `on_hand − reserved`.
- Todo cambio pasa por funciones SQL que bloquean la fila (`SELECT … FOR UPDATE`) y escriben un `inventory_movements` en la misma transacción. Nunca se actualiza el stock con un `UPDATE` suelto desde la app.
- **Checkout online:** `reserve_stock(cart)` crea reservas con vencimiento (por ejemplo 15 minutos). Si dos personas compran la última unidad, solo una reserva tiene éxito; la otra recibe "ya no hay stock".
- **Pago confirmado** (webhook verificado): `confirm_order(order)` convierte reservas en salida definitiva.
- **Pago fallido o vencido:** `pg_cron` ejecuta `release_expired_reservations()` cada minuto.
- **POS:** `pos_checkout(...)` descuenta directamente con el mismo bloqueo, así una venta física actualiza al instante el stock online.

## Integraciones por adaptadores

```
src/lib/integrations/
  payments/   PaymentProvider    → manual (Yape, Plin, transferencia, efectivo), mercadopago (pendiente)
  email/      EmailProvider      → resend (se activa con RESEND_API_KEY), consola en desarrollo
  ai-images/  ImageAIProvider    → ninguno configurado; interfaz lista
  shipping/   ShippingCarrier    → manual; adaptadores futuros por transportista
  invoicing/  InvoiceProvider    → pendiente (comprobantes electrónicos SUNAT vía proveedor OSE/PSE)
  fx/         ExchangeRateSource → manual desde el panel; proveedor automático opcional
```

Cada adaptador expone `isConfigured()`. La interfaz muestra "Integración pendiente" en lugar de un botón que no hace nada.

## Trabajos en segundo plano

Correos, procesamiento de IA y automatizaciones se encolan en Postgres (`pgmq` o una tabla `jobs`) y se ejecutan con reintentos y registro. Así una caída de Resend o de la IA no rompe una venta.

## Estructura de carpetas

```
tienda-artesanal-diego/
├── docs/                        Documentación por fase
├── supabase/
│   ├── migrations/              Migraciones SQL versionadas (Fase 2)
│   ├── seed/                    Datos de demostración, separados de los reales
│   └── tests/                   Pruebas de RLS y funciones (pgTAP)
├── public/                      Recursos estáticos (logo, favicon)
├── src/
│   ├── app/
│   │   ├── (tienda)/            Inicio, catálogo, producto, carrito, checkout, páginas CMS
│   │   ├── (auth)/              Ingresar, registro, recuperar contraseña
│   │   ├── cuenta/              Panel del cliente
│   │   ├── admin/               Panel del dueño (dashboard + módulos)
│   │   ├── trabajo/             Panel de trabajadores
│   │   ├── pos/                 Punto de venta
│   │   └── api/                 Webhooks (pagos, transportistas) y endpoints internos
│   ├── components/
│   │   ├── ui/                  Botones, campos, tablas, diálogos (sistema de diseño)
│   │   └── layout/              Cabeceras, sidebars, pies
│   ├── modules/                 Lógica de negocio por dominio
│   │   ├── catalog/  inventory/  orders/  customers/  payments/  shipping/
│   │   ├── production/  pos/  finance/  staff/  cms/  notifications/
│   │   ├── custom-orders/       Solicitudes personalizadas, cotizaciones, propuestas
│   │   └── ai-images/  automations/  settings/
│   ├── lib/
│   │   ├── supabase/            Clientes de navegador, servidor y servicio (solo servidor)
│   │   ├── integrations/        Adaptadores externos (ver arriba)
│   │   ├── auth/                Sesión, roles y permisos
│   │   ├── env.ts               Validación de variables de entorno
│   │   └── utils/
│   └── proxy.ts                 Sesión y protección de rutas
├── .env.example                 Lista de variables (sin valores secretos)
└── package.json
```

## Decisiones técnicas

| Tema | Decisión | Motivo |
|---|---|---|
| Framework | Next.js 16.4 (App Router, Cache Components) | Pedido del dueño; despliegue directo en Vercel |
| Estilos | Tailwind CSS 4 con tokens propios en `globals.css` | Identidad consistente sin plantillas |
| Validación | Zod en servidor y cliente | Mismas reglas en formularios y acciones |
| Supabase en Next | `@supabase/ssr` | Sesión en cookies, compatible con Server Components |
| Búsqueda | `pg_trgm` + `unaccent` + búsqueda por SKU y código de barras | Miles de productos sin servicio externo |
| Importación | CSV/XLSX procesado por lotes en servidor con vista previa y validación | Carga masiva sin formularios lentos |
| Imágenes | Supabase Storage con buckets separados: `originals` (privado, inmutable), `processed`, `public-catalog`, `cms` | Regla de preservar originales |
| Montos | Enteros en céntimos + código de moneda | Sin errores de redondeo |
| Rate limiting | Tabla de contadores en Postgres al inicio; Vercel Firewall o Upstash si el tráfico lo requiere | Sin dependencia nueva al comienzo |
| Pruebas | Vitest (lógica), Playwright (flujos), pgTAP (RLS y funciones SQL) | Cubre las tres capas |
