-- Fase 2 · 04 · Inventario único con movimientos auditables y reservas temporales
-- Todo cambio de stock pasa por funciones que bloquean filas (FOR UPDATE).

create type public.location_kind as enum ('store', 'warehouse', 'workshop');
create type public.movement_type as enum (
  'purchase', 'production_in', 'sale_online', 'sale_pos', 'return',
  'adjustment', 'transfer_out', 'transfer_in', 'count_correction'
);
create type public.reservation_status as enum ('active', 'consumed', 'released');

create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{2,20}$'),
  name text not null,
  kind public.location_kind not null default 'store',
  sells_online boolean not null default true,
  sells_pos boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger inventory_locations_updated_at before update on public.inventory_locations
  for each row execute function private.set_updated_at();

alter table public.employees
  add constraint employees_default_location_fk
  foreign key (default_location_id) references public.inventory_locations (id) on delete set null;

create table public.inventory (
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  on_hand int not null default 0 check (on_hand >= 0),
  reserved int not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  primary key (variant_id, location_id),
  check (reserved <= on_hand)
);
create index inventory_location_idx on public.inventory (location_id);

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity int not null check (quantity <> 0),
  type public.movement_type not null,
  reference_type text,
  reference_id uuid,
  reason text,
  performed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index inventory_movements_variant_idx on public.inventory_movements (variant_id, created_at desc);
create index inventory_movements_actor_idx on public.inventory_movements (performed_by, created_at desc);
create trigger inventory_movements_immutable before update or delete on public.inventory_movements
  for each row execute function private.forbid_change();

create table public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity int not null check (quantity > 0),
  cart_id uuid,  -- FK en la migración de pedidos
  order_id uuid, -- FK en la migración de pedidos
  status public.reservation_status not null default 'active',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cart_id is not null or order_id is not null)
);
create index inventory_reservations_active_idx on public.inventory_reservations (expires_at) where status = 'active';
create index inventory_reservations_cart_idx on public.inventory_reservations (cart_id) where status = 'active';
create index inventory_reservations_order_idx on public.inventory_reservations (order_id) where status = 'active';
create trigger inventory_reservations_updated_at before update on public.inventory_reservations
  for each row execute function private.set_updated_at();

-- Núcleo: aplica un movimiento con la fila bloqueada. Uso interno.
create or replace function private.apply_movement(
  p_variant uuid, p_location uuid, p_quantity int, p_type public.movement_type,
  p_reason text, p_reference_type text default null, p_reference_id uuid default null,
  p_consume_reserved int default 0
) returns public.inventory language plpgsql security definer set search_path = '' as $$
declare inv public.inventory;
begin
  insert into public.inventory (variant_id, location_id) values (p_variant, p_location)
  on conflict do nothing;

  select * into inv from public.inventory
  where variant_id = p_variant and location_id = p_location
  for update;

  if p_quantity < 0 and (inv.on_hand - inv.reserved + p_consume_reserved) < -p_quantity then
    raise exception 'Stock insuficiente: disponible %, solicitado %', inv.on_hand - inv.reserved, -p_quantity
      using errcode = 'P0001', hint = 'insufficient_stock';
  end if;

  update public.inventory
  set on_hand = on_hand + p_quantity,
      reserved = reserved - p_consume_reserved,
      updated_at = now()
  where variant_id = p_variant and location_id = p_location
  returning * into inv;

  insert into public.inventory_movements (variant_id, location_id, quantity, type, reference_type, reference_id, reason, performed_by)
  values (p_variant, p_location, p_quantity, p_type, p_reference_type, p_reference_id, p_reason, auth.uid());

  return inv;
end $$;

-- Entradas, salidas y ajustes manuales (requiere inventory.adjust y un motivo).
create or replace function public.register_inventory_movement(
  p_variant uuid, p_location uuid, p_quantity int, p_type public.movement_type, p_reason text
) returns public.inventory language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('inventory.adjust') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_type not in ('purchase', 'adjustment', 'return', 'count_correction') then
    raise exception 'Este tipo de movimiento se registra desde su propio proceso (ventas, producción o transferencias)';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Indica el motivo del movimiento';
  end if;
  return private.apply_movement(p_variant, p_location, p_quantity, p_type, p_reason);
end $$;

