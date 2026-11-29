-- Fase 7 · parte 3 · Punto de venta (POS) con caja.
-- Una venta en caja descuenta el mismo stock que ve la tienda online, en la ubicación de la caja.
-- Los precios salen de la base, nunca del navegador. El descuento requiere pos.discount.

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity unique,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  status text not null default 'open' check (status in ('open', 'closed')),
  opening_cents bigint not null default 0 check (opening_cents >= 0),
  expected_cents bigint,
  counted_cents bigint check (counted_cents >= 0),
  note text check (char_length(note) <= 500),
  opened_by uuid references auth.users (id) on delete set null default auth.uid(),
  opened_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz
);
create unique index cash_sessions_one_open on public.cash_sessions (location_id) where status = 'open';

create table public.cash_movements (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.cash_sessions (id) on delete restrict,
  kind text not null check (kind in ('sale', 'void', 'cash_in', 'cash_out')),
  method text not null references public.payment_methods_config (key),
  amount_cents bigint not null check (amount_cents <> 0),
  order_id uuid references public.orders (id) on delete restrict,
  note text check (char_length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index cash_movements_session_idx on public.cash_movements (session_id, created_at);
create trigger cash_movements_immutable before update or delete on public.cash_movements
  for each row execute function private.forbid_change();

alter table public.orders add column if not exists cash_session_id uuid references public.cash_sessions (id) on delete restrict;

alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;
create policy "cajas: personal de caja" on public.cash_sessions for select to authenticated
  using ((select private.has_permission('pos.sell')) or (select private.has_permission('pos.cash')) or (select private.has_permission('finance.view')));
create policy "movimientos de caja: personal de caja" on public.cash_movements for select to authenticated
  using ((select private.has_permission('pos.cash')) or (select private.has_permission('finance.view'))
    or created_by = (select auth.uid()));
create trigger audit_cash_sessions after insert or update on public.cash_sessions
  for each row execute function private.audit_row();

-- Efectivo esperado en caja: apertura + ventas en efectivo + ingresos − retiros − anulaciones.
create or replace function private.cash_expected(p_session uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select s.opening_cents + coalesce((select sum(m.amount_cents) from public.cash_movements m
    where m.session_id = s.id and m.method = 'cash'), 0)
  from public.cash_sessions s where s.id = p_session
$$;
revoke execute on function private.cash_expected(uuid) from public, anon, authenticated;

create or replace function public.open_cash_session(p_location uuid, p_opening_cents bigint default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_permission('pos.cash') then raise exception 'Abrir caja requiere el permiso de caja' using errcode = '42501'; end if;
  if not exists (select 1 from public.inventory_locations where id = p_location and is_active and sells_pos) then
    raise exception 'Esta ubicación no vende en caja';
  end if;
  if coalesce(p_opening_cents, 0) < 0 then raise exception 'El monto inicial no puede ser negativo'; end if;
  if exists (select 1 from public.cash_sessions where location_id = p_location and status = 'open') then
    raise exception 'Ya hay una caja abierta en esta ubicación';
  end if;
  insert into public.cash_sessions (location_id, opening_cents) values (p_location, coalesce(p_opening_cents, 0)) returning id into v_id;
  return v_id;
end $$;

-- Ingreso o retiro de efectivo (por ejemplo, sencillo o pago a un proveedor), con motivo.
create or replace function public.cash_adjust(p_session uuid, p_amount_cents bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.cash_sessions;
begin
  if not private.has_permission('pos.cash') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into s from public.cash_sessions where id = p_session for update;
  if s.id is null or s.status <> 'open' then raise exception 'La caja no está abierta'; end if;
  if coalesce(p_amount_cents, 0) = 0 then raise exception 'Indica el monto'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Indica el motivo'; end if;
  if p_amount_cents < 0 and private.cash_expected(p_session) + p_amount_cents < 0 then
    raise exception 'No hay tanto efectivo en caja';
  end if;
  insert into public.cash_movements (session_id, kind, method, amount_cents, note)
  values (p_session, case when p_amount_cents > 0 then 'cash_in' else 'cash_out' end, 'cash', p_amount_cents, trim(p_note));
end $$;

create or replace function public.close_cash_session(p_session uuid, p_counted_cents bigint, p_note text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  s public.cash_sessions;
  v_expected bigint;
begin
  if not private.has_permission('pos.cash') then raise exception 'Cerrar caja requiere el permiso de caja' using errcode = '42501'; end if;
  select * into s from public.cash_sessions where id = p_session for update;
  if s.id is null or s.status <> 'open' then raise exception 'La caja no está abierta'; end if;
  if p_counted_cents is null or p_counted_cents < 0 then raise exception 'Indica cuánto efectivo contaste'; end if;
  v_expected := private.cash_expected(p_session);
  if p_counted_cents <> v_expected and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Hay una diferencia con lo esperado: explica el motivo en la nota';
  end if;
  update public.cash_sessions set status = 'closed', expected_cents = v_expected, counted_cents = p_counted_cents,
    note = nullif(trim(p_note), ''), closed_by = auth.uid(), closed_at = now()
  where id = p_session;
  return p_counted_cents - v_expected;
end $$;

-- Venta en caja.
-- p_items:    [{"variant_id": "...", "quantity": 1}, ...]
-- p_payments: [{"method": "cash", "amount_cents": 5000, "reference": "..."}, ...]
-- Con efectivo se puede pagar de más (el vuelto se calcula); con otros medios el monto debe ser exacto.
create or replace function public.pos_sale(
  p_session uuid, p_items jsonb, p_payments jsonb, p_discount_cents bigint default 0,
  p_customer_email text default null, p_customer_name text default null, p_is_test boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.cash_sessions;
  v_order uuid;
  v_number text;
  v_customer uuid;
  v_email text := lower(nullif(trim(p_customer_email), ''));
  v_subtotal bigint := 0;
  v_discount bigint := coalesce(p_discount_cents, 0);
  v_total bigint;
  v_paid bigint := 0;
  v_cash bigint := 0;
  v_change bigint := 0;
  v_currency char(3);
  it record;
  pm record;
  v record;
begin
  if not private.has_permission('pos.sell') then raise exception 'No autorizado para vender' using errcode = '42501'; end if;
  select * into s from public.cash_sessions where id = p_session for update;
  if s.id is null or s.status <> 'open' then raise exception 'Abre la caja antes de vender'; end if;
  if v_discount < 0 then raise exception 'Descuento no válido'; end if;
  if v_discount > 0 and not private.has_permission('pos.discount') then
    raise exception 'Aplicar descuentos requiere el permiso de descuentos' using errcode = '42501';
  end if;
  if coalesce(p_is_test, false) and not private.has_permission('settings.manage') then
    raise exception 'Solo el dueño registra ventas de prueba' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un producto';
  end if;

  -- Cliente opcional (para boleta o historial): se busca por correo o se crea como invitado.
  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El correo del cliente no es válido'; end if;
    select id into v_customer from public.customers where email = v_email order by (profile_id is not null) desc, created_at limit 1;
    if v_customer is null then
      insert into public.customers (email, full_name) values (v_email, nullif(trim(p_customer_name), '')) returning id into v_customer;
    end if;
  end if;

  insert into public.orders (customer_id, channel, status, currency, location_id, cash_session_id, is_test)
  values (v_customer, 'pos', 'pending_payment', 'PEN', s.location_id, s.id, coalesce(p_is_test, false))
  returning id, number into v_order, v_number;

  for it in
    select (e ->> 'variant_id')::uuid vid, sum((e ->> 'quantity')::int)::int q
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    if it.q is null or it.q <= 0 then raise exception 'Cantidad no válida'; end if;
    select pv.id, pv.sku, pv.price_cents, pv.currency, p.id pid, p.name, p.product_type, p.status
      into v from public.product_variants pv join public.products p on p.id = pv.product_id
    where pv.id = it.vid and pv.is_active;
    if v.id is null or v.status = 'archived' then raise exception 'Producto no disponible'; end if;
    if v.currency <> 'PEN' then raise exception 'La caja cobra en soles: el producto % tiene otro precio', v.sku; end if;
    v_currency := 'PEN';
    insert into public.order_items (order_id, variant_id, product_id, sku, product_name, unit_price_cents, quantity)
    values (v_order, v.id, v.pid, v.sku, v.name, v.price_cents, it.q);
    v_subtotal := v_subtotal + v.price_cents * it.q;
    if v.product_type in ('stock', 'unique') then
      perform private.apply_movement(v.id, s.location_id, -it.q, 'sale_pos', 'Venta en caja ' || v_number, 'order', v_order);
    end if;
  end loop;

  if v_discount > v_subtotal then raise exception 'El descuento es mayor que la venta'; end if;
  v_total := v_subtotal - v_discount;

  -- Primero se valida y suma; el vuelto se descuenta del efectivo antes de registrar los pagos.
  for pm in
    select e ->> 'method' m, (e ->> 'amount_cents')::bigint a
    from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) e
  loop
    if pm.a is null or pm.a <= 0 then continue; end if;
    if not exists (select 1 from public.payment_methods_config where key = pm.m and enabled and available_pos) then
      raise exception 'El medio de pago % no está activo en caja', pm.m;
    end if;
    if pm.m = 'cash' then v_cash := v_cash + pm.a; end if;
    v_paid := v_paid + pm.a;
  end loop;
  if v_paid < v_total then raise exception 'Falta cobrar: pagado %, total %', v_paid, v_total; end if;
  v_change := v_paid - v_total;
  if v_change > v_cash then raise exception 'Con tarjeta, Yape, Plin o transferencia el monto debe ser exacto'; end if;

  -- Efectivo: un solo pago por lo que realmente queda en caja (recibido menos vuelto).
  if v_cash - v_change > 0 then
    insert into public.payments (order_id, kind, provider, method, amount_cents, currency, status, is_test, verified_by, verified_at)
    values (v_order, 'full', 'pos', 'cash', v_cash - v_change, 'PEN', 'approved', coalesce(p_is_test, false), auth.uid(), now());
    insert into public.cash_movements (session_id, kind, method, amount_cents, order_id) values (s.id, 'sale', 'cash', v_cash - v_change, v_order);
  end if;
  for pm in
    select e ->> 'method' m, (e ->> 'amount_cents')::bigint a, nullif(trim(e ->> 'reference'), '') r
    from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) e
  loop
    if pm.a is null or pm.a <= 0 or pm.m = 'cash' then continue; end if;
    insert into public.payments (order_id, kind, provider, method, amount_cents, currency, status, is_test, operation_code, verified_by, verified_at)
    values (v_order, 'full', 'pos', pm.m, pm.a, 'PEN', 'approved', coalesce(p_is_test, false), left(pm.r, 80), auth.uid(), now());
    insert into public.cash_movements (session_id, kind, method, amount_cents, order_id) values (s.id, 'sale', pm.m, pm.a, v_order);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, discount_cents = v_discount, total_cents = v_total where id = v_order;
  perform set_config('app.status_note', 'Venta en caja', true);
  update public.orders set status = 'delivered' where id = v_order;
  perform set_config('app.status_note', '', true);
  return jsonb_build_object('order_id', v_order, 'number', v_number, 'total_cents', v_total, 'change_cents', v_change);
end $$;

-- Anular una venta de la caja abierta: devuelve el stock y registra la salida del dinero.
create or replace function public.pos_void_sale(p_order uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  s public.cash_sessions;
  it record;
begin
  if not private.has_permission('pos.refund') then raise exception 'Anular ventas requiere el permiso de devoluciones en caja' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Indica el motivo de la anulación'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.channel <> 'pos' then raise exception 'Venta no encontrada'; end if;
  if o.status in ('cancelled', 'refunded') then raise exception 'Esta venta ya fue anulada'; end if;
  select * into s from public.cash_sessions where id = o.cash_session_id for update;
  if s.status <> 'open' then raise exception 'Solo se anulan ventas de la caja abierta. Para otras, registra una devolución'; end if;
  if private.cash_expected(s.id) < coalesce((select sum(amount_cents) from public.payments where order_id = p_order and method = 'cash' and status = 'approved'), 0) then
    raise exception 'No hay suficiente efectivo en caja para devolver';
  end if;
  for it in select variant_id, quantity from public.order_items oi join public.products p on p.id = oi.product_id
    where oi.order_id = p_order and oi.variant_id is not null and p.product_type in ('stock', 'unique') order by variant_id
  loop
    perform private.apply_movement(it.variant_id, o.location_id, it.quantity, 'return', 'Anulación ' || o.number || ': ' || trim(p_reason), 'order', p_order);
  end loop;
  insert into public.cash_movements (session_id, kind, method, amount_cents, order_id, note)
  select s.id, 'void', p.method, -p.amount_cents, p_order, trim(p_reason) from public.payments p where p.order_id = p_order and p.status = 'approved';
  update public.payments set status = 'refunded' where order_id = p_order and status = 'approved';
  perform set_config('app.status_note', 'Anulada en caja: ' || trim(p_reason), true);
  update public.orders set status = 'refunded' where id = p_order;
  perform set_config('app.status_note', '', true);
end $$;

-- Productos que se pueden vender en una caja, con su stock disponible allí.
create or replace function public.pos_catalog(p_session uuid, p_search text default null)
returns table (variant_id uuid, product_name text, variant_title text, sku text, barcode text, price_cents bigint, available int, tracked boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_loc uuid;
  v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not private.has_permission('pos.sell') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select location_id into v_loc from public.cash_sessions where id = p_session and status = 'open';
  if v_loc is null then raise exception 'La caja no está abierta'; end if;
  return query
  select v.id, p.name, v.title, v.sku, v.barcode, v.price_cents,
    coalesce(i.on_hand - i.reserved, 0)::int, p.product_type in ('stock', 'unique')
  from public.product_variants v join public.products p on p.id = v.product_id
  left join public.inventory i on i.variant_id = v.id and i.location_id = v_loc
  where v.is_active and p.status = 'published' and v.currency = 'PEN' and p.product_type <> 'custom_special'
    and (v_q is null or v.barcode = v_q or v.sku ilike '%' || v_q || '%'
         or private.normalize_text(p.name) like '%' || private.normalize_text(v_q) || '%')
  order by (coalesce(i.on_hand - i.reserved, 0) > 0 or p.product_type not in ('stock', 'unique')) desc, p.name
  limit 60;
end $$;

revoke execute on function public.open_cash_session(uuid, bigint) from public, anon;
revoke execute on function public.cash_adjust(uuid, bigint, text) from public, anon;
revoke execute on function public.close_cash_session(uuid, bigint, text) from public, anon;
revoke execute on function public.pos_sale(uuid, jsonb, jsonb, bigint, text, text, boolean) from public, anon;
revoke execute on function public.pos_void_sale(uuid, text) from public, anon;
revoke execute on function public.pos_catalog(uuid, text) from public, anon;
grant execute on function public.open_cash_session(uuid, bigint) to authenticated;
grant execute on function public.cash_adjust(uuid, bigint, text) to authenticated;
grant execute on function public.close_cash_session(uuid, bigint, text) to authenticated;
grant execute on function public.pos_sale(uuid, jsonb, jsonb, bigint, text, text, boolean) to authenticated;
grant execute on function public.pos_void_sale(uuid, text) to authenticated;
grant execute on function public.pos_catalog(uuid, text) to authenticated;
