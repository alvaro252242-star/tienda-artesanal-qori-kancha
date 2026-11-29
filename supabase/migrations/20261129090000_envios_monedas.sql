-- Fase 9 · Envíos por peso, guías de despacho con datos de aduana y tipo de cambio de referencia.
-- Reglas: la tarifa la calcula SIEMPRE la base (nunca el navegador); el cobro sigue en soles y el
-- dólar es solo referencia con el tipo de cambio que fija el dueño.

-- 1. Tarifas por peso -----------------------------------------------------------------------------
alter table public.shipping_options
  add column price_per_kg_cents bigint not null default 0 check (price_per_kg_cents >= 0),
  add column free_over_cents bigint check (free_over_cents > 0),
  add column max_weight_g int check (max_weight_g between 1 and 1000000),
  add column eta_min_days int check (eta_min_days between 0 and 180),
  add column eta_max_days int check (eta_max_days between 0 and 180),
  add column carrier text check (char_length(carrier) <= 80),
  add constraint shipping_options_eta_check check (eta_min_days is null or eta_max_days is null or eta_max_days >= eta_min_days);

alter table public.store_settings
  add column default_item_weight_g int not null default 500 check (default_item_weight_g between 1 and 100000),
  add column usd_rate numeric(8, 4) check (usd_rate between 0.5 and 50),
  add column usd_rate_updated_at timestamptz;

alter table public.orders
  add column shipping_weight_g int check (shipping_weight_g >= 0),
  add column usd_rate numeric(8, 4);

-- Partida arancelaria opcional por categoría (para la declaración de aduana).
alter table public.categories add column hs_code text check (hs_code ~ '^[0-9]{4}([.]?[0-9]{2}){0,3}$');

-- Subtotal y peso del carrito. Si una variante no tiene peso, se usa el peso por defecto de la tienda.
create or replace function private.cart_totals(p_cart uuid)
returns table (subtotal_cents bigint, weight_g int) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(ci.quantity * v.price_cents), 0)::bigint,
         coalesce(sum(ci.quantity * coalesce(v.weight_g, (select default_item_weight_g from public.store_settings where id))), 0)::int
  from public.cart_items ci join public.product_variants v on v.id = ci.variant_id
  where ci.cart_id = p_cart
$$;
revoke execute on function private.cart_totals(uuid) from public, anon, authenticated;

-- Precio: tarifa base (cubre el primer kilo) + cada kilo adicional o fracción; gratis desde un monto.
create or replace function private.shipping_price(o public.shipping_options, p_subtotal bigint, p_weight int)
returns bigint language sql immutable set search_path = '' as $$
  select case
    when o.free_over_cents is not null and p_subtotal >= o.free_over_cents then 0
    else o.price_cents + o.price_per_kg_cents * greatest(ceil((coalesce(p_weight, 0) - 1000) / 1000.0), 0)::bigint
  end
$$;

