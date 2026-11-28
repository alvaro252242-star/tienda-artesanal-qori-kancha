# 03 · Propuesta de esquema de base de datos

Propuesta para revisar antes de la Fase 2. Las migraciones se crearán en `supabase/migrations/` y se aplicarán al proyecto Supabase solo después de la aprobación.

Convenciones: claves `uuid` (`gen_random_uuid()`), `created_at`/`updated_at` con zona horaria, montos en **céntimos** (`bigint`) con `currency char(3)`, borrado lógico (`archived_at`) en tablas de negocio, enums de Postgres para estados.

## 1. Identidad, roles y permisos

| Tabla | Columnas clave | Notas |
|---|---|---|
| `profiles` | `id` (= `auth.users.id`), `full_name`, `phone`, `document_type`, `document_number`, `locale`, `preferred_currency` | Se crea con trigger al registrarse |
| `roles` | `id`, `key` (`owner`, `staff`, `customer`), `name` | |
| `permissions` | `id`, `key` (`inventory.adjust`…), `module`, `description` | Catálogo fijo, sembrado por migración |
| `role_permissions` | `role_id`, `permission_id` | |
| `user_roles` | `user_id`, `role_id` | |
| `employees` | `id`, `profile_id`, `code`, `position`, `default_location_id`, `active`, `hired_at` | Datos laborales |
| `employee_permissions` | `employee_id`, `permission_id`, `granted_by`, `granted_at` | Permisos individuales que el dueño activa |

Función `has_permission(perm text) returns boolean` (estable, `security definer`): verdadero si el usuario es `owner` o tiene el permiso por rol o individualmente y su ficha de empleado está activa.

## 2. Catálogo

| Tabla | Columnas clave |
|---|---|
| `categories` | `id`, `parent_id`, `slug` único, `name`, `description`, `image_path`, `position`, `is_visible` |
| `collections` | `id`, `slug`, `name`, `description`, `hero_image_path`, `is_visible`, `starts_at`, `ends_at` |
| `collection_products` | `collection_id`, `product_id`, `position` |
| `products` | `id`, `slug`, `name`, `description`, `category_id`, `materials text[]`, `care_instructions`, `origin`, `artisan_id`, `production_days`, `is_made_to_order`, `is_customizable`, `status` (`draft`, `in_review`, `published`, `archived`), `featured`, `is_new_until`, `seo_title`, `seo_description`, `search_vector` |
| `product_variants` | `id`, `product_id`, `sku` único, `barcode` único, `option_values jsonb` (talla, color…), `price_cents`, `compare_at_cents`, `cost_cents`, `currency`, `weight_g`, `length_mm`, `width_mm`, `height_mm`, `hs_code`, `country_of_origin`, `min_stock`, `is_active` |
| `product_images` | `id`, `product_id`, `variant_id` nulo, `kind` (`original`, `processed`, `angle_360`), `storage_path`, `alt`, `position`, `width`, `height`, `approved_by`, `approved_at`, `is_ai_generated` |
| `product_media` | `id`, `product_id`, `kind` (`video`), `storage_path` o `url`, `position` |
| `artisans` | `id`, `name`, `community`, `story`, `photo_path`, `is_visible` | (tabla añadida para "historia de los artesanos") |

Todo producto tiene al menos una variante (los productos sin opciones tienen una variante por defecto). Precio y stock viven en la variante, así no se duplica.

Índices: `pg_trgm` sobre nombre y SKU, índice único sobre `barcode`, GIN sobre `search_vector`, índices por `category_id` y `status`.

## 3. Inventario

