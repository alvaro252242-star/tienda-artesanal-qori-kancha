-- Fase 7 · parte 1 · Inventario avanzado: existencias por ubicación, búsqueda por código y conteos físicos.
-- El stock se sigue cambiando solo con private.apply_movement (filas bloqueadas y movimiento auditado).

-- Existencias de cada variante activa en cada ubicación activa (incluye ceros).
create or replace function public.inventory_stock(
  p_location uuid default null, p_search text default null, p_alerts_only boolean default false, p_limit int default 300
) returns table (
  variant_id uuid, product_id uuid, product_name text, variant_title text, sku text, barcode text, product_status text,
  location_id uuid, location_code text, location_name text, on_hand int, reserved int, available int,
  min_stock int, total_available int
) language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not private.has_permission('inventory.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  with base as (
    select v.id vid, p.id pid, p.name pname, v.title vtitle, v.sku vsku, v.barcode vbar, p.status::text pstatus,
      l.id lid, l.code lcode, l.name lname,
      coalesce(i.on_hand, 0) oh, coalesce(i.reserved, 0) rs, v.min_stock ms
    from public.product_variants v
    join public.products p on p.id = v.product_id
    cross join public.inventory_locations l
    left join public.inventory i on i.variant_id = v.id and i.location_id = l.id
    where v.is_active and l.is_active and p.status <> 'archived' and p.product_type in ('stock', 'unique')
      and (p_location is null or l.id = p_location)
      and (v_q is null or v.sku ilike '%' || v_q || '%' or v.barcode = v_q
           or private.normalize_text(p.name) like '%' || private.normalize_text(v_q) || '%')
  ), totals as (
    select b.*, sum(b.oh - b.rs) over (partition by b.vid)::int tot from base b
  )
  select t.vid, t.pid, t.pname, t.vtitle, t.vsku, t.vbar, t.pstatus, t.lid, t.lcode, t.lname,
    t.oh, t.rs, (t.oh - t.rs)::int, t.ms, t.tot
  from totals t
  where not coalesce(p_alerts_only, false) or t.tot <= t.ms
  order by (t.tot <= t.ms) desc, t.pname, t.vsku, t.lcode
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
end $$;

-- Lector de códigos: encuentra una variante por código de barras o SKU exacto.
create or replace function public.find_variant_by_code(p_code text)
returns table (variant_id uuid, product_id uuid, product_name text, variant_title text, sku text, price_cents bigint, currency char(3))
language plpgsql stable security definer set search_path = '' as $$
declare v_code text := trim(coalesce(p_code, ''));
begin
  if not (private.has_permission('inventory.view') or private.has_permission('pos.sell')) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
  select v.id, p.id, p.name, v.title, v.sku, v.price_cents, v.currency
  from public.product_variants v join public.products p on p.id = v.product_id
  where v.is_active and p.status <> 'archived' and (v.barcode = v_code or lower(v.sku) = lower(v_code))
  limit 1;
end $$;

-- Conteos físicos ----------------------------------------------------------------------------------
create table public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity unique,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  status text not null default 'open' check (status in ('open', 'applied', 'cancelled')),
  note text check (char_length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz
);
create unique index inventory_counts_one_open on public.inventory_counts (location_id) where status = 'open';

