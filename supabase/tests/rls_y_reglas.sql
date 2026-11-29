-- Pruebas de seguridad (RLS) y reglas de negocio.
-- Se ejecuta como un solo bloque: al final lanza un error con los resultados para que
-- TODO se deshaga (no deja datos de prueba). Funciona en local y en Supabase.

create schema tests;
grant usage on schema tests to anon, authenticated;
create table tests.results (n serial, name text, passed boolean, detail text);
grant all on tests.results to anon, authenticated;
grant usage on sequence tests.results_n_seq to anon, authenticated;
create table tests.ids (key text primary key, id uuid, token text, note text);
grant all on tests.ids to anon, authenticated;

create function tests.id(k text) returns uuid language sql stable as $$ select id from tests.ids where key = k $$;
create function tests.login(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.id(k), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
create function tests.ok(p boolean, p_name text, p_detail text default null) returns void language sql as $$
  insert into tests.results (name, passed, detail) values (p_name, coalesce(p, false), p_detail)
$$;
create function tests.throws(p_sql text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    insert into tests.results (name, passed, detail) values (p_name, false, 'no lanzó error');
  exception when others then
    insert into tests.results (name, passed, detail) values (p_name, true, sqlerrm);
  end;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- Preparación (como administrador de la base) ------------------------------------------------
insert into tests.ids (key, id) values
  ('owner', gen_random_uuid()), ('staff', gen_random_uuid()), ('staff_inv', gen_random_uuid()),
  ('cli_a', gen_random_uuid()), ('cli_b', gen_random_uuid());
insert into auth.users (id, email, raw_user_meta_data)
select id, key || '.prueba@qorikancha.invalid', jsonb_build_object('full_name', 'Prueba ' || key) from tests.ids;

select private.bootstrap_owner('owner.prueba@qorikancha.invalid');
insert into public.user_roles (user_id, role_id)
select tests.id(k), (select id from public.roles where key = 'staff') from unnest(array['staff', 'staff_inv']) k;
insert into public.employees (profile_id, position) values (tests.id('staff'), 'Vendedor'), (tests.id('staff_inv'), 'Almacén');
insert into public.employee_permissions (employee_id, permission_id)
select e.id, p.id from public.employees e, public.permissions p
where e.profile_id = tests.id('staff_inv') and p.key in ('inventory.adjust', 'catalog.manage', 'custom.view');

-- 1. Alta de usuario -----------------------------------------------------------------------
select tests.ok((select count(*) = 5 from public.customers where profile_id in (select id from tests.ids)),
  'Cada usuario nuevo recibe perfil y ficha de cliente');

-- 2. Catálogo: el dueño crea y publica ---------------------------------------------------------
select tests.login('owner');
with x as (
  insert into public.products (slug, name, category_id, status, is_demo)
values ('prueba-jarron-unico', 'Jarrón de prueba', (select id from public.categories where slug = 'ceramicas'), 'draft', true) returning id
)
insert into tests.ids (key, id) select 'product', id from x;
with x as (
  insert into public.product_variants (product_id, sku, price_cents, is_default)
values (tests.id('product'), 'TEST-JARRON-1', 12000, true) returning id
)
insert into tests.ids (key, id) select 'variant', id from x;
insert into public.product_variant_costs (variant_id, cost_cents) values (tests.id('variant'), 5000);
with x as (
  insert into public.products (slug, name, category_id, is_demo)
values ('prueba-borrador', 'Borrador de prueba', (select id from public.categories where slug = 'ceramicas'), true) returning id
)
insert into tests.ids (key, id) select 'draft', id from x;
update public.products set status = 'published' where id = tests.id('product');
select public.register_inventory_movement(tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'),
  1, 'purchase', 'Ingreso de prueba');
select tests.ok((select on_hand = 1 from public.inventory where variant_id = tests.id('variant')), 'El dueño registra una entrada de stock');
select tests.ok((select count(*) = 1 from public.inventory_movements where variant_id = tests.id('variant')), 'La entrada queda en el historial de movimientos');
select tests.logout();
select tests.throws($$delete from public.inventory_movements where variant_id = tests.id('variant')$$,
  'Ni siquiera un administrador de la base puede borrar el historial');

-- 3. Público (anónimo) ------------------------------------------------------------------------
select tests.anon();
select tests.ok((select count(*) = 1 from public.products where id = tests.id('product')), 'Anónimo ve productos publicados');
select tests.ok((select count(*) = 0 from public.products where id = tests.id('draft')), 'Anónimo no ve borradores');
select tests.ok((select count(*) = 8 from public.categories where parent_id is null), 'Anónimo ve las 8 categorías iniciales');
select tests.ok((select count(*) = 0 from public.product_variant_costs), 'Anónimo no puede leer costos');
select tests.ok((select available = 1 from public.get_availability(array[tests.id('variant')])), 'Disponibilidad pública sin exponer costos');
select tests.ok((select count(*) = 0 from public.audit_logs), 'Anónimo no puede leer la auditoría');
select tests.throws('select public.my_permissions()', 'Anónimo no puede llamar funciones que exigen sesión');
select tests.logout();

-- 4. Trabajador sin permisos extra ----------------------------------------------------------------
select tests.login('staff');
select tests.ok((select count(*) = 2 from public.products where id in (tests.id('product'), tests.id('draft'))), 'Trabajador ve borradores (catalog.view base)');
select tests.ok((select count(*) = 0 from public.product_variant_costs), 'Trabajador sin finanzas no ve costos');
select tests.ok((select count(*) = 0 from public.audit_logs), 'Trabajador no ve la auditoría');
select tests.throws($$select public.register_inventory_movement(tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'), 5, 'purchase', 'x')$$,
  'Trabajador sin inventory.adjust no mueve stock');
select tests.throws($$insert into public.employee_permissions (employee_id, permission_id)
  select e.id, p.id from public.employees e, public.permissions p where e.profile_id = tests.id('staff') and p.key = 'finance.view'$$,
  'Trabajador no puede darse permisos a sí mismo');
select tests.throws($$select public.grant_role(tests.id('staff'), 'owner')$$, 'Nadie se asigna el rol de dueño desde la app');
select tests.ok(not ('finance.view' = any (public.my_permissions())), 'Finanzas nunca llegan por defecto a un trabajador');
select tests.logout();

-- 5. Trabajador con catálogo pero sin permiso de publicar -------------------------------------------
select tests.login('staff_inv');
select tests.throws($$update public.products set status = 'published' where id = tests.id('draft')$$,
  'Publicar requiere catalog.publish aunque tenga catalog.manage');
select tests.ok((select count(*) = 1 from public.product_variant_costs), 'Gestión de catálogo sí ve costos');
delete from public.inventory_movements where variant_id = tests.id('variant');
select tests.ok((select count(*) = 0 from public.inventory_movements), 'Sin inventory.history solo ve sus propios movimientos');
select tests.logout();
select tests.ok((select count(*) = 1 from public.inventory_movements where variant_id = tests.id('variant')), 'El intento de borrado no eliminó el historial');
select tests.login('staff_inv');
select tests.logout();

-- 6. Reservas: la última unidad ----------------------------------------------------------------
select tests.anon();
insert into tests.ids (key, id, token) select 'cart1', cart_id, cart_token from public.create_guest_cart();
insert into tests.ids (key, id, token) select 'cart2', cart_id, cart_token from public.create_guest_cart();
select public.set_cart_item(tests.id('cart1'), tests.id('variant'), 1, (select token from tests.ids where key = 'cart1'));
select public.set_cart_item(tests.id('cart2'), tests.id('variant'), 1, (select token from tests.ids where key = 'cart2'));
select public.reserve_cart(tests.id('cart1'), (select token from tests.ids where key = 'cart1'));
select tests.ok((select available = 0 from public.get_availability(array[tests.id('variant')])), 'La reserva descuenta la disponibilidad online');
select tests.throws($$select public.reserve_cart(tests.id('cart2'), (select token from tests.ids where key = 'cart2'))$$,
  'Un segundo comprador no puede reservar la última unidad');
select tests.throws($$select public.reserve_cart(tests.id('cart1'), 'token-falso')$$, 'Un token falso no opera el carrito');
select tests.ok((select count(*) = 0 from public.carts), 'Anónimo no lista carritos');
select tests.logout();
update public.inventory_reservations set expires_at = now() - interval '1 minute' where cart_id = tests.id('cart1');
select tests.ok((select private.release_expired_reservations() = 1), 'Las reservas vencidas se liberan');
select tests.ok((select reserved = 0 from public.inventory where variant_id = tests.id('variant')), 'Al liberar, el stock vuelve a estar disponible');

-- 7. Aislamiento entre clientes y pedidos personalizados -------------------------------------------
select tests.login('cli_a');
with x as (
  insert into public.custom_requests (customer_id, category_id, product_kind, description, quantity, personalization_text)
values ((select id from public.customers where profile_id = tests.id('cli_a')),
        (select id from public.categories where slug = 'ceramicas'), 'Jarrón con nombre',
        'Un jarrón mediano con el apellido de la familia pintado a mano.', 1, 'Familia Quispe') returning id
)
insert into tests.ids (key, id) select 'req', id from x;
select tests.throws($$insert into public.custom_requests (customer_id, product_kind, description, status)
  values ((select id from public.customers where profile_id = tests.id('cli_a')), 'Atajo', 'Intento de saltar estados', 'approved')$$,
  'El cliente no puede crear una solicitud ya aprobada');
select tests.throws($$insert into public.custom_requests (customer_id, product_kind, description)
  values ((select id from public.customers where profile_id = tests.id('cli_b')), 'Suplantación', 'Solicitud a nombre de otro cliente')$$,
  'El cliente no puede crear solicitudes a nombre de otro');
insert into public.addresses (customer_id, recipient, line1, city, country)
values ((select id from public.customers where profile_id = tests.id('cli_a')), 'Cliente A', 'Calle 1', 'Lima', 'PE');
select tests.logout();

select tests.login('cli_b');
select tests.ok((select count(*) = 0 from public.custom_requests), 'Cliente B no ve solicitudes de A');
select tests.ok((select count(*) = 0 from public.addresses), 'Cliente B no ve direcciones de A');
select tests.ok((select count(*) = 1 from public.customers), 'Cliente B solo ve su propia ficha');
select tests.logout();

select tests.ok((select count(*) >= 1 from public.notifications where recipient_id = tests.id('owner') and type = 'custom_request_new'),
  'El dueño recibe aviso de nueva solicitud');

select tests.login('staff_inv');
update public.custom_requests set status = 'approved' where id = tests.id('req');
select tests.logout();
select tests.ok((select status = 'received' from public.custom_requests where id = tests.id('req')), 'Un trabajador sin custom.manage no cambia la solicitud');
select tests.login('owner');
select tests.throws($$update public.custom_requests set status = 'approved' where id = tests.id('req')$$,
  'Ni el dueño salta estados con una edición directa');
select tests.logout();

select tests.login('owner');
select public.request_custom_info(tests.id('req'), '¿Qué tamaño prefieres?');
select tests.logout();
select tests.login('cli_a');
insert into public.custom_request_messages (request_id, body) values (tests.id('req'), 'Unos 30 cm de alto');
select tests.logout();
select tests.ok((select status = 'in_review' from public.custom_requests where id = tests.id('req')), 'Cuando el cliente responde, la solicitud vuelve a revisión');
select tests.ok((select count(*) >= 1 from public.notifications where recipient_id = tests.id('owner') and type = 'custom_customer_message'),
  'El dueño recibe aviso del mensaje del cliente');
select tests.login('cli_b');
select tests.throws($$insert into public.custom_request_messages (request_id, body) values (tests.id('req'), 'Intruso')$$, 'Otro cliente no escribe en la solicitud');
select tests.logout();

select tests.login('owner');
with x as (
  insert into public.custom_quotes (request_id, version, price_cents, shipping_cents, deposit_cents, production_days)
values (tests.id('req'), 1, 25000, 1500, 10000, 15) returning id
)
insert into tests.ids (key, id) select 'quote', id from x;
insert into public.custom_request_messages (request_id, body, is_internal) values (tests.id('req'), 'Nota interna: usar arcilla roja', true);
select public.send_custom_quote(tests.id('quote'));
select tests.ok((select status = 'quote_sent' from public.custom_requests where id = tests.id('req')), 'Enviar cotización cambia el estado');
select tests.logout();

select tests.login('cli_b');
select tests.throws($$select public.respond_custom_quote(tests.id('quote'), true)$$, 'Otro cliente no puede aceptar la cotización');
select tests.logout();

select tests.login('cli_a');
select tests.ok((select count(*) = 0 from public.custom_request_messages where is_internal), 'El cliente no ve notas internas');
select tests.ok((select count(*) = 1 from public.custom_quotes), 'El cliente ve la cotización enviada');
insert into tests.ids (key, id) select 'order', public.respond_custom_quote(tests.id('quote'), true);
select tests.ok((select status = 'awaiting_deposit' from public.custom_requests where id = tests.id('req')), 'Aceptar la cotización deja la solicitud esperando anticipo');
select tests.ok((select status = 'pending_payment' and total_cents = 26500 and deposit_required_cents = 10000 from public.orders where id = tests.id('order')),
  'Se crea el pedido, pero pendiente de pago (aún no es venta)');
update public.payment_methods_config set enabled = true where key = 'yape'; -- sin permiso: no cambia nada
select tests.logout();
update public.payment_methods_config set enabled = true where key = 'yape';
select tests.login('cli_a');
select tests.throws($$select public.submit_manual_payment(tests.id('order'), 'yape', 1, 'OP-1', null, 'deposit')$$,
  'El cliente ya no puede informar un pago con el monto que él elija');
insert into tests.ids (key, id) select 'pay', public.submit_custom_payment(tests.id('order'), 'yape', 'op123');
select tests.ok((select status = 'pending_verification' and amount_cents = 10000 and kind = 'deposit' and operation_code = 'OP123' from public.payments where id = tests.id('pay')),
  'El anticipo informado usa el monto de la base y queda pendiente de verificación');
select tests.throws($$select public.submit_custom_payment(tests.id('order'), 'yape', 'OP124')$$, 'No se informa otro pago mientras se verifica el anterior');
select tests.logout();
select tests.login('cli_b');
select tests.throws($$select public.submit_custom_payment(tests.id('order'), 'yape', 'OP125')$$, 'Otro cliente no puede informar pagos de este pedido');
select tests.logout();

select tests.login('staff_inv');
select tests.throws($$select public.verify_manual_payment(tests.id('pay'), true)$$, 'Sin payments.verify no se aprueban pagos');
select tests.logout();

select tests.login('owner');
select public.verify_manual_payment(tests.id('pay'), true);
select tests.ok((select status = 'approved' from public.custom_requests where id = tests.id('req')), 'Con el anticipo verificado la solicitud pasa a aprobada');
select tests.ok((select status = 'pending_payment' from public.orders where id = tests.id('order')), 'El pedido sigue pendiente hasta pagar el saldo');
select tests.ok((select count(*) = 3 from public.custom_request_status_history where request_id = tests.id('req') and to_status in ('quote_sent', 'awaiting_deposit', 'approved')),
  'El historial de estados registra cada cambio');
select public.change_custom_request_status(tests.id('req'), 'in_production', 'Inicio de producción');
select tests.throws($$select public.change_custom_request_status(tests.id('req'), 'delivered')$$, 'No se pueden saltar estados de producción');
select tests.logout();
select tests.login('cli_a');
insert into tests.ids (key, id) select 'pay2', public.submit_custom_payment(tests.id('order'), 'yape', 'OP200');
select tests.ok((select amount_cents = 16500 and kind = 'balance' from public.payments where id = tests.id('pay2')), 'El saldo informado es el total menos lo ya pagado');
select tests.logout();
select tests.login('owner');
select public.verify_manual_payment(tests.id('pay2'), true);
select tests.logout();
select tests.ok((select status = 'paid' from public.orders where id = tests.id('order')), 'Con el saldo verificado el pedido personalizado queda pagado');
select tests.login('cli_a');
select tests.throws($$select public.submit_custom_payment(tests.id('order'), 'yape', 'OP201')$$, 'Un pedido pagado no admite más pagos');
select tests.logout();

-- 8. Fase 3: tienda pública, checkout de invitado y pago manual ------------------------------------
update public.product_variants set option_values = '{"color": "Rojo"}' where id = tests.id('variant');
select tests.anon();
select tests.ok((select count(*) = 1 from public.search_products('jarrón') where id = tests.id('product')), 'Búsqueda encuentra productos publicados');
select tests.ok((select count(*) = 1 from public.search_products('JARRON prueba') where id = tests.id('product')), 'Búsqueda ignora tildes y mayúsculas');
select tests.ok((select count(*) = 0 from public.search_products('borrador')), 'Búsqueda no muestra borradores');
select tests.ok((select count(*) = 1 from public.search_products(null, 'ceramicas', '{"color": ["Rojo", "Azul"]}') where id = tests.id('product')),
  'Filtro por atributo encuentra el producto');
select tests.ok((select count(*) = 0 from public.search_products(null, 'ceramicas', '{"color": ["Azul"]}')), 'Filtro por atributo excluye lo que no coincide');
select tests.ok((select count(*) = 0 from public.search_products(null, 'mochilas') where id = tests.id('product')), 'Filtro por categoría excluye otras categorías');
insert into tests.ids (key, id, token) select 'cart3', cart_id, cart_token from public.create_guest_cart();
select public.add_cart_item(tests.id('cart3'), tests.id('variant'), 1, (select token from tests.ids where key = 'cart3'));
select tests.ok((select count(*) = 0 from public.get_cart(tests.id('cart3'), 'token-falso')), 'Un token falso no lee el carrito');
select tests.ok((select unit_price_cents = 12000 from public.get_cart(tests.id('cart3'), (select token from tests.ids where key = 'cart3'))),
  'El carrito muestra el precio de la base');
select tests.throws($$select * from public.place_order(tests.id('cart3'), (select token from tests.ids where key = 'cart3'),
  'invitado@qorikancha.invalid', 'Invitado Prueba', null, 'pickup', null, 'card')$$, 'No se puede pagar con un método no habilitado para la web');
insert into tests.ids (key, id, token, note)
select 'gorder', order_id, access_code, order_number from public.place_order(tests.id('cart3'), (select token from tests.ids where key = 'cart3'),
  'Invitado@QoriKancha.invalid', 'Invitado Prueba', '+51 999 888 777', 'pickup', null, 'yape', 'Recojo el sábado');
select tests.logout();
select tests.ok((select status = 'pending_payment' and total_cents = 12000 and channel = 'online' from public.orders where id = tests.id('gorder')),
  'El invitado crea un pedido pendiente de pago con el total calculado en la base');
select tests.ok((select reserved = 1 from public.inventory where variant_id = tests.id('variant')), 'El pedido reserva el stock');
select tests.ok((select count(*) = 0 from public.cart_items where cart_id = tests.id('cart3')), 'El carrito queda vacío tras el pedido');
select tests.ok((select count(*) = 1 from public.inventory_reservations where order_id = tests.id('gorder') and status = 'active' and cart_id is null),
  'La reserva pasa del carrito al pedido');
select tests.anon();
insert into tests.ids (key, id, token) select 'cart4', cart_id, cart_token from public.create_guest_cart();
select public.add_cart_item(tests.id('cart4'), tests.id('variant'), 1, (select token from tests.ids where key = 'cart4'));
select tests.throws($$select * from public.place_order(tests.id('cart4'), (select token from tests.ids where key = 'cart4'),
  'otro@qorikancha.invalid', 'Otro Invitado', null, 'pickup', null, 'yape')$$, 'Otro comprador no puede pedir la unidad ya reservada');
select tests.ok((select count(*) = 0 from public.orders), 'Anónimo no lista pedidos');
select tests.ok((select public.get_order_summary(note, 'CODIGOFALSO') is null from tests.ids where key = 'gorder'),
  'Sin el código correcto no se ve el pedido');
select tests.ok((select (public.get_order_summary(lower(note), lower(token)) ->> 'total_cents')::bigint = 12000
                 from tests.ids where key = 'gorder'), 'Con el código se ve el seguimiento');
select tests.throws($$select public.submit_order_payment(tests.id('gorder'), 'yape', 'OP-999', 'CODIGOFALSO')$$, 'Sin código no se informa un pago');
insert into tests.ids (key, id) select 'gpay', public.submit_order_payment(tests.id('gorder'), 'yape', 'op-777', (select token from tests.ids where key = 'gorder'));
select tests.throws($$select public.submit_order_payment(tests.id('gorder'), 'yape', 'OP-778', (select token from tests.ids where key = 'gorder'))$$,
  'No se informa dos veces el mismo pedido mientras se verifica');
select tests.throws($$select private.cancel_unpaid_orders()$$, 'Anónimo no ejecuta tareas internas');
select tests.logout();
select tests.login('cli_b');
select tests.ok((select public.get_order_summary(note) is null from tests.ids where key = 'gorder')
  and (select count(*) = 0 from public.orders), 'Otro cliente no ve el pedido del invitado');
select tests.logout();
select tests.ok((select status = 'pending_verification' and amount_cents = 12000 and operation_code = 'OP-777' from public.payments where id = tests.id('gpay')),
  'El pago informado usa el saldo de la base y queda pendiente');
update public.inventory_reservations set expires_at = now() - interval '1 minute' where order_id = tests.id('gorder');
select private.release_expired_reservations();
select tests.ok((select reserved = 1 from public.inventory where variant_id = tests.id('variant')), 'Con pago en verificación la reserva no se libera');
select tests.login('owner');
select public.verify_manual_payment(tests.id('gpay'), true);
select tests.logout();
select tests.ok((select status = 'paid' from public.orders where id = tests.id('gorder')), 'Al verificar el pago el pedido queda pagado');
select tests.ok((select on_hand = 0 and reserved = 0 from public.inventory where variant_id = tests.id('variant')), 'La venta descuenta el stock una sola vez');

select tests.login('owner');
select public.register_inventory_movement(tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'), 1, 'purchase', 'Reposición de prueba');
select tests.logout();
select tests.anon();
select public.set_cart_item(tests.id('cart4'), tests.id('variant'), 1, (select token from tests.ids where key = 'cart4'));
insert into tests.ids (key, id, token)
select 'gorder2', order_id, access_code from public.place_order(tests.id('cart4'), (select token from tests.ids where key = 'cart4'),
  'otro@qorikancha.invalid', 'Otro Invitado', null, 'pickup', null, 'yape');
select tests.logout();
update public.orders set created_at = now() - interval '49 hours' where id = tests.id('gorder2');
select private.cancel_unpaid_orders();
select tests.ok((select status = 'cancelled' from public.orders where id = tests.id('gorder2')), 'Pedido sin pago en 48 horas se cancela');
select tests.ok((select reserved = 0 from public.inventory where variant_id = tests.id('variant')), 'Al cancelar vuelve el stock');

select tests.login('cli_a');
insert into public.custom_requests (customer_id, product_kind, description)
select (select id from public.customers where profile_id = tests.id('cli_a')), 'Pedido ' || g, 'Descripción de prueba número ' || g
from generate_series(1, 4) g;
select tests.throws($$insert into public.custom_requests (customer_id, product_kind, description)
  values ((select id from public.customers where profile_id = tests.id('cli_a')), 'Sexto', 'Una solicitud de más en el mismo día')$$,
  'Máximo 5 solicitudes personalizadas por día');
select tests.logout();

-- 9. Fase 5: clientes y finanzas ------------------------------------------------------------------
-- Hasta aquí: pedido personalizado real (26500 cobrados en 2 pagos) y pedido de invitado en modo prueba (12000, no cuenta).
select tests.login('owner');
insert into public.expenses (category, description, amount_cents) values ('materiales', 'Arcilla y esmaltes', 5000);
select tests.ok((select revenue_cents = 26500 and payments_count = 2 from public.finance_summary(current_date - 1, current_date + 1) where currency = 'PEN'),
  'Finanzas: ingresos = pagos aprobados reales, sin los de modo prueba');
select tests.ok((select orders_count = 1 and sales_cents = 26500 and expenses_cents = 5000 from public.finance_summary(current_date - 1, current_date + 1) where currency = 'PEN'),
  'Finanzas: pedidos pagados y gastos del periodo');
select tests.ok((select sum(revenue_cents) = 26500 from public.finance_daily(current_date - 1, current_date + 1)), 'Finanzas: ingresos por día suman lo mismo');
select tests.ok((select count(*) >= 1 from public.finance_top_products(current_date - 1, current_date + 1)), 'Finanzas: productos más vendidos');
select tests.ok((select spent_cents = 26500 and paid_orders = 1 and custom_requests >= 1 from public.customer_overview('cliente a') where email like 'cli_a.%'
   union all select spent_cents = 26500 from public.customer_overview(null) where email like 'cli_a.%' limit 1),
  'Clientes: historial de compras y solicitudes');
select tests.ok((select is_registered = false and spent_cents = 0 and orders_count = 0 from public.customer_overview('invitado@') limit 1),
  'Clientes: los invitados aparecen, y sus compras de prueba no cuentan');
select tests.logout();
select tests.login('staff_inv');
select tests.throws($$select * from public.finance_summary(current_date, current_date)$$, 'Trabajador sin finance.view no ve finanzas');
select tests.throws($$select * from public.customer_overview()$$, 'Trabajador sin customers.view no lista clientes');
select tests.ok((select count(*) = 0 from public.expenses), 'Trabajador sin finanzas no ve gastos');
select tests.throws($$insert into public.expenses (category, description, amount_cents) values ('otros', 'Gasto falso', 100)$$, 'Trabajador sin finance.manage no registra gastos');
select tests.logout();
select tests.login('cli_a');
select tests.throws($$select * from public.finance_summary(current_date, current_date)$$, 'Un cliente no ve finanzas');
select tests.logout();

-- 10. Fase 4: cuenta del cliente ----------------------------------------------------------------
select tests.login('cli_a');
update public.customers set full_name = 'Ana Quispe', phone = '999111222' where profile_id = tests.id('cli_a');
select tests.ok((select full_name = 'Ana Quispe' from public.customers where profile_id = tests.id('cli_a')), 'El cliente edita su nombre y teléfono');
select tests.throws($$update public.customers set segment = 'VIP' where profile_id = tests.id('cli_a')$$, 'El cliente no cambia su segmento');
select tests.throws($$update public.customers set email = 'otro@x.invalid' where profile_id = tests.id('cli_a')$$, 'El cliente no cambia su correo de ficha');
with x as (
  insert into public.addresses (customer_id, recipient, line1, city, country)
  values ((select id from public.customers where profile_id = tests.id('cli_a')), 'Ana Quispe', 'Av. Sol 123', 'Cusco', 'PE') returning id
)
insert into tests.ids (key, id) select 'addr2', id from x;
select public.set_default_address(tests.id('addr2'));
select public.set_default_address((select id from public.addresses where line1 = 'Calle 1'));
select tests.ok((select count(*) = 1 from public.addresses where is_default), 'Solo una dirección predeterminada');
select tests.logout();
select tests.login('cli_b');
select tests.throws($$select public.set_default_address(tests.id('addr2'))$$, 'Otro cliente no toca direcciones ajenas');
select tests.throws($$insert into public.favorites (customer_id, product_id) values ((select id from public.customers where profile_id = tests.id('cli_b')), tests.id('draft'))$$,
  'No se marcan como favoritos productos no publicados');
insert into public.favorites (customer_id, product_id) values ((select id from public.customers where profile_id = tests.id('cli_b')), tests.id('product'));
select tests.ok((select count(*) = 1 from public.favorites), 'El cliente guarda un favorito');
select tests.logout();
select tests.login('cli_a');
select tests.ok((select count(*) = 0 from public.favorites), 'Los favoritos son privados');
-- Reseña y devolución: el pedido personalizado se entrega
select tests.logout();
select tests.login('owner');
select public.update_order_status(tests.id('order'), 'preparing', null);
select public.update_order_status(tests.id('order'), 'delivered', null);
select tests.logout();
select tests.login('cli_a');
select tests.throws($$insert into public.reviews (product_id, customer_id, order_item_id, rating, body)
  select tests.id('product'), (select id from public.customers where profile_id = tests.id('cli_a')), oi.id, 5, 'Hermoso'
  from public.order_items oi where oi.order_id = tests.id('order')$$, 'No se reseña un producto que no se compró');
insert into public.reviews (product_id, customer_id, order_item_id, rating, title, body)
select oi.product_id, (select id from public.customers where profile_id = tests.id('cli_a')), oi.id, 5, 'Precioso', 'Quedó tal como lo pedí'
from public.order_items oi where oi.order_id = tests.id('order');
select tests.ok((select count(*) = 1 from public.reviews), 'Reseña tras compra entregada');
select tests.throws($$insert into public.reviews (product_id, customer_id, order_item_id, rating)
  select oi.product_id, (select id from public.customers where profile_id = tests.id('cli_a')), oi.id, 4
  from public.order_items oi where oi.order_id = tests.id('order')$$, 'Una sola reseña por producto comprado');
update public.reviews set status = 'approved';
select tests.ok((select count(*) = 0 from public.reviews where status = 'approved'), 'El cliente no aprueba su propia reseña: queda pendiente');
select tests.throws($$select public.request_return(tests.id('order'), '[]', 'Llegó con una grieta')$$, 'Devolución sin productos se rechaza');
select tests.throws($$select public.request_return(tests.id('order'),
  (select jsonb_build_array(jsonb_build_object('order_item_id', id, 'quantity', 5)) from public.order_items where order_id = tests.id('order')), 'Llegó con una grieta')$$,
  'No se devuelve más de lo comprado');
insert into tests.ids (key, id) select 'ret', public.request_return(tests.id('order'),
  (select jsonb_build_array(jsonb_build_object('order_item_id', id, 'quantity', 1)) from public.order_items where order_id = tests.id('order')), 'Llegó con una grieta');
select tests.throws($$insert into public.returns (order_id, customer_id, reason)
  values (tests.id('order'), (select id from public.customers where profile_id = tests.id('cli_a')), 'Directo sin validar')$$, 'Las devoluciones solo se crean validadas');
select tests.throws($$select public.resolve_return(tests.id('ret'), 'approved')$$, 'El cliente no aprueba su devolución');
select tests.logout();
select tests.login('cli_b');
select tests.throws($$select public.request_return(tests.id('order'), '[]', 'Intento ajeno')$$, 'Otro cliente no pide devoluciones de pedidos ajenos');
select tests.ok((select count(*) = 0 from public.returns), 'Otro cliente no ve devoluciones ajenas');
select tests.logout();
select tests.login('owner');
update public.reviews set status = 'approved';
select tests.ok((select count(*) = 1 from public.notifications where recipient_id = tests.id('owner') and type = 'return_requested'), 'El dueño recibe aviso de devolución');
select public.resolve_return(tests.id('ret'), 'approved', 'Envíanos la pieza');
select tests.throws($$select public.resolve_return(tests.id('ret'), 'refunded')$$, 'No se reembolsa antes de recibir');
select public.resolve_return(tests.id('ret'), 'received', null, false);
select public.resolve_return(tests.id('ret'), 'refunded', 'Devuelto por Yape');
insert into tests.ids (key, id) select 'special', product_id from public.order_items where order_id = tests.id('order') limit 1;
update public.products set status = 'published' where id = tests.id('special');
select tests.ok((select status = 'refunded' from public.returns where id = tests.id('ret')), 'La devolución avanza aprobada → recibida → reembolsada');
select tests.logout();
select tests.anon();
select tests.ok((select count(*) = 1 and min(author) = 'Ana Q.' from public.product_reviews(tests.id('special'))),
  'Las reseñas aprobadas son públicas sin datos privados');
select tests.ok((select count(*) = 0 from public.reviews where status <> 'approved'), 'Anónimo no ve reseñas pendientes');
select tests.logout();
select tests.login('cli_a');
select tests.ok((select count(*) >= 1 from public.notifications where type like 'return_%'), 'El cliente recibe avisos de su devolución');
select tests.logout();

-- 11. Fase 6: trabajadores con permisos individuales ------------------------------------------------
select tests.login('staff');
select tests.throws($$select * from public.staff_directory()$$, 'Sin users.manage no se ve el equipo');
select tests.throws($$select public.staff_add('cli_b.prueba@qorikancha.invalid', 'x')$$, 'Sin users.manage no se dan de alta trabajadores');
select tests.logout();
select tests.login('owner');
select tests.throws($$select public.staff_add('nadie@qorikancha.invalid')$$, 'Solo se da de alta a quien ya tiene cuenta');
insert into tests.ids (key, id) select 'emp_b', public.staff_add('CLI_B.prueba@qorikancha.invalid', 'Tejedora');
select public.staff_set_permissions(tests.id('emp_b'), array['orders.view', 'orders.notes', 'finance.view']);
insert into tests.ids (key, id) select 'emp_inv', id from public.employees where profile_id = tests.id('staff_inv');
insert into tests.ids (key, id) select 'emp_owner', id from public.employees where profile_id = tests.id('owner');
select public.staff_set_permissions(tests.id('emp_inv'), array['inventory.adjust', 'catalog.manage', 'custom.view', 'users.manage']);
select tests.throws($$select public.staff_set_permissions(tests.id('emp_b'), array['no.existe'])$$, 'No se aceptan permisos inventados');
select tests.logout();
select tests.login('cli_b');
select tests.ok('staff' = any (public.my_roles()), 'El nuevo trabajador recibe el rol de trabajador');
select tests.ok(public.my_permissions() @> array['orders.notes', 'finance.view', 'catalog.view'],
  'El trabajador tiene sus permisos individuales más los básicos');
select tests.ok((select count(*) = 1 from public.notifications where type = 'staff_added'), 'El trabajador recibe aviso de su alta');
select tests.logout();
select tests.login('staff_inv');
select tests.ok((select count(*) >= 4 from public.staff_directory()), 'Un encargado con users.manage ve al equipo');
select public.staff_set_permissions(tests.id('emp_b'), array['orders.view', 'pos.sell']);
select tests.throws($$select public.staff_set_permissions(tests.id('emp_b'), array['finance.manage'])$$,
  'Un encargado no puede dar permisos sensibles');
select tests.throws($$select public.staff_set_permissions(tests.id('emp_inv'), array['inventory.adjust', 'pos.sell'])$$,
  'Un encargado no puede cambiar sus propios permisos');
select tests.throws($$select public.staff_set_permissions(tests.id('emp_owner'), array['pos.sell'])$$,
  'Un encargado no toca los permisos del dueño');
select tests.throws($$insert into public.employee_permissions (employee_id, permission_id)
  select tests.id('emp_b'), id from public.permissions where key = 'finance.manage'$$,
  'Ni por la API directa se asignan permisos sensibles');
delete from public.employee_permissions where employee_id = tests.id('emp_b');
select tests.ok((select count(*) = 3 from public.employee_permissions where employee_id = tests.id('emp_b')),
  'Por la API directa un encargado no borra permisos (solo con las funciones del panel)');
select tests.throws($$select public.staff_set_active(tests.id('emp_owner'), false)$$, 'Nadie desactiva al dueño');
select tests.throws($$select public.staff_set_active(tests.id('emp_inv'), false)$$, 'Un encargado no se desactiva a sí mismo');
select tests.throws($$update public.employees set position = 'x' where id = tests.id('emp_owner')$$, 'Un encargado no edita la ficha del dueño');
select public.staff_set_active(tests.id('emp_b'), false);
select tests.logout();
select tests.ok((select array_agg(p.key order by p.key) = array['finance.view', 'orders.view', 'pos.sell']
  from public.employee_permissions ep join public.permissions p on p.id = ep.permission_id where ep.employee_id = tests.id('emp_b')),
  'El encargado cambió solo lo no sensible y el permiso sensible del dueño se conservó');
select tests.login('cli_b');
select tests.ok(not ('staff' = any (public.my_roles())) and cardinality(public.my_permissions()) = 0,
  'Un trabajador desactivado pierde el acceso y todos sus permisos');
select tests.logout();
select tests.login('owner');
select public.staff_set_active(tests.id('emp_b'), true);
select tests.logout();
select tests.login('cli_b');
select tests.ok('pos.sell' = any (public.my_permissions()), 'Al reactivarlo recupera sus permisos guardados');
select tests.logout();

-- 12. Fase 7: inventario avanzado ----------------------------------------------------------------
select tests.login('staff');
select tests.ok((select count(*) >= 1 from public.inventory_stock(null, 'TEST-JARRON-1')), 'Con inventory.view se ven las existencias por ubicación');
select tests.ok((select sku = 'TEST-JARRON-1' from public.find_variant_by_code('test-jarron-1')), 'El lector encuentra el producto por su código');
select tests.throws($$select public.start_inventory_count((select id from public.inventory_locations where code = 'TIENDA'))$$,
  'Sin inventory.count no se inicia un conteo');
select tests.logout();
select tests.anon();
select tests.throws($$select * from public.inventory_stock()$$, 'Anónimo no ve existencias internas');
select tests.logout();
select tests.login('owner');
insert into public.inventory_locations (code, name, kind, sells_online, sells_pos) values ('TALLER-T', 'Taller de prueba', 'workshop', false, false);
select public.register_inventory_movement(tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'), 4, 'purchase', 'Compra de prueba');
select public.transfer_inventory(tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'),
  (select id from public.inventory_locations where code = 'TALLER-T'), 3, 'Al taller');
select tests.ok((select on_hand = 3 from public.inventory_stock((select id from public.inventory_locations where code = 'TALLER-T'), 'TEST-JARRON-1')),
  'La transferencia mueve el stock entre ubicaciones');
insert into tests.ids (key, id) select 'count', public.start_inventory_count((select id from public.inventory_locations where code = 'TALLER-T'), 'Prueba');
select tests.throws($$select public.start_inventory_count((select id from public.inventory_locations where code = 'TALLER-T'))$$,
  'Solo un conteo abierto por ubicación');
select public.record_count_lines(tests.id('count'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'counted', 1)));
select tests.ok((select expected = 3 and counted = 1 from public.inventory_count_lines where count_id = tests.id('count')),
  'El conteo guarda lo esperado y lo contado');
select tests.ok(public.apply_inventory_count(tests.id('count')) = 1, 'Aplicar el conteo corrige un producto');
select tests.ok((select on_hand = 1 from public.inventory i join public.inventory_locations l on l.id = i.location_id
  where l.code = 'TALLER-T' and i.variant_id = tests.id('variant')), 'El stock queda igual a lo contado');
select tests.ok((select count(*) = 1 from public.inventory_movements where reference_id = tests.id('count') and type = 'count_correction' and quantity = -2),
  'La corrección queda en el historial con la diferencia');
select tests.throws($$select public.record_count_lines(tests.id('count'), '[]'::jsonb)$$, 'Un conteo aplicado ya no se modifica');
select tests.logout();

-- 13. Fase 7: producción artesanal ----------------------------------------------------------------
select tests.login('staff');
select tests.throws($$select public.create_production_order('Jarrones', 2, tests.id('variant'), (select id from public.inventory_locations where code = 'TIENDA'))$$,
  'Sin production.manage no se crean órdenes de producción');
select tests.logout();
select tests.login('owner');
select public.staff_set_permissions(tests.id('emp_inv'), array['inventory.adjust', 'catalog.manage', 'custom.view', 'users.manage', 'production.view', 'production.manage']);
select tests.logout();
select tests.login('staff_inv');
insert into tests.ids (key, id) select 'prod', public.create_production_order('Jarrones de reposición', 2, tests.id('variant'),
  (select id from public.inventory_locations where code = 'TIENDA'));
insert into tests.ids (key, note) select 'stock_before', on_hand::text from public.inventory i join public.inventory_locations l on l.id = i.location_id
  where l.code = 'TIENDA' and i.variant_id = tests.id('variant');
select public.update_production_status(tests.id('prod'), 'in_progress', 'Torneado listo');
select tests.throws($$select public.update_production_status(tests.id('prod'), 'planned')$$, 'La producción no retrocede a planificada');
select public.update_production_status(tests.id('prod'), 'quality_check');
select tests.throws($$select public.add_production_update(tests.id('prod'), 'Foto', 'otra/carpeta/x.jpg')$$, 'Las fotos solo se guardan en la carpeta de su orden');
select tests.throws($$select public.add_production_update(tests.id('prod'), 'Hola', null, true)$$, 'Los avances de reposición no se comparten con clientes');
select tests.throws($$select public.approve_production(tests.id('prod'))$$, 'Sin production.approve no se ingresa la producción al stock');
select tests.logout();
select tests.login('owner');
select public.approve_production(tests.id('prod'));
select tests.ok((select status = 'done' and received_qty = 2 from public.production_orders where id = tests.id('prod')), 'Aprobar cierra la orden con lo recibido');
select tests.ok((select on_hand = (select note::int from tests.ids where key = 'stock_before') + 2 from public.inventory i
  join public.inventory_locations l on l.id = i.location_id where l.code = 'TIENDA' and i.variant_id = tests.id('variant')),
  'Lo producido entra al stock de la ubicación elegida');
select tests.ok((select count(*) = 1 from public.inventory_movements where reference_id = tests.id('prod') and type = 'production_in'),
  'El ingreso de producción queda en el historial');
select public.set_production_cost(tests.id('prod'), 8500);
select tests.logout();
select tests.login('staff_inv');
select tests.ok((select count(*) = 0 from public.production_costs), 'Quien ve producción no ve sus costos sin permiso de finanzas');
select tests.throws($$select public.set_production_cost(tests.id('prod'), 1)$$, 'Sin finance.manage no se registran costos de producción');
select tests.logout();
select tests.login('owner');
select tests.ok((select cost_cents = 8500 from public.production_costs where production_id = tests.id('prod')), 'El dueño registra el costo de producción');
insert into tests.ids (key, id) select 'prod_c', public.create_production_order('Pieza personalizada', 1, null, null, tests.id('req'));
select public.update_production_status(tests.id('prod_c'), 'in_progress');
select public.add_production_update(tests.id('prod_c'), 'Ya tiene forma: ahora va al horno', null, true);
select public.add_production_update(tests.id('prod_c'), 'Nota interna: revisar esmalte', null, false);
select public.update_production_status(tests.id('prod_c'), 'quality_check');
select tests.ok((select status = 'quality_check' from public.custom_requests where id = tests.id('req')),
  'El pedido personalizado avanza junto con su orden de producción');
select tests.logout();
select tests.login('cli_a');
select tests.ok((select count(*) = 1 and min(body) like 'Ya tiene forma%' from public.production_updates), 'El cliente ve solo los avances compartidos de su pieza');
select tests.ok((select count(*) = 0 from public.production_orders), 'El cliente no ve las órdenes internas del taller');
select tests.ok((select count(*) = 1 from public.custom_request_progress(tests.id('req'))), 'El cliente ve el avance compartido en su pedido');
select tests.logout();
select tests.login('cli_b');
select tests.ok((select count(*) = 0 from public.production_updates), 'Otro trabajador sin permisos de producción no ve avances');
select tests.throws($$select * from public.custom_request_progress(tests.id('req'))$$, 'Nadie más ve los avances de un pedido ajeno');
select tests.logout();

-- 14. Fase 7: punto de venta con caja ----------------------------------------------------------------
update public.payment_methods_config set enabled = true where key = 'card';
insert into tests.ids (key, id) select 'tienda', id from public.inventory_locations where code = 'TIENDA';
insert into tests.ids (key, note) select 'pos_stock', on_hand::text from public.inventory where variant_id = tests.id('variant') and location_id = tests.id('tienda');
select tests.login('cli_b');
select tests.throws($$select public.open_cash_session(tests.id('tienda'), 5000)$$, 'Vender no basta para abrir caja (requiere pos.cash)');
select tests.logout();
select tests.login('owner');
insert into tests.ids (key, id) select 'caja', public.open_cash_session(tests.id('tienda'), 5000);
select tests.throws($$select public.open_cash_session(tests.id('tienda'), 0)$$, 'Solo una caja abierta por ubicación');
select tests.logout();
select tests.login('staff');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"cash","amount_cents":12000}]')$$, 'Sin pos.sell no se vende en caja');
select tests.logout();
select tests.login('cli_b');
select tests.ok((select count(*) >= 1 from public.pos_catalog(tests.id('caja'), 'TEST-JARRON')), 'La caja muestra los productos con su stock');
insert into tests.ids (key, id, note) select 'venta', (r ->> 'order_id')::uuid, r ->> 'change_cents'
  from public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
    '[{"method":"cash","amount_cents":15000}]') r;
select tests.ok((select note = '3000' from tests.ids where key = 'venta'), 'La caja calcula el vuelto');
select tests.ok((select status = 'delivered' and total_cents = 12000 and channel = 'pos' from public.orders where id = tests.id('venta')),
  'La venta en caja queda entregada con el precio de la base');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"cash","amount_cents":12000}]', 1000)$$, 'Sin pos.discount no se aplican descuentos');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"card","amount_cents":13000}]')$$, 'Con tarjeta el monto debe ser exacto');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"cash","amount_cents":100}]')$$, 'No se cierra una venta sin cobrar todo');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 100000)),
  '[{"method":"cash","amount_cents":2000000000}]')$$, 'La caja no vende más de lo que hay en stock');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"mercadopago","amount_cents":12000}]')$$, 'Un medio de pago apagado no se acepta en caja');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"cash","amount_cents":12000}]', 0, null, null, true)$$, 'Solo el dueño registra ventas de prueba');