create or replace function public.transfer_inventory(
  p_variant uuid, p_from uuid, p_to uuid, p_quantity int, p_reason text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ref uuid := gen_random_uuid();
begin
  if not private.has_permission('inventory.transfer') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_quantity <= 0 or p_from = p_to then raise exception 'Transferencia inválida'; end if;
  -- Bloqueo en orden estable para evitar interbloqueos.
  perform 1 from public.inventory
  where variant_id = p_variant and location_id in (p_from, p_to)
  order by location_id for update;
  perform private.apply_movement(p_variant, p_from, -p_quantity, 'transfer_out', p_reason, 'transfer', v_ref);
  perform private.apply_movement(p_variant, p_to, p_quantity, 'transfer_in', p_reason, 'transfer', v_ref);
  return v_ref;
end $$;

-- Libera reservas vencidas (programada cada minuto).
create or replace function private.release_expired_reservations()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select * from public.inventory_reservations
    where status = 'active' and expires_at < now()
    order by variant_id, location_id
    for update skip locked
  loop
    update public.inventory set reserved = reserved - r.quantity, updated_at = now()
    where variant_id = r.variant_id and location_id = r.location_id;
    update public.inventory_reservations set status = 'released' where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Libera las reservas activas de un carrito o pedido. Uso interno.
create or replace function private.release_reservations(p_cart uuid, p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select * from public.inventory_reservations
    where status = 'active' and ((p_cart is not null and cart_id = p_cart) or (p_order is not null and order_id = p_order))
    order by variant_id, location_id
    for update
  loop
    update public.inventory set reserved = reserved - r.quantity, updated_at = now()
    where variant_id = r.variant_id and location_id = r.location_id;
    update public.inventory_reservations set status = 'released' where id = r.id;
  end loop;
end $$;

-- Disponibilidad pública (solo ubicaciones que venden online, sin costos).
create or replace function public.get_availability(p_variants uuid[])
returns table (variant_id uuid, available int) language sql stable security definer set search_path = '' as $$
  select v.id, coalesce(sum(i.on_hand - i.reserved) filter (where l.sells_online and l.is_active), 0)::int
  from public.product_variants v
  left join public.inventory i on i.variant_id = v.id
  left join public.inventory_locations l on l.id = i.location_id
  where v.id = any (p_variants)
    and (private.product_is_public(v.product_id) or private.has_permission('inventory.view'))
  group by v.id
$$;

-- Alertas de stock bajo y agotados (para paneles).
create or replace view public.inventory_alerts with (security_invoker = true) as
select v.id as variant_id, v.sku, p.name as product_name, v.min_stock,
       coalesce(sum(i.on_hand - i.reserved), 0)::int as available,
       case when coalesce(sum(i.on_hand - i.reserved), 0) <= 0 then 'out_of_stock' else 'low_stock' end as alert
from public.product_variants v
join public.products p on p.id = v.product_id
left join public.inventory i on i.variant_id = v.id
where v.is_active and p.status <> 'archived' and p.product_type in ('stock', 'unique')
group by v.id, v.sku, p.name, v.min_stock
having coalesce(sum(i.on_hand - i.reserved), 0) <= v.min_stock;

grant execute on all functions in schema private to anon, authenticated, service_role;
revoke execute on function private.apply_movement(uuid, uuid, int, public.movement_type, text, text, uuid, int) from anon, authenticated;
revoke execute on function private.release_expired_reservations() from anon, authenticated;
revoke execute on function private.release_reservations(uuid, uuid) from anon, authenticated;

-- RLS ------------------------------------------------------------------------------
alter table public.inventory_locations enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.inventory_reservations enable row level security;

create policy "ubicaciones: personal" on public.inventory_locations for select to authenticated
  using ((select private.is_staff()));
create policy "ubicaciones: dueño gestiona" on public.inventory_locations for all to authenticated
  using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));

-- Stock: solo lectura; se modifica únicamente con las funciones de arriba.
create policy "inventario: personal autorizado" on public.inventory for select to authenticated
  using ((select private.has_permission('inventory.view')));

create policy "movimientos: dueño, historial o propios" on public.inventory_movements for select to authenticated
  using ((select private.has_permission('inventory.history')) or performed_by = (select auth.uid()));

create policy "reservas: personal autorizado" on public.inventory_reservations for select to authenticated
  using ((select private.has_permission('inventory.view')));