| Tabla | Columnas clave |
|---|---|
| `inventory_locations` | `id`, `code`, `name`, `kind` (`store`, `warehouse`, `workshop`), `sells_online bool`, `sells_pos bool`, `is_active` |
| `inventory` | `variant_id`, `location_id` (PK compuesta), `on_hand int ≥ 0`, `reserved int ≥ 0`, `CHECK (reserved ≤ on_hand)` |
| `inventory_reservations` | `id`, `variant_id`, `location_id`, `quantity`, `cart_id`/`order_id`, `expires_at`, `status` (`active`, `consumed`, `released`) |
| `inventory_movements` | `id`, `variant_id`, `location_id`, `quantity` (con signo), `type` (`purchase`, `production_in`, `sale_online`, `sale_pos`, `return`, `adjustment`, `transfer_out`, `transfer_in`, `count_correction`), `reference_type`, `reference_id`, `reason`, `performed_by`, `created_at` |
| `inventory_counts` / `inventory_count_lines` | Conteos físicos: esperado, contado, diferencia, quién aprobó |
| `inventory_transfers` / `inventory_transfer_lines` | Transferencias entre ubicaciones con estado |

`inventory_movements` es solo de inserción (sin `UPDATE` ni `DELETE`): es el historial auditable por trabajador.

Funciones transaccionales:
- `reserve_stock(cart_id)`: bloquea filas, valida disponible, crea reservas con vencimiento.
- `release_expired_reservations()`: programada con `pg_cron`.
- `confirm_order_inventory(order_id)`: consume reservas y registra salidas.
- `adjust_inventory(variant, location, qty, reason)`: requiere `inventory.adjust`.
- `transfer_inventory(...)`, `apply_inventory_count(count_id)`.
- Vista `inventory_alerts`: stock bajo (`disponible ≤ min_stock`) y agotados.

## 4. Producción artesanal

| Tabla | Columnas clave |
|---|---|
| `suppliers` | `id`, `name`, `ruc`, `contact`, `phone`, `email`, `notes` |
| `materials` | `id`, `name`, `unit`, `cost_cents`, `supplier_id`, `stock_qty`, `min_stock` |
| `production_orders` | `id`, `code`, `variant_id`, `planned_qty`, `produced_qty`, `batch_code`, `responsible_employee_id`, `status` (`pending`, `in_production`, `finished`, `approved`, `cancelled`), `started_at`, `finished_at`, `approved_by`, `estimated_cost_cents`, `target_location_id` |
| `production_items` | `id`, `production_order_id`, `material_id`, `quantity`, `unit_cost_cents` (materiales usados) |

`approve_production_order(id)`: requiere `production.approve`; ingresa las unidades al inventario con un movimiento `production_in`, una sola vez.

## 5. Clientes, carrito y pedidos

| Tabla | Columnas clave |
|---|---|
| `customers` | `id`, `profile_id` nulo (invitados), `email citext`, `full_name`, `phone`, `country`, `segment`, `accepts_marketing` |
| `addresses` | `id`, `customer_id`, `label`, `recipient`, `line1`, `line2`, `city`, `region`, `postal_code`, `country char(2)`, `phone`, `is_default` |
| `carts` | `id`, `customer_id` nulo, `session_token_hash`, `currency`, `expires_at` |
| `cart_items` | `id`, `cart_id`, `variant_id`, `quantity`, `customization jsonb` |
| `orders` | `id`, `number` legible, `customer_id`, `channel` (`online`, `pos`), `status` (`pending_payment`, `paid`, `preparing`, `shipped`, `in_transit`, `delivered`, `cancelled`, `refunded`), `currency`, `fx_rate`, `subtotal_cents`, `discount_cents`, `shipping_cents`, `tax_cents`, `total_cents`, `shipping_address jsonb` (copia inmutable), `billing jsonb`, `location_id`, `cash_register_id`, `created_by`, `guest_access_token_hash`, `internal_notes` |
| `order_items` | `id`, `order_id`, `variant_id`, `sku`, `name`, `unit_price_cents`, `quantity`, `discount_cents`, `customization jsonb` (copia de datos al momento de la venta) |
| `order_status_history` | `order_id`, `from_status`, `to_status`, `changed_by`, `note`, `created_at` |
| `returns` / `return_items` | Solicitud, motivo, estado (`requested`, `approved`, `received`, `refunded`, `rejected`), reingreso a inventario |
| `favorites` | `customer_id`, `product_id` |
| `reviews` | `id`, `product_id`, `customer_id`, `order_item_id` (obligatorio: compra válida), `rating 1–5`, `body`, `status` (`pending`, `approved`, `hidden`) |