select tests.throws($$select public.pos_void_sale(tests.id('venta'), 'Error de cobro')$$, 'Sin pos.refund no se anulan ventas');
select tests.logout();
select tests.ok((select on_hand = (select note::int from tests.ids where key = 'pos_stock') - 1 from public.inventory
  where variant_id = tests.id('variant') and location_id = tests.id('tienda')), 'La venta en caja descuenta el mismo stock de la web',
  (select string_agg(on_hand || '/' || reserved, ',') from public.inventory where variant_id = tests.id('variant') and location_id = tests.id('tienda')) || ' antes ' || (select note from tests.ids where key = 'pos_stock'));
select tests.ok(private.cash_expected(tests.id('caja')) = 17000, 'El efectivo esperado suma la apertura y la venta (sin el vuelto)');
select tests.login('owner');
select tests.ok((select orders_count >= 1 from public.finance_summary(current_date - 1, current_date + 1) where currency = 'PEN'), 'La venta en caja cuenta en finanzas');
select public.pos_void_sale(tests.id('venta'), 'Cliente se arrepintió');
select tests.ok((select status = 'refunded' from public.orders where id = tests.id('venta')), 'La venta anulada queda como reembolsada');
select tests.throws($$select public.close_cash_session(tests.id('caja'), 4900)$$, 'Cerrar con diferencia exige explicar el motivo');
select tests.ok(public.close_cash_session(tests.id('caja'), 4900, 'Faltó sencillo') = -100, 'Cerrar la caja informa la diferencia');
select tests.throws($$select public.pos_sale(tests.id('caja'), jsonb_build_array(jsonb_build_object('variant_id', tests.id('variant'), 'quantity', 1)),
  '[{"method":"cash","amount_cents":12000}]')$$, 'Con la caja cerrada no se vende');