create table public.inventory_count_lines (
  count_id uuid not null references public.inventory_counts (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  counted int not null check (counted >= 0 and counted <= 1000000),
  expected int not null,
  difference int,
  counted_by uuid references auth.users (id) on delete set null,
  counted_at timestamptz not null default now(),
  primary key (count_id, variant_id)
);

alter table public.inventory_counts enable row level security;
alter table public.inventory_count_lines enable row level security;
create policy "conteos: personal de inventario" on public.inventory_counts for select to authenticated
  using ((select private.has_permission('inventory.count')) or (select private.has_permission('inventory.adjust')));
create policy "líneas de conteo: personal de inventario" on public.inventory_count_lines for select to authenticated
  using ((select private.has_permission('inventory.count')) or (select private.has_permission('inventory.adjust')));
create trigger audit_inventory_counts after insert or update or delete on public.inventory_counts
  for each row execute function private.audit_row();

create or replace function public.start_inventory_count(p_location uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_permission('inventory.count') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from public.inventory_locations where id = p_location and is_active) then
    raise exception 'Ubicación no encontrada';
  end if;
  if exists (select 1 from public.inventory_counts where location_id = p_location and status = 'open') then
    raise exception 'Ya hay un conteo abierto en esta ubicación';
  end if;
  insert into public.inventory_counts (location_id, note) values (p_location, nullif(trim(p_note), '')) returning id into v_id;
  return v_id;
end $$;

-- Guarda lo contado: [{"variant_id": "...", "counted": 3}, ...]. Se puede guardar varias veces.
create or replace function public.record_count_lines(p_count uuid, p_lines jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  c public.inventory_counts;
  it record;
  n int := 0;
begin
  if not private.has_permission('inventory.count') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into c from public.inventory_counts where id = p_count for update;
  if c.id is null then raise exception 'Conteo no encontrado'; end if;
  if c.status <> 'open' then raise exception 'Este conteo ya está cerrado'; end if;
  for it in
    select (e ->> 'variant_id')::uuid vid, (e ->> 'counted')::int q from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) e
  loop
    if it.q is null then continue; end if;
    if it.q < 0 then raise exception 'La cantidad contada no puede ser negativa'; end if;
    if not exists (select 1 from public.product_variants where id = it.vid) then raise exception 'Producto no encontrado'; end if;
    insert into public.inventory_count_lines (count_id, variant_id, counted, expected, counted_by)
    values (p_count, it.vid, it.q,
      coalesce((select on_hand from public.inventory where variant_id = it.vid and location_id = c.location_id), 0), auth.uid())
    on conflict (count_id, variant_id) do update
      set counted = excluded.counted, expected = excluded.expected, counted_by = excluded.counted_by, counted_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- Aplica el conteo: corrige cada producto a lo contado con un movimiento 'count_correction'.
create or replace function public.apply_inventory_count(p_count uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  c public.inventory_counts;
  l record;
  v_now int;
  v_res int;
  n int := 0;
begin
  if not private.has_permission('inventory.adjust') then
    raise exception 'Aplicar un conteo requiere el permiso de ajustes de inventario' using errcode = '42501';
  end if;
  select * into c from public.inventory_counts where id = p_count for update;
  if c.id is null then raise exception 'Conteo no encontrado'; end if;
  if c.status <> 'open' then raise exception 'Este conteo ya está cerrado'; end if;
  if not exists (select 1 from public.inventory_count_lines where count_id = p_count) then
    raise exception 'Aún no hay nada contado';
  end if;
  for l in
    select cl.*, v.sku from public.inventory_count_lines cl join public.product_variants v on v.id = cl.variant_id
    where cl.count_id = p_count order by cl.variant_id
  loop
    insert into public.inventory (variant_id, location_id) values (l.variant_id, c.location_id) on conflict do nothing;
    select on_hand, reserved into v_now, v_res from public.inventory
    where variant_id = l.variant_id and location_id = c.location_id for update;
    if l.counted < v_res then
      raise exception 'El producto % tiene % unidades reservadas por pedidos y se contaron %. Revisa los pedidos antes de aplicar', l.sku, v_res, l.counted;
    end if;
    if l.counted <> v_now then
      perform private.apply_movement(l.variant_id, c.location_id, l.counted - v_now, 'count_correction',
        'Conteo físico #' || c.number, 'count', p_count);
      n := n + 1;
    end if;
    update public.inventory_count_lines set difference = l.counted - v_now where count_id = p_count and variant_id = l.variant_id;
  end loop;
  update public.inventory_counts set status = 'applied', closed_by = auth.uid(), closed_at = now() where id = p_count;
  return n;
end $$;

create or replace function public.cancel_inventory_count(p_count uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('inventory.count') then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.inventory_counts set status = 'cancelled', closed_by = auth.uid(), closed_at = now()
  where id = p_count and status = 'open';
  if not found then raise exception 'Este conteo ya está cerrado'; end if;
end $$;

revoke execute on function public.inventory_stock(uuid, text, boolean, int) from public, anon;
revoke execute on function public.find_variant_by_code(text) from public, anon;
revoke execute on function public.start_inventory_count(uuid, text) from public, anon;
revoke execute on function public.record_count_lines(uuid, jsonb) from public, anon;
revoke execute on function public.apply_inventory_count(uuid) from public, anon;
revoke execute on function public.cancel_inventory_count(uuid) from public, anon;
grant execute on function public.inventory_stock(uuid, text, boolean, int) to authenticated;
grant execute on function public.find_variant_by_code(text) to authenticated;
grant execute on function public.start_inventory_count(uuid, text) to authenticated;
grant execute on function public.record_count_lines(uuid, jsonb) to authenticated;
grant execute on function public.apply_inventory_count(uuid) to authenticated;
grant execute on function public.cancel_inventory_count(uuid) to authenticated;
