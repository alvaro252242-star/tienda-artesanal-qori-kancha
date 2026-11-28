-- Fase 2 · 05 · Clientes, carritos con reservas, pedidos, devoluciones, reseñas y pagos

create type public.order_status as enum (
  'pending_payment', 'paid', 'preparing', 'shipped', 'in_transit', 'delivered', 'cancelled', 'refunded'
);
create type public.order_channel as enum ('online', 'pos', 'custom');
create type public.payment_kind as enum ('full', 'deposit', 'balance');
create type public.payment_status as enum ('pending', 'pending_verification', 'approved', 'rejected', 'refunded');
create type public.review_status as enum ('pending', 'approved', 'hidden');
create type public.return_status as enum ('requested', 'approved', 'received', 'refunded', 'rejected');

-- Clientes ----------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  email extensions.citext not null,
  full_name text,
  phone text,
  country char(2),
  segment text,
  accepts_marketing boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_email_idx on public.customers (email);
create trigger customers_updated_at before update on public.customers
  for each row execute function private.set_updated_at();

create or replace function private.current_customer_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.customers where profile_id = (select auth.uid())
$$;

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text,
  recipient text not null,
  line1 text not null,
  line2 text,
  city text not null,
  region text,
  postal_code text,
  country char(2) not null check (country ~ '^[A-Z]{2}$'),
  phone text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index addresses_one_default on public.addresses (customer_id) where is_default;
create trigger addresses_updated_at before update on public.addresses
  for each row execute function private.set_updated_at();

-- Alta de usuario: perfil, rol cliente y ficha de cliente.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role_id)
  select new.id, id from public.roles where key = 'customer'
  on conflict do nothing;
  insert into public.customers (profile_id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (profile_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Carritos --------------------------------------------------------------------------------
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete cascade,
  token_hash text unique, -- carritos de invitado: solo se guarda el hash del token
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_id is not null or token_hash is not null)
);
create trigger carts_updated_at before update on public.carts
  for each row execute function private.set_updated_at();

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  quantity int not null check (quantity between 1 and 999),
  personalization jsonb not null default '{}' check (jsonb_typeof(personalization) = 'object'),
  created_at timestamptz not null default now()
);
create index cart_items_cart_idx on public.cart_items (cart_id);

alter table public.inventory_reservations
  add constraint inventory_reservations_cart_fk foreign key (cart_id) references public.carts (id) on delete set null;