select tests.logout();
select tests.ok((select on_hand = (select note::int from tests.ids where key = 'pos_stock') from public.inventory
  where variant_id = tests.id('variant') and location_id = tests.id('tienda')), 'Al anular la venta el stock vuelve');
select tests.ok((select count(*) = 0 from public.cash_movements where session_id = tests.id('caja')) is false, 'Los movimientos de caja quedan registrados');

-- 15. Plazo de devoluciones (7 días desde la entrega) ------------------------------------------------
update public.order_status_history set created_at = now() - interval '8 days' where order_id = tests.id('order') and to_status = 'delivered';
select tests.login('cli_a');
select tests.throws($$select public.request_return(tests.id('order'),
  jsonb_build_array(jsonb_build_object('order_item_id', (select id from public.order_items where order_id = tests.id('order') limit 1), 'quantity', 1)),
  'Pasó más de una semana')$$, 'Después de 7 días de entregado ya no se pide devolución');
select tests.logout();

-- 16. Fase 8: editor de fotos con IA ----------------------------------------------------------------
insert into tests.ids (key, id) values ('foto_orig', gen_random_uuid()), ('foto_cat', gen_random_uuid());
insert into public.product_images (id, product_id, kind, storage_bucket, storage_path)
values (tests.id('foto_orig'), tests.id('product'), 'original', 'originals', 'products/' || tests.id('product') || '/orig.jpg');
insert into public.product_images (id, product_id, kind, storage_bucket, storage_path, approved_at)
values (tests.id('foto_cat'), tests.id('product'), 'catalog', 'catalog', 'products/' || tests.id('product') || '/real.jpg', now());
select tests.throws($$insert into public.product_images (product_id, kind, storage_bucket, storage_path, approved_at)
  values (tests.id('product'), 'original', 'originals', 'x/otra.jpg', now())$$, 'Una foto original no puede quedar aprobada para la tienda');
