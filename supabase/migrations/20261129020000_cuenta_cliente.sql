-- Fase 4 · Cuenta del cliente: perfil, direcciones, favoritos, reseñas y devoluciones.

-- Perfil: el cliente edita su nombre, teléfono, país y preferencias; nunca su correo, segmento ni marcas internas.
create or replace function private.guard_customer_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.has_permission('customers.manage') then return new; end if;
  if new.email is distinct from old.email or new.segment is distinct from old.segment
     or new.is_demo is distinct from old.is_demo or new.profile_id is distinct from old.profile_id then
    raise exception 'Solo puedes cambiar tu nombre, teléfono, país y preferencias';
  end if;
  return new;
end $$;
revoke execute on function private.guard_customer_update() from public, anon, authenticated;
create trigger customers_guard_update before update on public.customers
  for each row execute function private.guard_customer_update();

-- Direcciones: dejar una como predeterminada sin chocar con el índice único.
create or replace function public.set_default_address(p_address uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_customer uuid := private.current_customer_id();
begin
  if v_customer is null or not exists (select 1 from public.addresses where id = p_address and customer_id = v_customer) then
    raise exception 'Dirección no encontrada' using errcode = '42501';
  end if;
  update public.addresses set is_default = false where customer_id = v_customer and is_default and id <> p_address;
  update public.addresses set is_default = true where id = p_address;
end $$;
revoke execute on function public.set_default_address(uuid) from public, anon;
grant execute on function public.set_default_address(uuid) to authenticated;
alter table public.addresses add constraint addresses_text_lengths check (
  char_length(recipient) between 2 and 160 and char_length(line1) between 3 and 300 and char_length(city) between 2 and 120
  and coalesce(char_length(line2), 0) <= 300 and coalesce(char_length(label), 0) <= 60 and coalesce(char_length(phone), 0) <= 40
) not valid;
-- Máximo 10 direcciones por cliente.
create or replace function private.limit_addresses()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.addresses where customer_id = new.customer_id) >= 10 then
    raise exception 'Puedes guardar hasta 10 direcciones';
  end if;
  return new;
end $$;
revoke execute on function private.limit_addresses() from public, anon, authenticated;
create trigger addresses_limit before insert on public.addresses for each row execute function private.limit_addresses();

-- Favoritos: solo productos publicados.
create or replace function private.guard_favorite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.products where id = new.product_id and status = 'published' and is_listed) then
    raise exception 'Este producto no está disponible';
  end if;
  return new;
end $$;
revoke execute on function private.guard_favorite() from public, anon, authenticated;
create trigger favorites_guard before insert on public.favorites for each row execute function private.guard_favorite();

-- Reseñas -----------------------------------------------------------------------------------------
alter table public.reviews add constraint reviews_body_min check (body is null or char_length(trim(body)) >= 3) not valid;

create or replace function private.on_new_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_permission('catalog.manage', 'review_new', 'Nueva reseña por revisar',
    new.rating || ' estrellas', '/admin/resenas', jsonb_build_object('review_id', new.id));
  return new;
end $$;
revoke execute on function private.on_new_review() from public, anon, authenticated;
create trigger reviews_notify after insert on public.reviews for each row execute function private.on_new_review();

-- Reseñas aprobadas de un producto, con el nombre abreviado del autor (sin correo ni datos privados).
create or replace function public.product_reviews(p_product uuid, p_limit int default 20)
returns table (id uuid, rating smallint, title text, body text, author text, created_at timestamptz, avg_rating numeric, total int)
language sql stable security definer set search_path = '' as $$
  with ok as (
    select r.* from public.reviews r join public.products p on p.id = r.product_id
    where r.product_id = p_product and r.status = 'approved' and p.status = 'published'
  ), agg as (select round(avg(rating)::numeric, 1) a, count(*)::int n from ok)
  select ok.id, ok.rating, ok.title, ok.body,
    coalesce(nullif(split_part(trim(c.full_name), ' ', 1), ''), 'Cliente')
      || coalesce(' ' || nullif(left(split_part(trim(c.full_name), ' ', 2), 1), '') || '.', ''),
    ok.created_at, agg.a, agg.n
  from ok join public.customers c on c.id = ok.customer_id cross join agg
  order by ok.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;
grant execute on function public.product_reviews(uuid, int) to anon, authenticated;

-- Devoluciones ------------------------------------------------------------------------------------
alter table public.returns add constraint returns_reason_length check (char_length(trim(reason)) between 5 and 2000) not valid;

