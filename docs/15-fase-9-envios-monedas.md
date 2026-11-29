# Fase 9 · Envíos, monedas y pagos

## Envíos por peso (Panel → Pagos y entregas)

Cada opción de entrega tiene ahora:
- **Precio hasta 1 kg** y **cada kg adicional** (o fracción). Ejemplo: S/ 15 + S/ 10 por kilo adicional → un pedido de 2,4 kg paga S/ 35.
- **Gratis desde** un monto de compra (opcional).
- **Peso máximo** (opcional): si el pedido pesa más, la opción aparece deshabilitada en el checkout.
- **Plazo** (días mínimo y máximo) y **empresa** (Olva, Shalom, DHL…).
- Países con código de 2 letras (PE, US, ES…).

El peso sale del campo *peso* de cada opción de producto; si un producto no lo tiene, se usa el **peso por defecto** de la tienda (0,5 kg, editable). El precio lo calcula siempre la base (`shipping_quote` para mostrarlo y `place_order` para cobrarlo); el navegador nunca lo decide.

## Despacho con guía (Panel → Pedidos → pedido)

- Para pedidos pagados o en preparación con dirección, el botón **Registrar despacho** pide empresa, número de guía, enlace de seguimiento (https), bultos y peso real. El pedido pasa a *Enviado* y el cliente ve la empresa y el número de seguimiento en su página de pedido.
- Los recojos en tienda siguen con los botones de estado de siempre.

## Aduana (envíos internacionales)

- En pedidos con destino fuera de Perú aparece **Declaración de contenido para aduana**: proforma bilingüe con remitente, destinatario, cada producto (descripción, materiales, partida HS, cantidad, valor, peso), valor declarado y país de origen. Se imprime desde el navegador.
- Al despachar, la declaración queda guardada en el despacho tal como se envió.
- La **partida arancelaria (HS)** se pone en cada categoría (Panel → Categorías). Ej.: 6913.90 cerámica decorativa, 4202.22 bolsos, 6301/6304 textiles. Revísala con tu agente o courier.
- Los datos legales del remitente (razón social, RUC) se toman de la configuración de la tienda.

## Monedas

- Se cobra **siempre en soles**.
- En *Pagos y entregas* se fija el **tipo de cambio** (soles por 1 dólar). Si está vacío, la tienda no muestra dólares.
- Con tipo de cambio, el pie de página ofrece *Ver precios en S/ · US$*: los precios muestran un **aproximado** en dólares, marcado como referencial. El pedido guarda el tipo de cambio vigente al comprar.
- EUR queda preparado en la base (columnas de moneda), sin mostrarse.

## Pasarela de pagos (pendiente)

Sigue **pendiente hasta que exista una cuenta** (Mercado Pago u otra). No se simula: el checkout solo ofrece los métodos manuales que el dueño activa (Yape, Plin, transferencia) con verificación humana. Ya existen la tabla `payment_events` (idempotencia de webhooks) y el contrato `PaymentProvider` en `src/lib/integrations/types.ts`; al tener la cuenta se agregan el adaptador, el webhook firmado y la prueba de pago verificada por webhook.

## Base de datos (`20261129090000_envios_monedas.sql`)

- `shipping_options`: `price_per_kg_cents`, `free_over_cents`, `max_weight_g`, `eta_min_days`, `eta_max_days`, `carrier`.
- `store_settings`: `default_item_weight_g`, `usd_rate`, `usd_rate_updated_at`. `orders`: `shipping_weight_g`, `usd_rate`. `categories.hs_code`.
- `shipments` (uno por pedido, RLS: personal con `orders.view` o el cliente del pedido) y `register_shipment` (`shipping.manage`).
- `private.cart_totals`, `private.shipping_price`, `public.shipping_quote`, `private.order_customs`, `public.set_usd_rate` (`settings.manage`).
- `place_order` y `get_order_summary` se redefinen (mismo contrato) para cobrar por peso y mostrar el seguimiento.

## Pruebas

Sección 17 de `supabase/tests/rls_y_reglas.sql`: 20 pruebas nuevas (238 en total, todas pasan en local): tarifa por kilo, envío gratis, peso máximo, cotización protegida por token, permisos de despacho, enlace https, declaración de aduana con datos reales, un solo despacho por pedido, seguimiento visible solo para el comprador, tipo de cambio solo del dueño y con límites.
