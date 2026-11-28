-- Fase 3 · 01 · Tienda pública: búsqueda y filtros, carrito por cookie, checkout con reservas,
-- compra como invitado, pago manual informado y seguimiento del pedido.
-- Reglas: los precios y totales se calculan SIEMPRE en la base, nunca se aceptan del navegador.

-- Opciones de entrega ----------------------------------------------------------------------
-- La tarifa real la define el dueño. Solo "Recojo en tienda" viene activo (no tiene costo inventado).
create table public.shipping_options (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (char_length(label) between 2 and 80),
  description text check (char_length(description) <= 500),
  price_cents bigint not null default 0 check (price_cents >= 0),
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  requires_address boolean not null default true,
  countries text[] not null default '{PE}',
  enabled boolean not null default false,
  position int not null default 0,
  updated_at timestamptz not null default now()
);
create trigger shipping_options_updated_at before update on public.shipping_options
  for each row execute function private.set_updated_at();
insert into public.shipping_options (key, label, description, price_cents, requires_address, enabled, position) values
  ('pickup', 'Recojo en tienda', 'Te avisamos cuando tu pedido esté listo para recoger en la tienda.', 0, false, true, 0);

alter table public.shipping_options enable row level security;
create policy "entregas: activas al público" on public.shipping_options for select to anon, authenticated
  using (enabled or (select private.has_permission('settings.manage')));
create policy "entregas: dueño gestiona" on public.shipping_options for all to authenticated
  using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));
create trigger audit_shipping_options after insert or update or delete on public.shipping_options
  for each row execute function private.audit_row();

-- Datos de contacto y entrega del pedido ------------------------------------------------------
alter table public.orders
  add column contact jsonb,
  add column shipping_option text references public.shipping_options (key) on delete restrict,
  add column customer_note text check (char_length(customer_note) <= 1000);