select tests.login('staff');
select tests.throws($$select public.create_ai_image_job(tests.id('foto_orig'), 'white_background', null, 'vercel-ai-gateway', 'google/gemini-2.5-flash-image')$$,
  'Sin ai_images.use no se usa el editor IA');
select tests.ok((select count(*) = 1 from public.product_images where id = tests.id('foto_orig')), 'El personal con catalog.view ve los originales');
select tests.logout();
select tests.login('owner');
select tests.throws($$select public.create_ai_image_job(tests.id('foto_cat'), 'white_background', null, 'vercel-ai-gateway', 'm')$$,
  'La IA solo parte de una foto original');
select tests.throws($$select public.create_ai_image_job(tests.id('foto_orig'), 'custom', 'x', 'vercel-ai-gateway', 'm')$$,
  'Una edición libre exige describir el cambio');
select tests.throws($$select public.create_ai_image_job(tests.id('foto_orig'), 'borrar_todo', null, 'vercel-ai-gateway', 'm')$$,
  'No se aceptan operaciones inventadas');
insert into tests.ids (key, id) select 'aijob', public.create_ai_image_job(tests.id('foto_orig'), 'white_background', null, 'vercel-ai-gateway', 'google/gemini-2.5-flash-image');
select tests.ok((select status = 'processing' and product_id = tests.id('product') from public.ai_image_jobs where id = tests.id('aijob')), 'El trabajo IA queda en proceso');
select tests.throws($$select public.create_ai_image_job(tests.id('foto_orig'), 'enhance', null, 'vercel-ai-gateway', 'm')$$,
  'No se edita dos veces a la vez la misma foto');
