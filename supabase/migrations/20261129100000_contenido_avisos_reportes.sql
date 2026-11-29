-- Fase 10 · Contenido editable con versiones, avisos del panel y reportes de ventas.

-- 1. Contenido de la web por bloques ------------------------------------------------------------
-- Cada guardado crea una versión. La versión vigente de un bloque es la publicada más reciente
-- cuya fecha de publicación ya llegó (así se programan publicaciones). Nada se borra: es el historial.
create type public.cms_version_status as enum ('draft', 'published');

create table public.cms_versions (
  id uuid primary key default gen_random_uuid(),
  block_key text not null check (block_key in ('announcement', 'home_hero', 'home_sections', 'home_custom')),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 20000),
  status public.cms_version_status not null default 'draft',
  note text check (char_length(note) <= 200),
  publish_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (status = 'draft' or publish_at is not null)
);
create index cms_versions_current_idx on public.cms_versions (block_key, status, publish_at desc, created_at desc);
create trigger audit_cms_versions after insert or update or delete on public.cms_versions
  for each row execute function private.audit_row();

alter table public.cms_versions enable row level security;
create policy "contenido: personal de contenido" on public.cms_versions for select to authenticated
  using ((select private.has_permission('cms.edit')) or (select private.has_permission('cms.publish')));
-- Escritura solo por funciones.

-- Enlaces del contenido: rutas internas o https.
create or replace function private.cms_links_ok(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select not exists (
    select 1 from jsonb_path_query(p, 'strict $.**.href') h
    where jsonb_typeof(h) <> 'string' or not (h #>> '{}' ~ '^(/[^/]|/$|https://)')
  )
$$;

create or replace function public.cms_save_draft(p_key text, p_content jsonb, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_permission('cms.edit') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_key not in ('announcement', 'home_hero', 'home_sections', 'home_custom') then raise exception 'Bloque desconocido'; end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' then raise exception 'Contenido no válido'; end if;
  if not private.cms_links_ok(p_content) then raise exception 'Los enlaces deben ser rutas de la tienda (/...) o https://'; end if;
  insert into public.cms_versions (block_key, content, note) values (p_key, p_content, nullif(left(trim(p_note), 200), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Publica un borrador ahora o en una fecha futura (programado).
create or replace function public.cms_publish(p_version uuid, p_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.cms_versions;
begin
  if not private.has_permission('cms.publish') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v from public.cms_versions where id = p_version for update;
  if v.id is null then raise exception 'Versión no encontrada'; end if;
  if v.status <> 'draft' then raise exception 'Esa versión ya se publicó; guarda un borrador nuevo'; end if;
  if p_at is not null and p_at < now() - interval '1 minute' then raise exception 'La fecha de publicación ya pasó'; end if;
  update public.cms_versions set status = 'published', publish_at = coalesce(p_at, now()), published_by = auth.uid() where id = p_version;
end $$;

-- Cancela una publicación programada que aún no llega (vuelve a borrador).
create or replace function public.cms_unschedule(p_version uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('cms.publish') then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.cms_versions set status = 'draft', publish_at = null, published_by = null
  where id = p_version and status = 'published' and publish_at > now();
  if not found then raise exception 'Solo se cancelan publicaciones programadas que aún no salen'; end if;
end $$;

-- Lo que ve el público: la versión vigente de cada bloque.
create or replace function public.cms_current()
returns table (block_key text, content jsonb, version_id uuid, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (v.block_key) v.block_key, v.content, v.id, v.publish_at
  from public.cms_versions v
  where v.status = 'published' and v.publish_at <= now()
  order by v.block_key, v.publish_at desc, v.created_at desc
$$;

revoke execute on function public.cms_save_draft(text, jsonb, text) from public, anon;
revoke execute on function public.cms_publish(uuid, timestamptz) from public, anon;
revoke execute on function public.cms_unschedule(uuid) from public, anon;
grant execute on function public.cms_save_draft(text, jsonb, text) to authenticated;
grant execute on function public.cms_publish(uuid, timestamptz) to authenticated;
grant execute on function public.cms_unschedule(uuid) to authenticated;
grant execute on function public.cms_current() to anon, authenticated;

-- 2. Avisos del panel ----------------------------------------------------------------------------
create or replace function public.mark_all_notifications_read()
returns int language sql security definer set search_path = '' as $$
  with u as (
    update public.notifications set read_at = now() where recipient_id = auth.uid() and read_at is null returning 1
  ) select count(*)::int from u
$$;
revoke execute on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- 3. Reportes de ventas (permiso reports.view). Solo ventas reales: excluye pruebas y pedidos no cobrados.
create or replace function public.sales_report(p_from date, p_to date, p_group text)
returns table (label text, orders bigint, units bigint, revenue_cents bigint, currency char(3))
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('reports.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then raise exception 'Rango de fechas no válido (máximo 2 años)'; end if;
  if p_group not in ('product', 'category', 'channel', 'day', 'month') then raise exception 'Agrupación no válida'; end if;
  return query
  with sold as (
    select o.id as order_id, o.channel, o.currency, (o.created_at at time zone 'America/Lima') as at_lima,
           oi.product_id, oi.product_name, oi.quantity, oi.unit_price_cents * oi.quantity as line_cents
    from public.orders o join public.order_items oi on oi.order_id = o.id
    where not o.is_test and o.status in ('paid', 'preparing', 'shipped', 'in_transit', 'delivered')
      and (o.created_at at time zone 'America/Lima')::date between p_from and p_to
  )
  select g.label, count(distinct s.order_id)::bigint, sum(s.quantity)::bigint, sum(s.line_cents)::bigint, s.currency
  from sold s
  cross join lateral (select case p_group
      when 'product' then coalesce((select p.name from public.products p where p.id = s.product_id), s.product_name)
      when 'category' then coalesce((select c.name from public.products p join public.categories c on c.id = p.category_id where p.id = s.product_id), 'Sin categoría')
      when 'channel' then case s.channel when 'online' then 'Tienda online' when 'pos' then 'Tienda física (caja)' else 'Personalizados' end
      when 'day' then to_char(s.at_lima, 'YYYY-MM-DD')
      else to_char(s.at_lima, 'YYYY-MM') end as label) g
  group by g.label, s.currency
  order by case when p_group in ('day', 'month') then g.label end, sum(s.line_cents) desc;
end $$;
revoke execute on function public.sales_report(date, date, text) from public, anon;
grant execute on function public.sales_report(date, date, text) to authenticated;