-- El cliente pide una devolución de productos de un pedido entregado, en un solo paso.
-- p_items: [{"order_item_id": "...", "quantity": 1}, ...]
create or replace function public.request_return(p_order uuid, p_items jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_return uuid;
  it record;
  v_avail int;
  v_count int := 0;
begin
  select * into v_order from public.orders where id = p_order for update;
  if v_order.id is null or v_order.customer_id is distinct from private.current_customer_id() then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  if v_order.status <> 'delivered' then raise exception 'Solo se pueden devolver pedidos entregados'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Cuéntanos el motivo de la devolución'; end if;
  if exists (select 1 from public.returns where order_id = p_order and status = 'requested') then
    raise exception 'Ya tienes una devolución en revisión para este pedido';
  end if;

  insert into public.returns (order_id, customer_id, reason) values (p_order, v_order.customer_id, trim(p_reason)) returning id into v_return;
  for it in
    select (e ->> 'order_item_id')::uuid oi, (e ->> 'quantity')::int q
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
  loop
    if it.q is null or it.q <= 0 then continue; end if;
    select oi.quantity - coalesce((
      select sum(ri.quantity) from public.return_items ri join public.returns r on r.id = ri.return_id
      where ri.order_item_id = oi.id and r.status <> 'rejected'), 0)
    into v_avail
    from public.order_items oi where oi.id = it.oi and oi.order_id = p_order;
    if v_avail is null then raise exception 'Producto no pertenece al pedido'; end if;
    if it.q > v_avail then raise exception 'Cantidad a devolver mayor a la comprada'; end if;
    insert into public.return_items (return_id, order_item_id, quantity) values (v_return, it.oi, it.q);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then raise exception 'Elige al menos un producto para devolver'; end if;

  perform private.notify_permission('returns.manage', 'return_requested', 'Solicitud de devolución',
    'Pedido ' || v_order.number, '/admin/devoluciones', jsonb_build_object('return_id', v_return));
  return v_return;
end $$;
revoke execute on function public.request_return(uuid, jsonb, text) from public, anon;
grant execute on function public.request_return(uuid, jsonb, text) to authenticated;

-- El personal resuelve: aprobar / rechazar → recibir (con reingreso opcional al stock) → reembolsado.
create or replace function public.resolve_return(p_return uuid, p_status public.return_status, p_note text default null, p_restock boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.returns;
  v_number text;
  v_profile uuid;
  v_loc uuid;
  it record;
begin
  if not private.has_permission('returns.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into r from public.returns where id = p_return for update;
  if r.id is null then raise exception 'Devolución no encontrada'; end if;
  if not ((r.status = 'requested' and p_status in ('approved', 'rejected'))
       or (r.status = 'approved' and p_status in ('received', 'rejected'))
       or (r.status = 'received' and p_status = 'refunded')) then
    raise exception 'No se puede pasar de % a %', r.status, p_status;
  end if;
  if p_status = 'rejected' and coalesce(trim(p_note), '') = '' then raise exception 'Indica el motivo del rechazo'; end if;
  if p_status = 'refunded' and not private.has_permission('payments.refund') then
    raise exception 'Registrar reembolsos requiere el permiso de reembolsos' using errcode = '42501';
  end if;

  if p_status = 'received' and p_restock then
    select id into v_loc from public.inventory_locations where code = 'TIENDA' and is_active;
    if v_loc is null then select id into v_loc from public.inventory_locations where is_active order by created_at limit 1; end if;
    for it in
      select ri.order_item_id, ri.quantity, oi.variant_id from public.return_items ri
      join public.order_items oi on oi.id = ri.order_item_id where ri.return_id = p_return and oi.variant_id is not null
    loop
      perform private.apply_movement(it.variant_id, v_loc, it.quantity, 'return', 'Devolución recibida', 'return', p_return);
      update public.return_items set restock = true where return_id = p_return and order_item_id = it.order_item_id;
    end loop;
  end if;

  update public.returns set status = p_status, resolution_note = coalesce(nullif(trim(p_note), ''), resolution_note), resolved_by = auth.uid()
  where id = p_return;

  select o.number, c.profile_id into v_number, v_profile
  from public.orders o left join public.customers c on c.id = o.customer_id where o.id = r.order_id;
  if v_profile is not null then
    insert into public.notifications (recipient_id, type, title, body, link, data)
    values (v_profile, 'return_' || p_status::text, 'Tu devolución cambió de estado', 'Pedido ' || v_number,
            '/cuenta/devoluciones', jsonb_build_object('return_id', p_return));
  end if;
end $$;
revoke execute on function public.resolve_return(uuid, public.return_status, text, boolean) from public, anon;
grant execute on function public.resolve_return(uuid, public.return_status, text, boolean) to authenticated;

-- Las devoluciones se crean solo con request_return (valida cantidades y pedido).
drop policy if exists "devoluciones: solicitar" on public.returns;
drop policy if exists "líneas de devolución: solicitar" on public.return_items;
drop policy if exists "devoluciones: personal gestiona" on public.returns;