select tests.throws($$select public.finish_ai_image_job(tests.id('aijob'), 'products/otro/ai/x.png')$$, 'La propuesta debe quedar en la carpeta del trabajo');
select tests.throws($$select public.finish_ai_image_job(tests.id('aijob'), 'products/' || tests.id('product') || '/ai/' || tests.id('aijob') || '.png')$$,
  'La propuesta debe existir en el almacenamiento');
select tests.logout();
insert into storage.objects (bucket_id, name) values
  ('processed', 'products/' || tests.id('product') || '/ai/' || tests.id('aijob') || '.png'),
  ('catalog', 'products/' || tests.id('product') || '/ia-aprobada.png');
select tests.login('staff_inv');
select tests.throws($$select public.finish_ai_image_job(tests.id('aijob'), 'products/' || tests.id('product') || '/ai/' || tests.id('aijob') || '.png')$$,
  'Solo quien lanzó el trabajo lo cierra');
select tests.logout();
select tests.login('owner');
select public.finish_ai_image_job(tests.id('aijob'), 'products/' || tests.id('product') || '/ai/' || tests.id('aijob') || '.png');
select tests.ok((select status = 'ready' from public.ai_image_jobs where id = tests.id('aijob')), 'La propuesta queda lista para revisar');
select tests.ok((select count(*) = 0 from public.product_images where product_id = tests.id('product') and is_ai_generated),
  'Una propuesta IA no llega sola al catálogo');