-- Cotización para el checkout: cada opción activa con su precio real para este carrito.
create or replace function public.shipping_quote(p_cart uuid, p_token text default null)
returns table (key text, price_cents bigint, available boolean, weight_g int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sub bigint;
  v_w int;
  v_cur char(3);
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  select t.subtotal_cents, t.weight_g into v_sub, v_w from private.cart_totals(p_cart) t;
  select currency into v_cur from public.carts where id = p_cart;
  return query
    select s.key, private.shipping_price(s, v_sub, v_w), (s.max_weight_g is null or v_w <= s.max_weight_g), v_w
    from public.shipping_options s where s.enabled and s.currency = v_cur order by s.position;
end $$;
revoke execute on function public.shipping_quote(uuid, text) from public;
grant execute on function public.shipping_quote(uuid, text) to anon, authenticated;

-- 2. Checkout con la tarifa calculada (misma función, ahora con peso) -----------------------------------
create or replace function public.place_order(
  p_cart uuid,
  p_token text,
  p_email text,
  p_full_name text,
  p_phone text,
  p_shipping_option text,
  p_address jsonb,
  p_payment_method text,
  p_note text default null
) returns table (order_id uuid, order_number text, access_code text)
language plpgsql security definer set search_path = '' as $$
declare
  v_cart public.carts;
  v_ship public.shipping_options;
  v_method public.payment_methods_config;
  v_customer uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, ''));
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_address jsonb;
  v_bad text;
  v_subtotal bigint;
  v_weight int;
  v_shipping bigint;
  v_code text := upper(encode(extensions.gen_random_bytes(8), 'hex'));
  v_order uuid;
  v_number text;
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  select * into v_cart from public.carts where id = p_cart for update; -- evita pedidos duplicados por doble clic
  if not exists (select 1 from public.cart_items where cart_id = p_cart) then raise exception 'El carrito está vacío'; end if;

  -- Datos de contacto
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then raise exception 'Correo no válido'; end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'Escribe tu nombre completo'; end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{6,20}$' then raise exception 'Teléfono no válido'; end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'La nota es demasiado larga'; end if;

  -- Entrega
  select * into v_ship from public.shipping_options where key = p_shipping_option and enabled;
  if v_ship.key is null then raise exception 'Opción de entrega no disponible'; end if;
  if v_ship.currency <> v_cart.currency then raise exception 'Opción de entrega no disponible en esta moneda'; end if;
  if v_ship.requires_address then
    if coalesce(trim(p_address ->> 'recipient'), '') = '' or coalesce(trim(p_address ->> 'line1'), '') = ''
       or coalesce(trim(p_address ->> 'city'), '') = '' then
      raise exception 'Completa la dirección de entrega';
    end if;
    if not (upper(coalesce(p_address ->> 'country', '')) = any (v_ship.countries)) then
      raise exception 'No enviamos a ese país con esta opción';
    end if;
    v_address := jsonb_strip_nulls(jsonb_build_object(
      'recipient', left(trim(p_address ->> 'recipient'), 120),
      'line1', left(trim(p_address ->> 'line1'), 200),
      'line2', left(nullif(trim(p_address ->> 'line2'), ''), 200),
      'city', left(trim(p_address ->> 'city'), 120),
      'region', left(nullif(trim(p_address ->> 'region'), ''), 120),
      'postal_code', left(nullif(trim(p_address ->> 'postal_code'), ''), 20),
      'country', upper(p_address ->> 'country'),
      'reference', left(nullif(trim(p_address ->> 'reference'), ''), 300)
    ));
  end if;

  -- Pago (solo métodos manuales activos para la web)
  select * into v_method from public.payment_methods_config
  where key = p_payment_method and enabled and is_manual and available_online;
  if v_method.key is null then raise exception 'Método de pago no disponible'; end if;

  -- Productos: siguen publicados, misma moneda y cantidad mínima
  select p.name into v_bad
  from public.cart_items ci
  join public.product_variants v on v.id = ci.variant_id
  join public.products p on p.id = v.product_id
  where ci.cart_id = p_cart and (not v.is_active or p.status <> 'published' or not p.is_listed or v.currency <> v_cart.currency)
  limit 1;
  if v_bad is not null then raise exception 'El producto "%" ya no está disponible', v_bad; end if;

  select p.name into v_bad
  from public.cart_items ci
  join public.product_variants v on v.id = ci.variant_id
  join public.products p on p.id = v.product_id
  where ci.cart_id = p_cart
  group by p.id, p.name, p.min_order_qty
  having sum(ci.quantity) < p.min_order_qty
  limit 1;
  if v_bad is not null then raise exception 'No se alcanza la cantidad mínima de "%"', v_bad; end if;

  -- Cliente: el de la sesión o una ficha de invitado
  v_customer := private.current_customer_id();
  if v_customer is null then
    if (select count(*) from public.orders o join public.customers c on c.id = o.customer_id
        where c.profile_id is null and c.email = v_email and o.status = 'pending_payment'
          and o.created_at > now() - interval '1 day') >= 5 then
      raise exception 'Tienes varios pedidos sin pagar. Completa o espera a que venzan antes de crear otro.';
    end if;
    select id into v_customer from public.customers where profile_id is null and email = v_email order by created_at limit 1;
    if v_customer is null then
      insert into public.customers (email, full_name, phone) values (v_email, v_name, v_phone) returning id into v_customer;
    end if;
  end if;

  -- Reserva de stock (todo o nada; si otra persona ganó la última unidad, falla aquí)
  perform public.reserve_cart(p_cart, p_token, 60);

  select t.subtotal_cents, t.weight_g into v_subtotal, v_weight from private.cart_totals(p_cart) t;
  if v_ship.max_weight_g is not null and v_weight > v_ship.max_weight_g then
    raise exception 'El pedido pesa más de lo que admite "%"; elige otra forma de entrega', v_ship.label;
  end if;
  v_shipping := private.shipping_price(v_ship, v_subtotal, v_weight);

  insert into public.orders (customer_id, channel, currency, subtotal_cents, shipping_cents, total_cents,
                             shipping_address, contact, shipping_option, customer_note, guest_access_token_hash, is_test,
                             shipping_weight_g, usd_rate)
  values (v_customer, 'online', v_cart.currency, v_subtotal, v_shipping, v_subtotal + v_shipping,
          v_address, jsonb_strip_nulls(jsonb_build_object('email', v_email, 'full_name', v_name, 'phone', v_phone)),
          v_ship.key, nullif(trim(coalesce(p_note, '')), ''), private.hash_token(v_code), v_method.is_test_mode,
          v_weight, (select usd_rate from public.store_settings where id))
  returning id, number into v_order, v_number;

  insert into public.order_items (order_id, variant_id, product_id, sku, product_name, unit_price_cents, quantity, personalization)
  select v_order, v.id, p.id, v.sku, p.name || coalesce(' · ' || nullif(v.title, ''), ''), v.price_cents, ci.quantity, ci.personalization
  from public.cart_items ci
  join public.product_variants v on v.id = ci.variant_id
  join public.products p on p.id = v.product_id
  where ci.cart_id = p_cart
  order by ci.created_at;

  -- Las reservas pasan del carrito al pedido: 48 horas para informar el pago.
  update public.inventory_reservations
  set order_id = v_order, cart_id = null, expires_at = now() + interval '48 hours'
  where cart_id = p_cart and status = 'active';

  delete from public.cart_items where cart_id = p_cart;

  perform private.notify_permission('orders.view', 'order_new', 'Nuevo pedido', 'Pedido ' || v_number,
    '/admin/pedidos', jsonb_build_object('order_id', v_order));

  order_id := v_order;
  order_number := v_number;
  access_code := v_code;
  return next;