-- Búsqueda y filtros ------------------------------------------------------------------------
-- Ids de una categoría y todas sus subcategorías visibles.
create or replace function private.category_subtree(p_slug text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive tree as (
    select id from public.categories where slug = p_slug and is_visible and archived_at is null
    union all
    select c.id from public.categories c join tree t on c.parent_id = t.id
    where c.is_visible and c.archived_at is null
  )
  select id from tree
$$;

-- ¿Cumple el producto todos los filtros? p_filters = {"color": ["rojo", "azul"], "material": ["arcilla"]}
-- Dentro de un atributo basta un valor (O); entre atributos deben cumplirse todos (Y).
create or replace function private.product_matches_filters(p_product uuid, p_filters jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from jsonb_each(coalesce(p_filters, '{}')) f(key, vals)
    where jsonb_typeof(f.vals) = 'array' and jsonb_array_length(f.vals) > 0
      and not exists (
        select 1 from public.product_attribute_values pav
        join public.attribute_definitions ad on ad.id = pav.attribute_id
        where pav.product_id = p_product and ad.key = f.key and (
          pav.value_text = any (array(select jsonb_array_elements_text(f.vals)))
          or (jsonb_typeof(pav.value_json) = 'array' and pav.value_json ?| array(select jsonb_array_elements_text(f.vals)))
          or (pav.value_bool is not null and pav.value_bool::text = any (array(select jsonb_array_elements_text(f.vals))))
        )
      )
      and not exists (
        select 1 from public.product_variants v
        where v.product_id = p_product and v.is_active
          and v.option_values ->> f.key = any (array(select jsonb_array_elements_text(f.vals)))
      )
  )
$$;

-- Catálogo público: solo productos publicados y listados, con precio desde, imagen y disponibilidad.
create or replace function public.search_products(
  p_query text default null,
  p_category text default null,
  p_filters jsonb default '{}',
  p_sort text default 'relevance',
  p_limit int default 24,
  p_offset int default 0
) returns table (
  id uuid, slug text, name text, product_type public.product_type,
  category_slug text, category_name text,
  price_cents bigint, compare_at_cents bigint, currency char(3), has_price_range boolean,
  image_path text, image_alt text, available int, production_days int,
  featured boolean, is_new boolean, total_count bigint
) language sql stable security definer set search_path = '' as $$
  with words as (
    select w from unnest(string_to_array(private.normalize_text(trim(coalesce(p_query, ''))), ' ')) w where w <> ''
  ),
  base as (
    select p.*
    from public.products p
    where p.status = 'published' and p.is_listed and p.product_type <> 'custom_special'
      and (p_category is null or p.category_id in (select private.category_subtree(p_category)))
      and not exists (select 1 from words where p.search_document not like '%' || words.w || '%')
      and private.product_matches_filters(p.id, p_filters)
  ),
  priced as (
    select b.id,
           min(v.price_cents) as price_cents,
           max(v.price_cents) as max_price,
           min(v.compare_at_cents) filter (where v.compare_at_cents is not null) as compare_at_cents,
           min(v.currency) as currency,
           array_agg(v.id) as variant_ids
    from base b join public.product_variants v on v.product_id = b.id and v.is_active
    group by b.id
  )
  select b.id, b.slug, b.name, b.product_type, c.slug, c.name,
         pr.price_cents, pr.compare_at_cents, pr.currency, pr.max_price > pr.price_cents,
         img.storage_path, coalesce(img.alt, b.name),
         case when b.product_type in ('stock', 'unique') then
           (select coalesce(sum(a.available), 0)::int from public.get_availability(pr.variant_ids) a)
         end,
         b.production_days, b.featured, coalesce(b.is_new_until >= current_date, false),
         count(*) over ()
  from base b
  join priced pr on pr.id = b.id
  join public.categories c on c.id = b.category_id
  left join lateral (
    select i.storage_path, i.alt from public.product_images i
    where i.product_id = b.id and i.kind = 'catalog' and i.approved_at is not null
    order by i.position, i.created_at limit 1
  ) img on true
  order by
    case when p_sort = 'price_asc' then pr.price_cents end asc nulls last,
    case when p_sort = 'price_desc' then pr.price_cents end desc nulls last,
    case when p_sort = 'newest' then b.published_at end desc nulls last,
    b.featured desc, b.published_at desc nulls last, b.name
  limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Filtros disponibles para una categoría: atributos filtrables con los valores que realmente existen.
create or replace function public.category_filters(p_category text)
returns table (key text, label text, type public.attribute_type, unit text, options jsonb)
language sql stable security definer set search_path = '' as $$
  with cat as (select id from public.categories where slug = p_category and is_visible and archived_at is null),
  prods as (
    select p.id from public.products p
    where p.status = 'published' and p.is_listed and p.category_id in (select private.category_subtree(p_category))
  ),
  attrs as (
    select t.attribute_id as id, t.key, t.label, t.type, t.unit, t.sort_order
    from cat, public.category_attribute_tree(cat.id) t
    where t.is_filterable
  ),
  vals as (
    select a.id, v.val
    from attrs a
    join public.product_attribute_values pav on pav.attribute_id = a.id and pav.product_id in (select id from prods)
    cross join lateral (
      select pav.value_text as val where pav.value_text is not null
      union all select jsonb_array_elements_text(pav.value_json) where jsonb_typeof(pav.value_json) = 'array'
      union all select pav.value_bool::text where pav.value_bool is not null
    ) v
    union all
    select a.id, v.option_values ->> a.key
    from attrs a
    join public.product_variants v on v.is_active and v.product_id in (select id from prods) and v.option_values ? a.key
  )
  select a.key, a.label, a.type, a.unit,
         jsonb_agg(jsonb_build_object('value', x.val, 'count', x.n) order by x.val)
  from attrs a
  join (select id, val, count(*) as n from vals where val is not null and val <> '' group by id, val) x on x.id = a.id
  group by a.key, a.label, a.type, a.unit, a.sort_order
  order by a.sort_order, a.label
$$;

-- Carrito ------------------------------------------------------------------------------------
-- Contenido de un carrito (dueño del carrito o invitado con token), con precios actuales.
create or replace function public.get_cart(p_cart uuid, p_token text default null)
returns table (
  item_id uuid, variant_id uuid, product_id uuid, product_slug text, product_name text, variant_title text,
  sku text, product_type public.product_type, unit_price_cents bigint, currency char(3), quantity int,
  min_order_qty int, available int, is_purchasable boolean, image_path text, personalization jsonb
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_use_cart(p_cart, p_token) then
    return;
  end if;
  return query
  select ci.id, v.id, p.id, p.slug, p.name, v.title, v.sku, p.product_type, v.price_cents, v.currency, ci.quantity,
         p.min_order_qty,
         case when p.product_type in ('stock', 'unique') then
           (select a.available from public.get_availability(array[v.id]) a)
         end,
         (v.is_active and p.status = 'published' and p.is_listed),
         (select i.storage_path from public.product_images i
          where i.product_id = p.id and i.kind = 'catalog' and i.approved_at is not null
          order by i.position, i.created_at limit 1),
         ci.personalization
  from public.cart_items ci
  join public.product_variants v on v.id = ci.variant_id
  join public.products p on p.id = v.product_id
  where ci.cart_id = p_cart
  order by ci.created_at;
end $$;

-- Agrega unidades a una línea existente (o la crea). Usa set_cart_item para las validaciones.
create or replace function public.add_cart_item(p_cart uuid, p_variant uuid, p_quantity int, p_token text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_current int; v_new int;
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then raise exception 'Cantidad no válida'; end if;
  select quantity into v_current from public.cart_items
  where cart_id = p_cart and variant_id = p_variant and personalization = '{}'::jsonb;
  v_new := least(coalesce(v_current, 0) + p_quantity, 999);
  perform public.set_cart_item(p_cart, p_variant, v_new, p_token, '{}'::jsonb);
  return v_new;
end $$;

-- Checkout --------------------------------------------------------------------------------------
-- Convierte el carrito en un pedido pendiente de pago. Todo o nada:
-- valida productos y datos, reserva el stock, calcula totales y vacía el carrito.
-- Devuelve el código de seguimiento UNA sola vez (en la base solo queda su hash).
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

  select coalesce(sum(ci.quantity * v.price_cents), 0) into v_subtotal
  from public.cart_items ci join public.product_variants v on v.id = ci.variant_id
  where ci.cart_id = p_cart;

  insert into public.orders (customer_id, channel, currency, subtotal_cents, shipping_cents, total_cents,
                             shipping_address, contact, shipping_option, customer_note, guest_access_token_hash, is_test)
  values (v_customer, 'online', v_cart.currency, v_subtotal, v_ship.price_cents, v_subtotal + v_ship.price_cents,
          v_address, jsonb_strip_nulls(jsonb_build_object('email', v_email, 'full_name', v_name, 'phone', v_phone)),
          v_ship.key, nullif(trim(coalesce(p_note, '')), ''), private.hash_token(v_code), v_method.is_test_mode)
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

-- ¿Puede quien llama ver o pagar este pedido? (su cliente, código de seguimiento o personal)
create or replace function private.can_access_order(p_order uuid, p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order and (
      (o.customer_id is not null and o.customer_id = private.current_customer_id())
      or (p_code is not null and o.guest_access_token_hash = private.hash_token(upper(replace(trim(p_code), '-', ''))))
      or private.has_permission('orders.view')
    )
  )
$$;

-- Resumen de un pedido para seguimiento. Sin notas internas, sin costos, sin datos de otros.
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
    'shipping', (select jsonb_build_object('key', s.key, 'label', s.label, 'description', s.description)
                 from public.shipping_options s where s.key = v_order.shipping_option),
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

-- Informar el pago de un pedido de la tienda (Yape, Plin o transferencia).
-- El monto lo pone la base (saldo del pedido). Queda "pendiente de verificación": una persona lo aprueba.
create or replace function public.submit_order_payment(
  p_order uuid,
  p_method text,
  p_operation_code text,
  p_code text default null,
  p_evidence_path text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_order public.orders; v_paid bigint; v_id uuid; v_op text := upper(trim(coalesce(p_operation_code, '')));
begin
  if not private.can_access_order(p_order, p_code) then raise exception 'Pedido no encontrado' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if v_order.channel <> 'online' then raise exception 'Este pedido se paga desde tu cuenta'; end if;
  if v_order.status <> 'pending_payment' then raise exception 'Este pedido ya no espera pago'; end if;
  if not exists (select 1 from public.payment_methods_config where key = p_method and enabled and is_manual and available_online) then
    raise exception 'Método de pago no disponible';
  end if;
  if v_op !~ '^[A-Z0-9-]{4,40}$' then raise exception 'Escribe el número de operación tal como aparece en tu comprobante'; end if;
  if p_evidence_path is not null and (auth.uid() is null or split_part(p_evidence_path, '/', 1) <> auth.uid()::text) then
    raise exception 'Archivo de comprobante no válido';
  end if;
  if exists (select 1 from public.payments where order_id = p_order and status = 'pending_verification') then
    raise exception 'Ya informaste un pago para este pedido; lo estamos verificando';
  end if;
  if exists (select 1 from public.payments where method = p_method and operation_code = v_op and status in ('pending_verification', 'approved')) then
    raise exception 'Ese número de operación ya fue informado';
  end if;

  select coalesce(sum(amount_cents), 0) into v_paid from public.payments where order_id = p_order and status = 'approved';
  if v_order.total_cents - v_paid <= 0 then raise exception 'Este pedido no tiene saldo pendiente'; end if;

  insert into public.payments (order_id, kind, method, amount_cents, currency, status, operation_code, evidence_path, is_test)
  values (p_order, 'full', p_method, v_order.total_cents - v_paid, v_order.currency, 'pending_verification', v_op,
          p_evidence_path, v_order.is_test)
  returning id into v_id;

  perform private.notify_permission('payments.verify', 'payment_pending', 'Pago por verificar',
    'Pedido ' || v_order.number, '/admin/pagos', jsonb_build_object('payment_id', v_id));
  return v_id;
end $$;

-- Vencimientos ----------------------------------------------------------------------------------
-- Las reservas de un pedido con pago en verificación no se liberan: así no se vende dos veces
-- mientras una persona revisa el comprobante.
create or replace function private.release_expired_reservations()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select ir.* from public.inventory_reservations ir
    where ir.status = 'active' and ir.expires_at < now()
      and not (ir.order_id is not null and exists (
        select 1 from public.payments pa where pa.order_id = ir.order_id and pa.status = 'pending_verification'))
    order by ir.variant_id, ir.location_id
    for update of ir skip locked
  loop
    update public.inventory set reserved = reserved - r.quantity, updated_at = now()
    where variant_id = r.variant_id and location_id = r.location_id;
    update public.inventory_reservations set status = 'released' where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Pedidos de la tienda sin pago informado en 48 horas se cancelan y liberan su stock.
create or replace function private.cancel_unpaid_orders()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select o.id from public.orders o
    where o.channel = 'online' and o.status = 'pending_payment' and o.created_at < now() - interval '48 hours'
      and not exists (select 1 from public.payments pa where pa.order_id = o.id and pa.status in ('pending_verification', 'approved'))
    order by o.created_at
    for update skip locked
  loop
    perform set_config('app.status_note', 'Vencido sin pago', true);
    update public.orders set status = 'cancelled' where id = r.id;
    perform private.release_reservations(null, r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Límite de solicitudes "Crea tu artesanía": 5 por cliente cada 24 horas (evita abuso del formulario).
create or replace function private.limit_custom_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() and (
    select count(*) from public.custom_requests
    where customer_id = new.customer_id and created_at > now() - interval '1 day'
  ) >= 5 then
    raise exception 'Ya enviaste varias solicitudes hoy. Te responderemos pronto; puedes enviar más mañana.';
  end if;
  return new;
end $$;
create trigger custom_requests_rate_limit before insert on public.custom_requests
  for each row execute function private.limit_custom_requests();

-- Permisos de ejecución -------------------------------------------------------------------------
revoke execute on function private.cancel_unpaid_orders() from public, anon, authenticated;
revoke execute on function private.release_expired_reservations() from public, anon, authenticated;
revoke execute on function private.limit_custom_requests() from public, anon, authenticated;
grant execute on function private.category_subtree(text) to anon, authenticated;
grant execute on function private.product_matches_filters(uuid, jsonb) to anon, authenticated;
grant execute on function private.can_access_order(uuid, text) to anon, authenticated;

-- Públicas a propósito (tienda y compra como invitado). Cada una valida por dentro.
grant execute on function public.search_products(text, text, jsonb, text, int, int) to anon, authenticated;
grant execute on function public.category_filters(text) to anon, authenticated;
grant execute on function public.get_cart(uuid, text) to anon, authenticated;
grant execute on function public.add_cart_item(uuid, uuid, int, text) to anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, text, text, jsonb, text, text) to anon, authenticated;
grant execute on function public.get_order_summary(text, text) to anon, authenticated;
grant execute on function public.submit_order_payment(uuid, text, text, text, text) to anon, authenticated;

-- Tarea programada: cancelar pedidos vencidos cada 10 minutos (solo en Supabase).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cancelar-pedidos-sin-pago', '*/10 * * * *', 'select private.cancel_unpaid_orders()');
  end if;
end $$;