select tests.logout();
select tests.anon();
select tests.ok((select count(*) = 0 from public.ai_image_jobs), 'El público no ve los trabajos IA');
select tests.ok((select count(*) = 0 from public.product_images where id = tests.id('foto_orig')), 'El público no ve las fotos originales');
select tests.logout();
select tests.login('cli_a');
select tests.ok((select count(*) = 0 from public.ai_image_jobs), 'Un cliente no ve los trabajos IA');
select tests.logout();
select tests.login('staff');
select tests.throws($$select public.review_ai_image_job(tests.id('aijob'), true, 'products/' || tests.id('product') || '/ia-aprobada.png')$$,
  'Sin catalog.manage no se aprueban fotos IA');
select tests.logout();
select tests.login('owner');
select tests.throws($$select public.review_ai_image_job(tests.id('aijob'), true, 'products/' || tests.id('product') || '/no-existe.png')$$,
  'Aprobar exige la copia en el catálogo');
insert into tests.ids (key, id) select 'foto_ia', public.review_ai_image_job(tests.id('aijob'), true, 'products/' || tests.id('product') || '/ia-aprobada.png', 'Jarrón fondo blanco');
select tests.ok((select is_ai_generated and approved_at is not null and kind = 'catalog' and source_image_id = tests.id('foto_orig')
  from public.product_images where id = tests.id('foto_ia')), 'La foto aprobada entra al catálogo marcada como IA y ligada a su original');
