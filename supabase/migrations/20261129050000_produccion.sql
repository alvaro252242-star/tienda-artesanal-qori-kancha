-- Fase 7 · parte 2 · Producción artesanal: órdenes de producción con avances y fotos, e ingreso aprobado al stock.
-- Una orden puede reponer un producto del catálogo (entra al inventario al aprobarla)
-- o fabricar un pedido personalizado (el cliente ve las fotos que el taller decide compartir).

create type public.production_status as enum ('planned', 'in_progress', 'quality_check', 'done', 'cancelled');
create sequence public.production_number_seq start 1001;

create table public.production_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('PR-' || nextval('public.production_number_seq')),
  title text not null check (char_length(title) between 2 and 200),
  variant_id uuid references public.product_variants (id) on delete restrict,
  custom_request_id uuid references public.custom_requests (id) on delete restrict,
  quantity int not null check (quantity between 1 and 100000),
  location_id uuid references public.inventory_locations (id) on delete restrict,
  assigned_to uuid references public.employees (id) on delete set null,
  status public.production_status not null default 'planned',
  due_date date,
  notes text check (char_length(notes) <= 2000),
  cost_cents bigint check (cost_cents >= 0),
  received_qty int check (received_qty >= 0),
  received_by uuid references auth.users (id) on delete set null,
  received_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (variant_id is null or location_id is not null)
);
create index production_orders_status_idx on public.production_orders (status, due_date);
create index production_orders_request_idx on public.production_orders (custom_request_id) where custom_request_id is not null;
create trigger production_orders_updated_at before update on public.production_orders
  for each row execute function private.set_updated_at();
create trigger audit_production_orders after insert or update or delete on public.production_orders
  for each row execute function private.audit_row();

create table public.production_updates (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null references public.production_orders (id) on delete cascade,
  body text check (char_length(body) <= 2000),
  image_path text check (char_length(image_path) <= 300),
  shared_with_customer boolean not null default false,
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (body is not null or image_path is not null)
);
create index production_updates_order_idx on public.production_updates (production_id, created_at);

alter table public.production_orders enable row level security;
alter table public.production_updates enable row level security;

create policy "producción: ver" on public.production_orders for select to authenticated
  using ((select private.has_permission('production.view')));
create policy "avances: ver personal" on public.production_updates for select to authenticated
  using ((select private.has_permission('production.view')));