create or replace function private.hash_token(p_token text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex')
$$;

-- ¿Puede quien llama operar este carrito? (dueño del carrito o token de invitado válido)
create or replace function private.can_use_cart(p_cart uuid, p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.carts c
    where c.id = p_cart and c.expires_at > now() and (
      (c.customer_id is not null and c.customer_id = private.current_customer_id())
      or (p_token is not null and c.token_hash = private.hash_token(p_token))
    )
  )
$$;

-- Crea un carrito de invitado y devuelve el token (se muestra una sola vez).
create or replace function public.create_guest_cart(p_currency char(3) default 'PEN')
returns table (cart_id uuid, cart_token text) language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into public.carts (token_hash, currency) values (private.hash_token(v_token), p_currency)
  returning id into cart_id;
  cart_token := v_token;
  return next;
end $$;

-- Reemplaza las líneas de un carrito (cliente o invitado con token).
create or replace function public.set_cart_item(p_cart uuid, p_variant uuid, p_quantity int, p_token text default null,
                                                p_personalization jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  if not exists (select 1 from public.product_variants v where v.id = p_variant and v.is_active
                 and private.product_is_public(v.product_id)) then
    raise exception 'Producto no disponible';
  end if;
  delete from public.cart_items where cart_id = p_cart and variant_id = p_variant and personalization = p_personalization;
  if p_quantity > 0 then
    insert into public.cart_items (cart_id, variant_id, quantity, personalization)
    values (p_cart, p_variant, p_quantity, p_personalization);
  end if;
  -- Cambiar el carrito invalida reservas anteriores.
  perform private.release_reservations(p_cart, null);
end $$;

-- Reserva stock para todo el carrito durante el checkout. Todo o nada.
-- Si dos personas compiten por la última unidad, solo una reserva tiene éxito.
create or replace function public.reserve_cart(p_cart uuid, p_token text default null, p_minutes int default 15)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  item record;
  loc record;
  v_needed int;
  v_take int;
  v_expires timestamptz := now() + make_interval(mins => least(greatest(p_minutes, 5), 60));
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  if not exists (select 1 from public.cart_items where cart_id = p_cart) then raise exception 'El carrito está vacío'; end if;

  perform private.release_reservations(p_cart, null);

  for item in
    select ci.variant_id, sum(ci.quantity)::int as quantity, max(p.name) as name, bool_and(p.product_type in ('stock', 'unique')) as tracked
    from public.cart_items ci
    join public.product_variants v on v.id = ci.variant_id
    join public.products p on p.id = v.product_id
    where ci.cart_id = p_cart
    group by ci.variant_id
    order by ci.variant_id
  loop
    continue when not item.tracked; -- por encargo: no descuenta stock existente
    v_needed := item.quantity;
    for loc in
      select i.location_id, i.on_hand - i.reserved as available
      from public.inventory i
      join public.inventory_locations l on l.id = i.location_id and l.sells_online and l.is_active
      where i.variant_id = item.variant_id
      order by i.location_id
      for update of i
    loop
      exit when v_needed = 0;
      continue when loc.available <= 0;
      v_take := least(loc.available, v_needed);
      update public.inventory set reserved = reserved + v_take, updated_at = now()
      where variant_id = item.variant_id and location_id = loc.location_id;
      insert into public.inventory_reservations (variant_id, location_id, quantity, cart_id, expires_at)
      values (item.variant_id, loc.location_id, v_take, p_cart, v_expires);
      v_needed := v_needed - v_take;
    end loop;
    if v_needed > 0 then
      raise exception 'Ya no hay stock suficiente de "%"', item.name using errcode = 'P0001', hint = 'insufficient_stock';
    end if;
  end loop;
  return v_expires;
end $$;

create or replace function public.release_cart(p_cart uuid, p_token text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_use_cart(p_cart, p_token) then raise exception 'Carrito no válido' using errcode = '42501'; end if;
  perform private.release_reservations(p_cart, null);
end $$;

-- Pedidos --------------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('QK-' || nextval('public.order_number_seq')),
  customer_id uuid references public.customers (id) on delete restrict,
  channel public.order_channel not null default 'online',
  status public.order_status not null default 'pending_payment',
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  fx_rate numeric(12, 6) not null default 1 check (fx_rate > 0),
  subtotal_cents bigint not null default 0 check (subtotal_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  shipping_cents bigint not null default 0 check (shipping_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  total_cents bigint not null default 0 check (total_cents >= 0),
  deposit_required_cents bigint not null default 0 check (deposit_required_cents >= 0),
  shipping_address jsonb,
  billing jsonb,
  location_id uuid references public.inventory_locations (id) on delete restrict,
  custom_request_id uuid, -- FK en la migración de personalizaciones
  guest_access_token_hash text,
  is_test boolean not null default false,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_cents = subtotal_cents - discount_cents + shipping_cents + tax_cents),
  check (deposit_required_cents <= total_cents)
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create trigger orders_updated_at before update on public.orders
  for each row execute function private.set_updated_at();

alter table public.inventory_reservations
  add constraint inventory_reservations_order_fk foreign key (order_id) references public.orders (id) on delete set null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  sku text not null,
  product_name text not null,
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  quantity int not null check (quantity > 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  personalization jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  body text not null,
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  changed_by uuid,
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create or replace function private.log_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, changed_by, note)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid(),
            nullif(current_setting('app.status_note', true), ''));
  end if;
  return new;
end $$;
create trigger orders_status_history after insert or update of status on public.orders
  for each row execute function private.log_order_status();

-- Transiciones válidas de estado.
create or replace function private.order_transition_allowed(p_from public.order_status, p_to public.order_status)
returns boolean language sql immutable set search_path = '' as $$
  select (p_from, p_to) in (
    ('pending_payment'::public.order_status, 'paid'::public.order_status),
    ('pending_payment', 'cancelled'),
    ('paid', 'preparing'), ('paid', 'cancelled'), ('paid', 'refunded'),
    ('preparing', 'shipped'), ('preparing', 'delivered'), ('preparing', 'cancelled'),
    ('shipped', 'in_transit'), ('shipped', 'delivered'),
    ('in_transit', 'delivered'),
    ('delivered', 'refunded'),
    ('cancelled', 'refunded')
  )
$$;

-- Consume las reservas de un pedido pagado y registra la salida de inventario.
create or replace function private.consume_order_reservations(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_channel public.order_channel;
begin
  select channel into v_channel from public.orders where id = p_order;
  for r in
    select * from public.inventory_reservations
    where order_id = p_order and status = 'active'
    order by variant_id, location_id
    for update
  loop
    perform private.apply_movement(r.variant_id, r.location_id, -r.quantity,
      case when v_channel = 'pos' then 'sale_pos'::public.movement_type else 'sale_online'::public.movement_type end,
      'Venta confirmada', 'order', p_order, r.quantity);
    update public.inventory_reservations set status = 'consumed' where id = r.id;
  end loop;
end $$;

create or replace function public.update_order_status(p_order uuid, p_status public.order_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_from public.order_status;
begin
  if p_status = 'cancelled' and not private.has_permission('orders.cancel') then
    raise exception 'No autorizado para cancelar' using errcode = '42501';
  elsif p_status in ('paid', 'refunded') then
    raise exception 'Este estado lo asigna la verificación de pagos';
  elsif not private.has_permission('orders.update_status') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select status into v_from from public.orders where id = p_order for update;
  if v_from is null then raise exception 'Pedido no encontrado'; end if;
  if not private.order_transition_allowed(v_from, p_status) then
    raise exception 'No se puede pasar de % a %', v_from, p_status;
  end if;
  perform set_config('app.status_note', coalesce(p_note, ''), true);
  update public.orders set status = p_status where id = p_order;
  if p_status = 'cancelled' then
    perform private.release_reservations(null, p_order);
  end if;
end $$;

-- Devoluciones, favoritos y reseñas ------------------------------------------------------------
create table public.returns (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  customer_id uuid references public.customers (id) on delete set null,
  status public.return_status not null default 'requested',
  reason text not null,
  resolution_note text,
  resolved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger returns_updated_at before update on public.returns
  for each row execute function private.set_updated_at();

create table public.return_items (
  return_id uuid not null references public.returns (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity int not null check (quantity > 0),
  restock boolean not null default false,
  primary key (return_id, order_item_id)
);

create table public.favorites (
  customer_id uuid not null references public.customers (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, product_id)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  order_item_id uuid not null unique references public.order_items (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  title text check (char_length(title) <= 120),
  body text check (char_length(body) <= 4000),
  status public.review_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger reviews_updated_at before update on public.reviews
  for each row execute function private.set_updated_at();

-- Una reseña solo se permite tras una compra entregada del mismo producto.
create or replace function private.is_valid_review_purchase(p_order_item uuid, p_product uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = p_order_item and oi.product_id = p_product
      and o.customer_id = private.current_customer_id() and o.status = 'delivered'
  )
$$;

-- Pagos ------------------------------------------------------------------------------------
create table public.payment_methods_config (
  key text primary key check (key in ('cash', 'yape', 'plin', 'card', 'transfer', 'mercadopago')),
  label text not null,
  enabled boolean not null default false,
  is_test_mode boolean not null default true,
  is_manual boolean not null default true,
  available_online boolean not null default false,
  available_pos boolean not null default true,
  instructions text,
  settings jsonb not null default '{}', -- nunca secretos: estos van en variables de entorno
  updated_at timestamptz not null default now()
);
insert into public.payment_methods_config (key, label, enabled, is_manual, available_online, available_pos) values
  ('cash', 'Efectivo', true, true, false, true),
  ('yape', 'Yape', false, true, true, true),
  ('plin', 'Plin', false, true, true, true),
  ('transfer', 'Transferencia bancaria', false, true, true, true),
  ('card', 'Tarjeta (POS físico)', false, true, false, true),
  ('mercadopago', 'Mercado Pago (pendiente de cuenta)', false, false, true, false);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  kind public.payment_kind not null default 'full',
  provider text not null default 'manual',
  method text not null references public.payment_methods_config (key),
  amount_cents bigint not null check (amount_cents > 0),
  currency char(3) not null check (currency in ('PEN', 'USD', 'EUR')),
  status public.payment_status not null default 'pending',
  is_test boolean not null default false,
  provider_payment_id text,
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  evidence_path text, -- captura de Yape/Plin: solo evidencia, nunca aprobación automática
  operation_code text,
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  rejection_reason text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_payment_id)
);
create index payments_order_idx on public.payments (order_id);
create index payments_pending_idx on public.payments (status) where status = 'pending_verification';
create trigger payments_updated_at before update on public.payments
  for each row execute function private.set_updated_at();

create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  payment_id uuid references public.payments (id) on delete set null,
  payload jsonb not null,
  signature_valid boolean not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id) -- idempotencia de webhooks
);

-- El cliente informa un pago manual (Yape, Plin, transferencia). Queda pendiente de verificación.
create or replace function public.submit_manual_payment(
  p_order uuid, p_method text, p_amount_cents bigint, p_operation_code text default null,
  p_evidence_path text default null, p_kind public.payment_kind default 'full'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_order public.orders; v_id uuid;
begin
  select * into v_order from public.orders where id = p_order;
  if v_order.id is null or v_order.customer_id is distinct from private.current_customer_id() then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  if not exists (select 1 from public.payment_methods_config where key = p_method and enabled and is_manual and available_online) then
    raise exception 'Método de pago no disponible';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path, '/', 1) <> auth.uid()::text then
    raise exception 'Archivo de comprobante no válido';
  end if;
  insert into public.payments (order_id, kind, method, amount_cents, currency, status, operation_code, evidence_path, is_test)
  values (p_order, p_kind, p_method, p_amount_cents, v_order.currency, 'pending_verification', p_operation_code, p_evidence_path, v_order.is_test)
  returning id into v_id;
  perform private.notify_permission('payments.verify', 'payment_pending', 'Pago por verificar',
    'Pedido ' || v_order.number, '/admin/pagos', jsonb_build_object('payment_id', v_id));
  return v_id;
end $$;

-- Verificación humana de pagos manuales.
create or replace function public.verify_manual_payment(p_payment uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; v_order public.orders; v_paid bigint;
begin
  if not private.has_permission('payments.verify') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v_pay from public.payments where id = p_payment for update;
  if v_pay.status not in ('pending', 'pending_verification') then raise exception 'Este pago ya fue procesado'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Indica el motivo del rechazo'; end if;

  update public.payments
  set status = case when p_approve then 'approved'::public.payment_status else 'rejected'::public.payment_status end,
      verified_by = auth.uid(), verified_at = now(), rejection_reason = p_reason
  where id = p_payment;

  if p_approve then
    select * into v_order from public.orders where id = v_pay.order_id for update;
    select coalesce(sum(amount_cents), 0) into v_paid from public.payments where order_id = v_order.id and status = 'approved';
    perform private.on_payment_approved(v_order.id, v_paid);
  end if;
end $$;

-- Reglas al aprobar un pago (se amplía en la migración de personalizaciones).
create or replace function private.on_payment_approved(p_order uuid, p_paid_cents bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order;
  if v_order.status = 'pending_payment' and p_paid_cents >= v_order.total_cents then
    perform set_config('app.status_note', 'Pago verificado', true);
    update public.orders set status = 'paid' where id = p_order;
    perform private.consume_order_reservations(p_order);
    perform private.notify_permission('orders.view', 'order_paid', 'Pedido pagado', 'Pedido ' || v_order.number, '/admin/pedidos', jsonb_build_object('order_id', p_order));
  end if;
end $$;

grant execute on all functions in schema private to anon, authenticated, service_role;
revoke execute on function private.consume_order_reservations(uuid) from anon, authenticated;
revoke execute on function private.on_payment_approved(uuid, bigint) from anon, authenticated;
revoke execute on function private.handle_new_user() from anon, authenticated;

-- RLS ------------------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.addresses enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_notes enable row level security;
alter table public.order_status_history enable row level security;
alter table public.returns enable row level security;
alter table public.return_items enable row level security;
alter table public.favorites enable row level security;
alter table public.reviews enable row level security;
alter table public.payment_methods_config enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;

create policy "clientes: propio o personal" on public.customers for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.has_permission('customers.view')));
create policy "clientes: editar propio" on public.customers for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy "clientes: personal gestiona" on public.customers for update to authenticated
  using ((select private.has_permission('customers.manage'))) with check ((select private.has_permission('customers.manage')));

create policy "direcciones: propias" on public.addresses for all to authenticated
  using (customer_id = (select private.current_customer_id())) with check (customer_id = (select private.current_customer_id()));
create policy "direcciones: personal" on public.addresses for select to authenticated
  using ((select private.has_permission('customers.view')));

create policy "carritos: propios" on public.carts for select to authenticated
  using (customer_id = (select private.current_customer_id()));
create policy "carritos: crear propio" on public.carts for insert to authenticated
  with check (customer_id = (select private.current_customer_id()) and token_hash is null);
create policy "líneas de carrito: propias" on public.cart_items for select to authenticated
  using (cart_id in (select id from public.carts where customer_id = (select private.current_customer_id())));

create policy "pedidos: propios o personal" on public.orders for select to authenticated
  using (customer_id = (select private.current_customer_id()) or (select private.has_permission('orders.view')));
create policy "líneas de pedido: propias o personal" on public.order_items for select to authenticated
  using (order_id in (select id from public.orders where customer_id = (select private.current_customer_id()))
    or (select private.has_permission('orders.view')));
create policy "notas internas: personal" on public.order_notes for select to authenticated
  using ((select private.has_permission('orders.notes')));
create policy "notas internas: crear" on public.order_notes for insert to authenticated
  with check ((select private.has_permission('orders.notes')) and author_id = (select auth.uid()));
create policy "historial de pedido: propio o personal" on public.order_status_history for select to authenticated
  using (order_id in (select id from public.orders where customer_id = (select private.current_customer_id()))
    or (select private.has_permission('orders.view')));

create policy "devoluciones: propias o personal" on public.returns for select to authenticated
  using (customer_id = (select private.current_customer_id()) or (select private.has_permission('returns.manage')));
create policy "devoluciones: solicitar" on public.returns for insert to authenticated
  with check (customer_id = (select private.current_customer_id()) and status = 'requested'
    and order_id in (select id from public.orders where customer_id = (select private.current_customer_id()) and status = 'delivered'));
create policy "devoluciones: personal gestiona" on public.returns for update to authenticated
  using ((select private.has_permission('returns.manage'))) with check ((select private.has_permission('returns.manage')));
create policy "líneas de devolución: propias o personal" on public.return_items for select to authenticated
  using (return_id in (select id from public.returns where customer_id = (select private.current_customer_id()))
    or (select private.has_permission('returns.manage')));
create policy "líneas de devolución: solicitar" on public.return_items for insert to authenticated
  with check (return_id in (select id from public.returns where customer_id = (select private.current_customer_id()) and status = 'requested'));

create policy "favoritos: propios" on public.favorites for all to authenticated
  using (customer_id = (select private.current_customer_id())) with check (customer_id = (select private.current_customer_id()));

create policy "reseñas: aprobadas, propias o personal" on public.reviews for select to anon, authenticated
  using (status = 'approved' or customer_id = (select private.current_customer_id()) or (select private.has_permission('catalog.manage')));
create policy "reseñas: tras compra válida" on public.reviews for insert to authenticated
  with check (customer_id = (select private.current_customer_id()) and status = 'pending'
    and (select private.is_valid_review_purchase(order_item_id, product_id)));
create policy "reseñas: moderación" on public.reviews for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "métodos de pago: lectura pública" on public.payment_methods_config for select to anon, authenticated using (true);
create policy "métodos de pago: dueño" on public.payment_methods_config for update to authenticated
  using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));

create policy "pagos: propios o personal" on public.payments for select to authenticated
  using (order_id in (select id from public.orders where customer_id = (select private.current_customer_id()))
    or (select private.has_permission('payments.view')));
create policy "eventos de pago: personal" on public.payment_events for select to authenticated
  using ((select private.has_permission('payments.view')));

create trigger audit_orders after update on public.orders
  for each row execute function private.audit_row();
create trigger audit_payments after insert or update on public.payments
  for each row execute function private.audit_row();
create trigger payment_events_immutable before update of payload, signature_valid or delete on public.payment_events
  for each row execute function private.forbid_change();