Copias de nombre, precio y dirección en el pedido no son redundancia: son el registro legal de lo que se vendió.

## 6. Pagos

| Tabla | Columnas clave |
|---|---|
| `payment_methods_config` | `id`, `key` (`cash`, `yape`, `plin`, `card`, `transfer`, `mercadopago`), `enabled`, `is_test_mode`, `display_instructions`, `settings jsonb` (sin secretos) |
| `payments` | `id`, `order_id`, `provider`, `method`, `amount_cents`, `currency`, `status` (`pending`, `pending_verification`, `approved`, `rejected`, `refunded`), `is_test`, `provider_payment_id`, `fee_cents`, `evidence_path` (captura de Yape/Plin, solo referencia), `verified_by`, `verified_at` |
| `payment_events` | `id`, `payment_id`, `provider`, `event_type`, `payload jsonb`, `signature_valid`, `received_at`, `processed_at` (idempotencia por `provider_event_id` único) |

Nunca se guardan números de tarjeta: la pasarela tokeniza. Una captura de pantalla solo deja el pago en `pending_verification`; lo aprueba una persona con permiso `payments.verify`.

## 7. Envíos e internacional

| Tabla | Columnas clave |
|---|---|
| `shipping_zones` | `id`, `name`, `countries char(2)[]`, `regions text[]` |
| `shipping_rates` | `id`, `zone_id`, `carrier_id`, `name`, `min_weight_g`, `max_weight_g`, `price_cents`, `currency`, `eta_days_min`, `eta_days_max` (tarifas cargadas por el dueño, nunca inventadas) |
| `carriers` | `id`, `name`, `tracking_url_template`, `integration_key` nulo |
| `shipments` | `id`, `order_id`, `carrier_id`, `tracking_number`, `status`, `cost_cents`, `customs_info jsonb` (HS, valor declarado, contenido), `shipped_at`, `delivered_at` |
| `shipment_events` | `shipment_id`, `status`, `description`, `location`, `occurred_at`, `source` (`manual`, `carrier_api`) |
| `currencies` / `exchange_rates` | `PEN`, `USD`, `EUR` (preparada); tasa, fuente, fecha, quién la actualizó |

## 8. POS y caja

| Tabla | Columnas clave |
|---|---|
| `cash_registers` | `id`, `location_id`, `name`, `is_active` |
| `cash_sessions` | `id`, `cash_register_id`, `opened_by`, `opened_at`, `opening_cents`, `closed_by`, `closed_at`, `counted_cents`, `expected_cents`, `difference_cents` |
| `cash_movements` | `id`, `cash_session_id`, `type` (`sale`, `refund`, `income`, `expense`), `method`, `amount_cents`, `order_id`, `reason`, `performed_by` |

(Se añade `cash_sessions` a la lista pedida para manejar apertura y cierre de caja.)

## 9. Finanzas, descuentos

| Tabla | Columnas clave |
|---|---|
| `expenses` | `id`, `category`, `description`, `amount_cents`, `currency`, `incurred_on`, `supplier_id`, `receipt_path`, `recorded_by` |
| `discounts` | `id`, `name`, `type` (`percent`, `fixed`), `value`, `applies_to` (todo, categoría, producto, colección), `starts_at`, `ends_at`, `requires_permission` (para POS) |
| `coupons` | `id`, `code` único `citext`, `discount_id`, `usage_limit`, `used_count`, `per_customer_limit` |

Los reportes de ingresos y ganancia estimada se calculan con vistas a partir de `orders`, `order_items.cost`, `payments.fee_cents`, `shipments.cost_cents` y `expenses`, sin tablas de totales duplicados.

## 10. CMS

| Tabla | Columnas clave |
|---|---|
| `cms_pages` | `id`, `slug`, `title`, `template` (`home`, `info`, `landing`), `status` (`draft`, `pending_approval`, `scheduled`, `published`), `published_version_id`, `scheduled_at` |
| `cms_sections` | `id`, `page_id`, `block_type` (`hero`, `featured_products`, `collection_grid`, `story`, `artisans`, `faq`, `banner`, `rich_text`), `position`, `is_hidden`, `content jsonb` validado por esquema Zod del bloque |
| `cms_versions` | `id`, `page_id`, `snapshot jsonb`, `created_by`, `created_at`, `approved_by`, `note` |
| `cms_navigation` | Menú principal y pie: elementos ordenados con enlace |
| `faqs` | `id`, `question`, `answer`, `category`, `position`, `is_visible` |