select tests.ok((select status = 'approved' and catalog_image_id = tests.id('foto_ia') and reviewed_by = tests.id('owner')
  from public.ai_image_jobs where id = tests.id('aijob')), 'El trabajo guarda quién aprobó');
select tests.throws($$select public.review_ai_image_job(tests.id('aijob'), false)$$, 'Una propuesta no se revisa dos veces');
select tests.throws($$update public.product_images set is_ai_generated = false where id = tests.id('foto_ia')$$, 'No se puede quitar la marca de IA');
select tests.throws($$update public.product_images set approved_at = now() where id = tests.id('foto_orig')$$, 'Un original no se aprueba para la tienda');
select tests.throws($$update public.product_images set storage_path = 'products/otra.png' where id = tests.id('foto_cat')$$, 'El archivo de una foto no se cambia');
select tests.ok((select storage_path like '%orig.jpg' from public.product_images where id = tests.id('foto_orig')), 'El original sigue intacto');
insert into tests.ids (key, id) select 'aijob2', public.create_ai_image_job(tests.id('foto_orig'), 'custom', 'Fondo de madera clara', 'vercel-ai-gateway', 'm');
select public.finish_ai_image_job(tests.id('aijob2'), null, 'El proveedor no respondió');
select tests.ok((select status = 'failed' and error is not null from public.ai_image_jobs where id = tests.id('aijob2')), 'Un error del proveedor queda registrado');
select tests.throws($$select public.review_ai_image_job(tests.id('aijob2'), true, 'products/' || tests.id('product') || '/ia-aprobada.png')$$,
  'Un trabajo fallido no se aprueba');
select tests.logout();
select tests.anon();
select tests.ok((select count(*) = 1 from public.product_images where id = tests.id('foto_ia')), 'El público ve la foto IA aprobada');
select tests.logout();

-- 17. Fase 9: envíos por peso, despachos con aduana y tipo de cambio --------------------------------------
insert into public.shipping_options (key, label, price_cents, price_per_kg_cents, max_weight_g, countries, enabled, eta_min_days, eta_max_days, position)
values ('courier_prueba', 'Courier de prueba', 1500, 1000, 3000, '{PE,US}', true, 3, 7, 9);
update public.product_variants set weight_g = 1200 where id = tests.id('variant');
update public.inventory set on_hand = on_hand + 10 where variant_id = tests.id('variant') and location_id = tests.id('tienda');
select tests.anon();
insert into tests.ids (key, id, token) select 'cart5', cart_id, cart_token from public.create_guest_cart();
select public.add_cart_item(tests.id('cart5'), tests.id('variant'), 2, (select token from tests.ids where key = 'cart5'));
select tests.ok((select price_cents = 3500 and weight_g = 2400 and available from public.shipping_quote(tests.id('cart5'), (select token from tests.ids where key = 'cart5'))
  where key = 'courier_prueba'), 'La tarifa suma la base y cada kilo adicional (2,4 kg → S/ 35)');
select tests.throws($$select * from public.shipping_quote(tests.id('cart5'), 'token-falso')$$, 'Sin el token no se cotiza el carrito de otro');
insert into tests.ids (key, id, token, note)
select 'sorder', order_id, access_code, order_number from public.place_order(tests.id('cart5'), (select token from tests.ids where key = 'cart5'),
  'envio@qorikancha.invalid', 'Cliente Envío', '+1 555 123 4567', 'courier_prueba',
  '{"recipient": "Jane Doe", "line1": "1 Main St", "city": "Austin", "region": "TX", "postal_code": "78701", "country": "us"}', 'yape');
insert into tests.ids (key, id, token) select 'cart6', cart_id, cart_token from public.create_guest_cart();
select public.add_cart_item(tests.id('cart6'), tests.id('variant'), 3, (select token from tests.ids where key = 'cart6'));
select tests.ok((select not available from public.shipping_quote(tests.id('cart6'), (select token from tests.ids where key = 'cart6'))
  where key = 'courier_prueba'), 'La cotización avisa cuando el pedido supera el peso máximo');
select tests.throws($$select * from public.place_order(tests.id('cart6'), (select token from tests.ids where key = 'cart6'),
  'envio2@qorikancha.invalid', 'Cliente Pesado', null, 'courier_prueba',
  '{"recipient": "Ana", "line1": "Av. Sol 1", "city": "Cusco", "country": "PE"}', 'yape')$$, 'No se acepta un pedido más pesado que el máximo de la opción');
select tests.logout();
select tests.ok((select shipping_cents = 3500 and total_cents = 27500 and shipping_weight_g = 2400 from public.orders where id = tests.id('sorder')),
  'El pedido cobra el envío calculado en la base');