end $$;

-- 3. Despachos con número de seguimiento y declaración de aduana -------------------------------------
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete restrict,
  carrier text not null check (char_length(carrier) between 2 and 80),
  tracking_number text check (char_length(tracking_number) <= 80),
  tracking_url text check (tracking_url ~ '^https://' and char_length(tracking_url) <= 500),
  packages int not null default 1 check (packages between 1 and 50),
  weight_g int check (weight_g between 1 and 1000000),
  customs jsonb,
  note text check (char_length(note) <= 500),
  shipped_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create trigger audit_shipments after insert or update or delete on public.shipments
  for each row execute function private.audit_row();
alter table public.shipments enable row level security;
create policy "despachos: personal o dueño del pedido" on public.shipments for select to authenticated
  using ((select private.has_permission('orders.view'))
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select private.current_customer_id())));
-- Sin escritura directa: se registran con register_shipment.

-- Declaración de contenido para envíos internacionales, armada con los datos reales del pedido.
create or replace function private.order_customs(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'origin_country', 'PE',
    'contents_type', 'merchandise',
    'currency', o.currency,
    'declared_value_cents', o.subtotal_cents - o.discount_cents,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'description', oi.product_name,
        'materials', p.materials,
        'hs_code', c.hs_code,
        'quantity', oi.quantity,
        'unit_value_cents', oi.unit_price_cents,
        'weight_g', coalesce(v.weight_g, (select default_item_weight_g from public.store_settings where id)) * oi.quantity
      ) order by oi.created_at)
      from public.order_items oi
      left join public.product_variants v on v.id = oi.variant_id
      left join public.products p on p.id = oi.product_id
      left join public.categories c on c.id = p.category_id
      where oi.order_id = o.id), '[]')
  )
  from public.orders o where o.id = p_order
$$;
revoke execute on function private.order_customs(uuid) from public, anon, authenticated;