Los bloques solo aceptan los campos que su plantilla define (longitudes máximas, proporciones de imagen), por eso editar un texto no rompe el diseño.

## 11. IA de imágenes y 360

| Tabla | Columnas clave |
|---|---|
| `ai_image_jobs` | `id`, `product_id`, `requested_by`, `provider`, `operations text[]` (quitar fondo, iluminación…), `preset` (`white`, `beige`, `studio`, `ambient`), `status` (`queued`, `processing`, `review`, `approved`, `rejected`, `failed`, `not_configured`), `error`, `cost_cents` |
| `ai_image_assets` | `id`, `job_id`, `source_image_id` (original), `storage_path` (bucket `processed`), `is_ai_generated`, `review_status`, `reviewed_by`, `reviewed_at` |
| `product_spins` | `id`, `product_id`, `frame_count`, `is_true_360` (solo si 24–36 fotos reales), `status` |
| `product_spin_frames` | `spin_id`, `image_id`, `position`, `is_ai_generated` |

## 12. Configuración, notificaciones, automatizaciones y auditoría

| Tabla | Columnas clave |
|---|---|
| `store_settings` | Fila única: nombre, logo, colores, contacto, monedas activas, países, horarios, redes, políticas |
| `notifications` | `id`, `recipient_id` o `audience` (`owner`, `staff`), `type`, `title`, `body`, `link`, `read_at`, `email_status` |
| `automations` | `id`, `key`, `enabled`, `config jsonb` |
| `jobs` | `id`, `type`, `payload`, `status`, `attempts`, `max_attempts`, `run_after`, `last_error` (cola con reintentos) |
| `audit_logs` | `id`, `actor_id`, `action`, `entity_type`, `entity_id`, `before jsonb`, `after jsonb`, `ip`, `created_at` (solo inserción, escrita por triggers) |

## Políticas RLS (resumen)

| Grupo | Lectura | Escritura |
|---|---|---|
| Catálogo publicado (`products` con `status = published`, variantes activas, imágenes aprobadas, categorías y colecciones visibles, CMS publicado) | Público (`anon`) | Solo `has_permission('catalog.*')` o `cms.*` |
| `inventory` | Disponibilidad pública mediante vista sin costos; detalle para `inventory.view` | Solo funciones transaccionales |
| Datos del cliente (`profiles`, `customers`, `addresses`, `orders`, `favorites`, `reviews` propias) | `auth.uid()` dueño de la fila, o staff con `orders.view` / `customers.view` | El propio cliente en sus datos; pedidos solo vía funciones |
| `payments`, `payment_events` | Cliente: solo estado de sus pagos. Staff con `payments.view` | Solo servidor (webhooks) y `payments.verify` |
| `expenses`, costos, vistas de finanzas | Solo `finance.view` (dueño por defecto) | `finance.manage` |
| `employees`, permisos, `store_settings` sensibles | Solo dueño | Solo dueño |
| `audit_logs`, `inventory_movements` | Dueño; staff solo sus propios movimientos | Solo triggers y funciones; nunca `UPDATE`/`DELETE` |

Los pedidos de invitados se consultan con número de pedido + token secreto (guardado como hash), mediante una función del servidor, no con acceso directo a la tabla.

## Storage

| Bucket | Acceso |
|---|---|
| `originals` | Privado. Staff con `catalog.upload` sube; nadie modifica ni borra (política sin `UPDATE`/`DELETE`) |
| `processed` | Privado hasta aprobación |
| `catalog` | Público de lectura; solo imágenes aprobadas se copian aquí |
| `cms` | Público de lectura; escritura con `cms.edit` |
| `receipts` | Privado (comprobantes, evidencias de pago) |

Validación de archivos: tipo real (no solo extensión), tamaño máximo, dimensiones mínimas.