update public.shipping_options set free_over_cents = 20000 where key = 'courier_prueba';
select tests.anon();
select tests.ok((select price_cents = 0 from public.shipping_quote(tests.id('cart6'), (select token from tests.ids where key = 'cart6'))
  where key = 'courier_prueba'), 'El envío es gratis desde el monto que fija el dueño');
select tests.ok((select count(*) = 0 from public.shipments), 'El público no ve despachos');
select tests.logout();
select tests.login('staff');
select tests.throws($$select public.register_shipment(tests.id('sorder'), 'DHL', '123')$$, 'Sin shipping.manage no se despacha');
select tests.throws($$select public.set_usd_rate(3.75)$$, 'Solo el dueño fija el tipo de cambio');
select tests.logout();
select tests.login('owner');
select tests.throws($$select public.register_shipment(tests.id('sorder'), 'DHL', '123')$$, 'Un pedido sin pagar no se despacha');
select tests.logout();
update public.orders set status = 'paid' where id = tests.id('sorder');
select tests.login('owner');
select tests.throws($$select public.register_shipment(tests.id('sorder'), 'DHL', '123', 'http://inseguro.test')$$, 'El enlace de seguimiento debe ser https');
select tests.throws($$select public.register_shipment(tests.id('sorder'), ' ')$$, 'El despacho exige la empresa de envío');
insert into tests.ids (key, id) select 'envio', public.register_shipment(tests.id('sorder'), 'DHL Express', 'JD0001', 'https://www.dhl.com/track?n=JD0001');
select tests.ok((select status = 'shipped' from public.orders where id = tests.id('sorder')), 'Al despachar el pedido queda enviado');
select tests.ok((select customs ->> 'origin_country' = 'PE' and jsonb_array_length(customs -> 'items') = 1
  and (customs -> 'items' -> 0 ->> 'weight_g')::int = 2400 and (customs ->> 'declared_value_cents')::bigint = 24000
  from public.shipments where id = tests.id('envio')), 'Un envío internacional guarda la declaración de aduana con datos reales');
select tests.throws($$select public.register_shipment(tests.id('sorder'), 'DHL', '999')$$, 'Un pedido no se despacha dos veces');
select tests.throws($$select public.set_usd_rate(100)$$, 'Se rechaza un tipo de cambio absurdo');
select public.set_usd_rate(3.75);
select tests.logout();
select tests.ok((select usd_rate = 3.75 and usd_rate_updated_at is not null from public.store_settings), 'El dueño fija el tipo de cambio');
select tests.anon();
select tests.ok((select public.get_order_summary(note, token) -> 'shipment' ->> 'tracking_number' = 'JD0001' from tests.ids where key = 'sorder'),
  'El comprador ve la empresa y el número de seguimiento');
select tests.ok((select (public.get_order_summary(note, token) -> 'shipping' ->> 'eta_max_days')::int = 7 from tests.ids where key = 'sorder'),
  'El comprador ve el plazo estimado de entrega');
select tests.logout();
select tests.login('cli_a');
select tests.ok((select count(*) = 0 from public.shipments), 'Otro cliente no ve despachos ajenos');
select tests.logout();

-- 18. Fase 10: contenido editable, avisos y reportes -----------------------------------------------
select tests.login('staff');
select tests.throws($$select public.cms_save_draft('home_hero', '{"title": "Hackeado"}')$$, 'Sin cms.edit no se edita el contenido');
select tests.ok((select count(*) = 0 from public.cms_versions), 'Sin permiso no se ven borradores de contenido');
select tests.logout();
select tests.login('owner');
select tests.throws($$select public.cms_save_draft('pagina_rara', '{}')$$, 'Solo bloques conocidos');
select tests.throws($$select public.cms_save_draft('home_hero', '{"cta": {"label": "x", "href": "javascript:alert(1)"}}')$$, 'Se rechazan enlaces peligrosos');
select tests.throws($$select public.cms_save_draft('home_hero', '{"cta": {"label": "x", "href": "//otro-sitio.com"}}')$$, 'Se rechazan enlaces a otro sitio sin https');
insert into tests.ids (key, id) select 'cms1', public.cms_save_draft('home_hero', '{"title": "Versión 1", "cta": {"label": "Ver", "href": "/buscar"}}', 'primera');
select tests.logout();
select tests.anon();
select tests.ok((select count(*) = 0 from public.cms_current() where block_key = 'home_hero'), 'Un borrador no se ve en la web');
select tests.logout();
select tests.login('owner');
select public.cms_publish(tests.id('cms1'));
select tests.logout();
select tests.anon();
select tests.ok((select content ->> 'title' = 'Versión 1' from public.cms_current() where block_key = 'home_hero'), 'Al publicar, la web muestra la versión');
select tests.throws($$select public.cms_save_draft('home_hero', '{}')$$, 'El público no edita contenido');
select tests.logout();
select tests.login('owner');
insert into tests.ids (key, id) select 'cms2', public.cms_save_draft('home_hero', '{"title": "Versión navideña", "cta": {"label": "Ver", "href": "https://qori-kancha.vercel.app/buscar"}}');
select public.cms_publish(tests.id('cms2'), now() + interval '2 days');
select tests.ok((select content ->> 'title' = 'Versión 1' from public.cms_current() where block_key = 'home_hero'), 'Lo programado no sale antes de su fecha');
select tests.throws($$select public.cms_publish(tests.id('cms2'))$$, 'Una versión publicada no se vuelve a publicar');
select public.cms_unschedule(tests.id('cms2'));
select tests.ok((select status = 'draft' from public.cms_versions where id = tests.id('cms2')), 'Se puede cancelar una publicación programada');
select tests.throws($$select public.cms_unschedule(tests.id('cms1'))$$, 'Lo ya publicado no se "desprograma"');
select tests.throws($$select public.cms_publish(tests.id('cms2'), now() - interval '1 day')$$, 'No se programa en el pasado');
select tests.logout();
update public.cms_versions set publish_at = now() - interval '2 hours' where id = tests.id('cms1');
update public.cms_versions set status = 'published', publish_at = now() - interval '1 hour' where id = tests.id('cms2');
select tests.anon();
select tests.ok((select content ->> 'title' = 'Versión navideña' from public.cms_current() where block_key = 'home_hero'), 'Al llegar la fecha, sale la versión programada');
select tests.logout();
select tests.ok((select count(*) = 2 from public.cms_versions where block_key = 'home_hero'), 'Las versiones anteriores quedan en el historial');
select tests.login('owner');
select tests.ok((select count(*) > 0 from public.notifications where read_at is null), 'El dueño tiene avisos sin leer');
select public.mark_all_notifications_read();
select tests.ok((select count(*) = 0 from public.notifications where read_at is null), 'Marcar todo como leído limpia los avisos propios');
select tests.ok((select sum(revenue_cents) from public.sales_report(current_date - 1, current_date + 1, 'product'))
  = (select sum(oi.unit_price_cents * oi.quantity) from public.orders o join public.order_items oi on oi.order_id = o.id
     where not o.is_test and o.status in ('paid', 'preparing', 'shipped', 'in_transit', 'delivered')),
  'El reporte suma las ventas reales por producto (sin pruebas ni impagos)',
  (select string_agg(label || ':' || revenue_cents || '/' || units, ', ') from public.sales_report(current_date - 1, current_date + 1, 'product')));
select tests.ok((select count(*) >= 1 from public.sales_report(current_date - 1, current_date + 1, 'channel')), 'El reporte agrupa por canal');
select tests.throws($$select * from public.sales_report(current_date, current_date - 5, 'product')$$, 'Rango de fechas invertido se rechaza');
select tests.throws($$select * from public.sales_report(current_date - 1, current_date, 'clientes')$$, 'Agrupación inventada se rechaza');
select tests.logout();
select tests.login('staff');
select tests.throws($$select * from public.sales_report(current_date - 1, current_date, 'product')$$, 'Sin reports.view no se ven reportes');
select tests.ok(public.mark_all_notifications_read() >= 0, 'Cada quien marca solo sus avisos');
select tests.logout();

-- Resultado: lanza un error con el resumen para deshacer todo lo anterior.
do $$
declare v_total int; v_fail int; v_report text;
begin
  select count(*), count(*) filter (where not passed),
         string_agg(case when passed then '✓ ' else '✗ ' end || name || case when not passed then ' — ' || coalesce(detail, '') else '' end, E'\n' order by n)
  into v_total, v_fail, v_report from tests.results;
  raise exception E'RESULTADO: % de % pruebas pasaron\n%', v_total - v_fail, v_total, v_report;
end $$;