create or replace function public.register_shipment(
  p_order uuid, p_carrier text, p_tracking text default null, p_tracking_url text default null,
  p_packages int default 1, p_weight_g int default null, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_id uuid;
  v_intl boolean;
begin
  if not private.has_permission('shipping.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'Pedido no encontrado'; end if;
  if o.status not in ('paid', 'preparing') then raise exception 'Solo se despachan pedidos pagados o en preparación'; end if;
  if o.shipping_address is null then raise exception 'Este pedido no tiene dirección de envío (es para recoger)'; end if;
  if char_length(trim(coalesce(p_carrier, ''))) < 2 then raise exception 'Indica la empresa de envío'; end if;
  if nullif(trim(p_tracking_url), '') is not null and trim(p_tracking_url) !~ '^https://' then
    raise exception 'El enlace de seguimiento debe empezar con https://';
  end if;
  v_intl := coalesce(o.shipping_address ->> 'country', 'PE') <> 'PE';
  insert into public.shipments (order_id, carrier, tracking_number, tracking_url, packages, weight_g, customs, note)
  values (p_order, trim(p_carrier), nullif(trim(p_tracking), ''), nullif(trim(p_tracking_url), ''), coalesce(p_packages, 1),
    coalesce(p_weight_g, o.shipping_weight_g), case when v_intl then private.order_customs(p_order) end, nullif(trim(p_note), ''))
  returning id into v_id;
  perform set_config('app.status_note', 'Enviado con ' || trim(p_carrier) || coalesce(' · guía ' || nullif(trim(p_tracking), ''), ''), true);
  if o.status = 'paid' then update public.orders set status = 'preparing' where id = p_order; end if;
  update public.orders set status = 'shipped' where id = p_order;
  return v_id;
end $$;
revoke execute on function public.register_shipment(uuid, text, text, text, int, int, text) from public, anon;
grant execute on function public.register_shipment(uuid, text, text, text, int, int, text) to authenticated;

-- 4. Seguimiento visible para el cliente --------------------------------------------------------------
create or replace function public.get_order_summary(p_number text, p_code text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders where number = upper(trim(p_number));
  if v_order.id is null or not private.can_access_order(v_order.id, p_code) then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_order.id,
    'number', v_order.number,
    'status', v_order.status,
    'channel', v_order.channel,
    'currency', v_order.currency,
    'subtotal_cents', v_order.subtotal_cents,
    'shipping_cents', v_order.shipping_cents,
    'discount_cents', v_order.discount_cents,
    'total_cents', v_order.total_cents,
    'is_test', v_order.is_test,
    'created_at', v_order.created_at,
    'contact', v_order.contact,
    'shipping_address', v_order.shipping_address,
    'customer_note', v_order.customer_note,
    'shipping', (select jsonb_build_object('key', s.key, 'label', s.label, 'description', s.description,
                 'eta_min_days', s.eta_min_days, 'eta_max_days', s.eta_max_days)
                 from public.shipping_options s where s.key = v_order.shipping_option),
    'shipment', (select jsonb_build_object('carrier', sh.carrier, 'tracking_number', sh.tracking_number,
                 'tracking_url', sh.tracking_url, 'shipped_at', sh.shipped_at)
                 from public.shipments sh where sh.order_id = v_order.id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                 'name', oi.product_name, 'sku', oi.sku, 'quantity', oi.quantity,
                 'unit_price_cents', oi.unit_price_cents, 'personalization', oi.personalization,
                 'product_slug', (select p.slug from public.products p where p.id = oi.product_id and p.status = 'published' and p.is_listed))
                 order by oi.created_at) from public.order_items oi where oi.order_id = v_order.id), '[]'),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.to_status, 'at', h.created_at) order by h.created_at)
                 from public.order_status_history h where h.order_id = v_order.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
                 'method', pm.label, 'amount_cents', pa.amount_cents, 'status', pa.status,
                 'operation_code', pa.operation_code, 'rejection_reason', pa.rejection_reason, 'created_at', pa.created_at)
                 order by pa.created_at)
                 from public.payments pa join public.payment_methods_config pm on pm.key = pa.method
                 where pa.order_id = v_order.id), '[]'),
    'paid_cents', (select coalesce(sum(amount_cents), 0) from public.payments where order_id = v_order.id and status = 'approved'),
    'payment_methods', coalesce((select jsonb_agg(jsonb_build_object('key', m.key, 'label', m.label, 'instructions', m.instructions)
                 order by m.key) from public.payment_methods_config m
                 where m.enabled and m.is_manual and m.available_online), '[]')
  );
end $$;

-- 5. Tipo de cambio de referencia (solo el dueño) -------------------------------------------------------
create or replace function public.set_usd_rate(p_rate numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('settings.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_rate is not null and (p_rate < 0.5 or p_rate > 50) then raise exception 'Tipo de cambio no válido'; end if;
  update public.store_settings set usd_rate = round(p_rate, 4), usd_rate_updated_at = case when p_rate is null then null else now() end,
    updated_by = auth.uid() where id;
end $$;
revoke execute on function public.set_usd_rate(numeric) from public, anon;
grant execute on function public.set_usd_rate(numeric) to authenticated;
