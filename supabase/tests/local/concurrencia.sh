#!/usr/bin/env bash
# Prueba real de concurrencia: N compradores intentan reservar a la vez la última unidad.
# Solo en la base local. Se espera exactamente 1 reserva exitosa.
# Uso: concurrencia.sh [N] [reserva|pedido]  ("pedido" prueba el checkout completo con place_order)
set -e
N=${1:-25}
MODE=${2:-reserva}
P="psql -h /tmp -p 5499 -U postgres -d qk -qAt -v ON_ERROR_STOP=1"
$P <<SQL
delete from public.cart_items; delete from public.inventory_reservations;
insert into public.products (slug, name, category_id, status, is_demo)
values ('concurrencia', 'Pieza única de prueba', (select id from public.categories where slug='ceramicas'), 'published', true)
on conflict (slug) do nothing;
insert into public.product_variants (product_id, sku, price_cents, is_default)
select id, 'CONC-1', 1000, true from public.products where slug='concurrencia' on conflict (sku) do nothing;
update public.inventory set on_hand = 0, reserved = 0 where variant_id = (select id from public.product_variants where sku='CONC-1');
select 1 from private.apply_movement((select id from public.product_variants where sku='CONC-1'),
  (select id from public.inventory_locations where code='TIENDA'), 1, 'purchase', 'prueba');
create table if not exists public._carts_conc (cart_id uuid, token text);
truncate public._carts_conc;
update public.payment_methods_config set enabled = true where key = 'yape';
SQL
for i in $(seq 1 $N); do
  $P -c "insert into public._carts_conc select cart_id, cart_token from public.create_guest_cart()" >/dev/null
done
$P -c "select public.set_cart_item(cart_id, (select id from public.product_variants where sku='CONC-1'), 1, token) from public._carts_conc" >/dev/null
mapfile -t CARTS < <($P -c "select cart_id || ' ' || token from public._carts_conc")
OUT=$(mktemp -d)
for c in "${CARTS[@]}"; do
  set -- $c
  ( psql -h /tmp -p 5499 -U postgres -d qk -qAt -c "set role anon; $( [ "$MODE" = pedido ] && echo "select * from public.place_order('$1', '$2', 'c$RANDOM@qorikancha.invalid', 'Comprador Prueba', null, 'pickup', null, 'yape')" || echo "select public.reserve_cart('$1', '$2')" )" >/dev/null 2>"$OUT/$1.err" && echo ok > "$OUT/$1.ok" ) &
done
wait
OK=$(ls "$OUT"/*.ok 2>/dev/null | wc -l)
FAIL=$(grep -l "insufficient\|stock suficiente" "$OUT"/*.err 2>/dev/null | wc -l)
STATE=$($P -c "select on_hand || ' en mano, ' || reserved || ' reservada' from public.inventory where variant_id = (select id from public.product_variants where sku='CONC-1')")
echo "Modo: $MODE · Compradores simultáneos: $N · reservas exitosas: $OK · rechazadas por falta de stock: $FAIL · inventario: $STATE"
ORDERS=$($P -c "select count(*) from public.orders o join public.order_items oi on oi.order_id = o.id where oi.sku = 'CONC-1' and o.status = 'pending_payment'")
[ "$MODE" = pedido ] && echo "Pedidos creados: $ORDERS"
$P -c "drop table public._carts_conc"
[ "$OK" = "1" ] && [ "$FAIL" = "$((N-1))" ]