-- El cliente ve los avances compartidos de su pedido personalizado (sin ver la orden interna).
create or replace function private.production_request(p_production uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select custom_request_id from public.production_orders where id = p_production
$$;
revoke execute on function private.production_request(uuid) from public, anon;
grant execute on function private.production_request(uuid) to authenticated;
create policy "avances: cliente ve lo compartido" on public.production_updates for select to authenticated
  using (shared_with_customer and private.owns_custom_request(private.production_request(production_id)));
-- Fotos del avance: carpeta requests/<solicitud>/... cuando la orden es de un personalizado.
create policy "producción: cliente ve fotos compartidas" on storage.objects for select to authenticated
  using (bucket_id = 'production' and private.path_part(name, 1) = 'requests'
    and (select private.owns_custom_request(private.try_uuid(private.path_part(name, 2))))
    and exists (select 1 from public.production_updates u where u.image_path = name and u.shared_with_customer));

-- Avanza la solicitud personalizada vinculada cuando el taller avanza.
create or replace function private.sync_custom_from_production(p_request uuid, p_status public.production_status)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_from public.custom_request_status;
  v_to public.custom_request_status;
begin
  if p_request is null then return; end if;
  select status into v_from from public.custom_requests where id = p_request for update;
  v_to := case p_status when 'in_progress' then 'in_production' when 'quality_check' then 'quality_check' when 'done' then 'finished' end;
  if v_to is null or v_from = v_to or not private.custom_transition_allowed(v_from, v_to) then return; end if;
  perform private.set_custom_status(p_request, v_to, 'Actualizado desde el taller');
  perform private.notify_customer_of_request(p_request, 'custom_request_status', 'Tu pedido personalizado cambió de estado');
end $$;
revoke execute on function private.sync_custom_from_production(uuid, public.production_status) from public, anon, authenticated;

create or replace function public.create_production_order(
  p_title text, p_quantity int, p_variant uuid default null, p_location uuid default null,
  p_request uuid default null, p_assigned uuid default null, p_due date default null, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_permission('production.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_variant is null and p_request is null then raise exception 'Elige el producto a reponer o el pedido personalizado'; end if;
  if p_variant is not null and p_location is null then raise exception 'Elige a qué ubicación entra lo producido'; end if;
  if p_variant is not null and not exists (
    select 1 from public.product_variants v join public.products p on p.id = v.product_id
    where v.id = p_variant and p.product_type in ('stock', 'unique')) then
    raise exception 'Ese producto no lleva control de stock';
  end if;
  if p_request is not null and not exists (
    select 1 from public.custom_requests where id = p_request and status in ('approved', 'in_production', 'quality_check')) then
    raise exception 'El pedido personalizado debe estar aprobado (con anticipo verificado) para producirse';
  end if;
  insert into public.production_orders (title, quantity, variant_id, location_id, custom_request_id, assigned_to, due_date, notes)
  values (trim(p_title), p_quantity, p_variant, p_location, p_request, p_assigned, p_due, nullif(trim(p_notes), ''))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.update_production_status(p_order uuid, p_status public.production_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.production_orders;
begin
  if not private.has_permission('production.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into o from public.production_orders where id = p_order for update;
  if o.id is null then raise exception 'Orden no encontrada'; end if;
  if p_status = 'done' then raise exception 'La orden se cierra al aprobar su ingreso'; end if;
  if not ((o.status = 'planned' and p_status in ('in_progress', 'cancelled'))
       or (o.status = 'in_progress' and p_status in ('quality_check', 'cancelled'))
       or (o.status = 'quality_check' and p_status in ('in_progress', 'cancelled'))) then
    raise exception 'No se puede pasar de % a %', o.status, p_status;
  end if;
  update public.production_orders set status = p_status where id = p_order;
  if nullif(trim(p_note), '') is not null then
    insert into public.production_updates (production_id, body) values (p_order, trim(p_note));
  end if;
  perform private.sync_custom_from_production(o.custom_request_id, p_status);
end $$;

-- Aprobación final: lo producido entra al inventario (si repone un producto) y la orden queda terminada.
create or replace function public.approve_production(p_order uuid, p_quantity int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.production_orders;
  v_qty int;
begin
  if not private.has_permission('production.approve') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into o from public.production_orders where id = p_order for update;
  if o.id is null then raise exception 'Orden no encontrada'; end if;
  if o.status <> 'quality_check' then raise exception 'Primero pasa la orden a control de calidad'; end if;
  v_qty := coalesce(p_quantity, o.quantity);
  if v_qty < 0 or v_qty > o.quantity then raise exception 'La cantidad aprobada debe estar entre 0 y %', o.quantity; end if;
  if o.variant_id is not null and v_qty > 0 then
    perform private.apply_movement(o.variant_id, o.location_id, v_qty, 'production_in', 'Producción ' || o.number, 'production', o.id);
  end if;
  update public.production_orders set status = 'done', received_qty = v_qty, received_by = auth.uid(), received_at = now() where id = p_order;
  perform private.sync_custom_from_production(o.custom_request_id, 'done');
end $$;

-- Avance con texto y/o foto ya subida al bucket "production".
create or replace function public.add_production_update(p_order uuid, p_body text default null, p_image text default null, p_share boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  o public.production_orders;
  v_id uuid;
  v_prefix text;
begin
  if not private.has_permission('production.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into o from public.production_orders where id = p_order;
  if o.id is null then raise exception 'Orden no encontrada'; end if;
  if nullif(trim(p_body), '') is null and p_image is null then raise exception 'Escribe un comentario o sube una foto'; end if;
  v_prefix := case when o.custom_request_id is not null then 'requests/' || o.custom_request_id || '/' || o.id || '/' else 'orders/' || o.id || '/' end;
  if p_image is not null and (left(p_image, char_length(v_prefix)) <> v_prefix or p_image like '%..%') then
    raise exception 'Ruta de foto no válida';
  end if;
  if coalesce(p_share, false) and o.custom_request_id is null then raise exception 'Solo se comparten avances de pedidos personalizados'; end if;
  insert into public.production_updates (production_id, body, image_path, shared_with_customer)
  values (p_order, nullif(trim(p_body), ''), p_image, coalesce(p_share, false)) returning id into v_id;
  if coalesce(p_share, false) then
    perform private.notify_customer_of_request(o.custom_request_id, 'custom_progress', 'Hay un nuevo avance de tu pieza');
  end if;
  return v_id;
end $$;

revoke execute on function public.create_production_order(text, int, uuid, uuid, uuid, uuid, date, text) from public, anon;
revoke execute on function public.update_production_status(uuid, public.production_status, text) from public, anon;
revoke execute on function public.approve_production(uuid, int) from public, anon;
revoke execute on function public.add_production_update(uuid, text, text, boolean) from public, anon;
grant execute on function public.create_production_order(text, int, uuid, uuid, uuid, uuid, date, text) to authenticated;
grant execute on function public.update_production_status(uuid, public.production_status, text) to authenticated;
grant execute on function public.approve_production(uuid, int) to authenticated;
grant execute on function public.add_production_update(uuid, text, text, boolean) to authenticated;
