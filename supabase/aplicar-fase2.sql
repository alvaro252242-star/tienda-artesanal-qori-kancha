-- Artesanías Qori Kancha · Fase 2 · Todas las migraciones en un solo archivo
-- Pegar completo en Supabase > SQL Editor > New query y presionar Run. Se ejecuta en una sola transacción.
begin;

-- ===== migrations/20261128220000_identidad_y_permisos.sql =====
-- Fase 2 · 01 · Base, identidad, roles y permisos
-- Ver docs/03-base-de-datos.md (secciones 1 y "Políticas RLS").

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists citext with schema extensions;

-- Esquema no expuesto por la API: funciones auxiliares de seguridad.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Normaliza texto para búsquedas (minúsculas y sin tildes). Inmutable para índices.
create or replace function private.normalize_text(t text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;

-- Roles ---------------------------------------------------------------------
create type public.app_role as enum ('owner', 'staff', 'customer');

create table public.roles (
  id smallint generated always as identity primary key,
  key public.app_role not null unique,
  name text not null
);
insert into public.roles (key, name) values
  ('owner', 'Dueño'), ('staff', 'Trabajador'), ('customer', 'Cliente');

create table public.permissions (
  id smallint generated always as identity primary key,
  key text not null unique check (key ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  description text not null,
  -- Sensibles: finanzas, usuarios y configuración. Nunca se asignan por rol.
  sensitive boolean not null default false
);

create table public.role_permissions (
  role_id smallint not null references public.roles (id) on delete cascade,
  permission_id smallint not null references public.permissions (id) on delete cascade,
  primary key (role_id, permission_id)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 160),
  phone text check (char_length(phone) <= 40),
  document_type text check (document_type in ('dni', 'ce', 'pasaporte', 'ruc')),
  document_number text check (char_length(document_number) <= 20),
  locale text not null default 'es' check (locale in ('es', 'en')),
  preferred_currency char(3) not null default 'PEN' check (preferred_currency in ('PEN', 'USD', 'EUR')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id smallint not null references public.roles (id),
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles (id) on delete restrict,
  code text unique,
  position text,
  default_location_id uuid, -- FK añadida en la migración de inventario
  active boolean not null default true,
  hired_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger employees_updated_at before update on public.employees
  for each row execute function private.set_updated_at();

create table public.employee_permissions (
  employee_id uuid not null references public.employees (id) on delete cascade,
  permission_id smallint not null references public.permissions (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (employee_id, permission_id)
);

-- Funciones de autorización ----------------------------------------------------
create or replace function private.has_role(r public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles ro on ro.id = ur.role_id
    where ur.user_id = (select auth.uid()) and ro.key = r
  )
$$;

create or replace function private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role('owner')
$$;

-- Trabajador activo (o dueño).
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner() or exists (
    select 1 from public.employees e
    where e.profile_id = (select auth.uid()) and e.active
  )
$$;

create or replace function private.has_permission(perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or exists (
      select 1
      from public.employees e
      join public.employee_permissions ep on ep.employee_id = e.id
      join public.permissions p on p.id = ep.permission_id
      where e.profile_id = (select auth.uid()) and e.active and p.key = perm
    )
    or exists (
      select 1
      from public.user_roles ur
      join public.roles ro on ro.id = ur.role_id and ro.key = 'staff'
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions p on p.id = rp.permission_id
      join public.employees e on e.profile_id = ur.user_id and e.active
      where ur.user_id = (select auth.uid()) and p.key = perm
    )
$$;

-- Servidor con clave secreta, o un administrador conectado directamente a la base (consola SQL).
create or replace function private.is_service()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select auth.role()), '') = 'service_role'
    or (coalesce(current_setting('request.jwt.claims', true), '') = ''
        and session_user in ('postgres', 'supabase_admin'))
$$;

grant execute on all functions in schema private to anon, authenticated, service_role;

-- Para la interfaz: permisos efectivos del usuario actual.
create or replace function public.my_permissions()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.key order by p.key), '{}')
  from public.permissions p
  where private.has_permission(p.key)
$$;

create or replace function public.my_roles()
returns public.app_role[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(ro.key), '{}')
  from public.user_roles ur join public.roles ro on ro.id = ur.role_id
  where ur.user_id = (select auth.uid())
$$;

-- Un permiso sensible nunca se asigna a un rol completo.
create or replace function private.block_sensitive_role_permission()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select sensitive from public.permissions where id = new.permission_id) then
    raise exception 'Los permisos sensibles solo se asignan individualmente por el dueño';
  end if;
  return new;
end $$;
create trigger role_permissions_no_sensitive before insert or update on public.role_permissions
  for each row execute function private.block_sensitive_role_permission();

-- Catálogo de permisos -----------------------------------------------------------
insert into public.permissions (key, module, description, sensitive) values
  ('catalog.view', 'catalog', 'Ver productos, borradores incluidos', false),
  ('catalog.manage', 'catalog', 'Crear y editar productos, categorías y colecciones', false),
  ('catalog.publish', 'catalog', 'Publicar y despublicar productos', false),
  ('catalog.upload', 'catalog', 'Subir fotografías originales', false),
  ('catalog.attributes', 'catalog', 'Definir atributos dinámicos por categoría', false),
  ('inventory.view', 'inventory', 'Consultar existencias', false),
  ('inventory.adjust', 'inventory', 'Registrar entradas, salidas y ajustes', false),
  ('inventory.transfer', 'inventory', 'Transferir entre ubicaciones', false),
  ('inventory.count', 'inventory', 'Realizar conteos físicos', false),
  ('inventory.history', 'inventory', 'Ver el historial completo de movimientos', false),
  ('orders.view', 'orders', 'Consultar pedidos', false),
  ('orders.update_status', 'orders', 'Cambiar estados autorizados de pedidos', false),
  ('orders.cancel', 'orders', 'Cancelar pedidos', false),
  ('orders.notes', 'orders', 'Registrar notas internas', false),
  ('returns.manage', 'orders', 'Gestionar devoluciones', false),
  ('customers.view', 'customers', 'Consultar clientes', false),
  ('customers.manage', 'customers', 'Editar clientes y segmentos', false),
  ('payments.view', 'payments', 'Consultar pagos', false),
  ('payments.verify', 'payments', 'Verificar o rechazar pagos manuales', false),
  ('payments.refund', 'payments', 'Registrar reembolsos', false),
  ('custom.view', 'custom', 'Ver solicitudes personalizadas', false),
  ('custom.respond', 'custom', 'Responder y pedir aclaraciones', false),
  ('custom.quote', 'custom', 'Crear cotizaciones y propuestas de diseño', false),
  ('custom.manage', 'custom', 'Cambiar estados de personalizaciones', false),
  ('production.view', 'production', 'Ver órdenes de producción', false),
  ('production.manage', 'production', 'Crear y actualizar órdenes de producción', false),
  ('production.approve', 'production', 'Aprobar el ingreso de producción al inventario', false),
  ('pos.sell', 'pos', 'Vender en el punto de venta', false),
  ('pos.discount', 'pos', 'Aplicar descuentos en el POS', false),
  ('pos.refund', 'pos', 'Devoluciones en el POS', false),
  ('pos.cash', 'pos', 'Abrir y cerrar caja', false),
  ('shipping.manage', 'shipping', 'Crear envíos y registrar seguimiento', false),
  ('cms.edit', 'cms', 'Editar contenido de la web (borradores)', false),
  ('cms.publish', 'cms', 'Publicar contenido de la web', false),
  ('ai_images.use', 'ai_images', 'Usar el editor de fotografías IA', false),
  ('finance.view', 'finance', 'Ver ingresos, costos y ganancias', true),
  ('finance.manage', 'finance', 'Registrar gastos y costos', true),
  ('users.manage', 'users', 'Gestionar trabajadores y permisos', true),
  ('settings.manage', 'settings', 'Cambiar la configuración de la tienda', true),
  ('reports.view', 'reports', 'Ver reportes del negocio', true);

-- Permisos base de cualquier trabajador activo (el resto lo asigna el dueño).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'staff' and p.key in ('catalog.view', 'inventory.view', 'orders.view');

-- Administración de roles y trabajadores (solo dueño) ---------------------------
create or replace function public.grant_role(p_user uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_role = 'owner' then raise exception 'El rol de dueño solo se asigna desde la consola de Supabase'; end if;
  insert into public.user_roles (user_id, role_id, granted_by)
  select p_user, id, auth.uid() from public.roles where key = p_role
  on conflict do nothing;
end $$;

create or replace function public.revoke_role(p_user uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_role = 'owner' then raise exception 'El rol de dueño no se puede quitar desde la aplicación'; end if;
  delete from public.user_roles
  where user_id = p_user and role_id = (select id from public.roles where key = p_role);
end $$;

-- Arranque: convierte en dueño a un usuario ya registrado. Solo desde SQL (service/postgres).
create or replace function private.bootstrap_owner(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'No existe un usuario con ese correo'; end if;
  insert into public.user_roles (user_id, role_id)
  select v_user, id from public.roles where key in ('owner', 'staff') on conflict do nothing;
  insert into public.employees (profile_id, position) values (v_user, 'Dueño')
  on conflict (profile_id) do nothing;
end $$;
revoke execute on function private.bootstrap_owner(text) from anon, authenticated, public;

-- RLS ---------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.employees enable row level security;
alter table public.employee_permissions enable row level security;

create policy "roles: lectura autenticados" on public.roles for select to authenticated using (true);
create policy "permisos: lectura autenticados" on public.permissions for select to authenticated using (true);
create policy "rol-permisos: lectura autenticados" on public.role_permissions for select to authenticated using (true);
create policy "rol-permisos: dueño" on public.role_permissions for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

create policy "perfiles: propio o personal autorizado" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.has_permission('customers.view')) or (select private.has_permission('users.manage')));
create policy "perfiles: editar el propio" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "roles de usuario: propios o dueño" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_owner()));

create policy "trabajadores: dueño o uno mismo" on public.employees for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy "trabajadores: dueño gestiona" on public.employees for all to authenticated
  using ((select private.has_permission('users.manage'))) with check ((select private.has_permission('users.manage')));

create policy "permisos de trabajador: dueño o uno mismo" on public.employee_permissions for select to authenticated
  using ((select private.has_permission('users.manage'))
    or employee_id in (select id from public.employees where profile_id = (select auth.uid())));
create policy "permisos de trabajador: dueño gestiona" on public.employee_permissions for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- ===== migrations/20261128220100_configuracion_auditoria.sql =====
-- Fase 2 · 02 · Configuración de la tienda, auditoría, notificaciones y cola de trabajos

create table public.store_settings (
  id boolean primary key default true check (id), -- fila única
  store_name text not null default 'Artesanías Qori Kancha',
  tagline text default 'Arte, cultura y tradición hecha a mano.',
  legal_name text,
  tax_id text,
  logo_path text,
  contact_email text,
  contact_phone text,
  whatsapp text,
  address text,
  business_hours jsonb not null default '{}',
  social_links jsonb not null default '{}',
  currencies text[] not null default '{PEN,USD}',
  default_currency char(3) not null default 'PEN',
  ship_to_countries text[] not null default '{PE}',
  theme jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.store_settings (id) values (true);
create trigger store_settings_updated_at before update on public.store_settings
  for each row execute function private.set_updated_at();

alter table public.store_settings enable row level security;
create policy "configuración: lectura pública" on public.store_settings for select to anon, authenticated using (true);
create policy "configuración: dueño edita" on public.store_settings for update to authenticated
  using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));

-- Auditoría (solo inserción, por triggers) --------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
alter table public.audit_logs enable row level security;
create policy "auditoría: solo dueño" on public.audit_logs for select to authenticated
  using ((select private.is_owner()));

create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
begin
  v_id := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    auth.uid(), lower(tg_op), tg_table_name, v_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

-- Evita modificar o borrar registros históricos.
create or replace function private.forbid_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Este registro es histórico y no se puede modificar ni borrar';
end $$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.forbid_change();

create trigger audit_store_settings after update on public.store_settings
  for each row execute function private.audit_row();
create trigger audit_user_roles after insert or delete on public.user_roles
  for each row execute function private.audit_row();
create trigger audit_employees after insert or update or delete on public.employees
  for each row execute function private.audit_row();
create trigger audit_employee_permissions after insert or delete on public.employee_permissions
  for each row execute function private.audit_row();
create trigger audit_role_permissions after insert or delete on public.role_permissions
  for each row execute function private.audit_row();

-- Notificaciones internas ----------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  data jsonb not null default '{}',
  email_status text not null default 'not_requested'
    check (email_status in ('not_requested', 'pending', 'sent', 'failed', 'not_configured')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, read_at, created_at desc);
alter table public.notifications enable row level security;
create policy "notificaciones: propias" on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

create or replace function public.mark_notification_read(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = coalesce(read_at, now())
  where id = p_id and recipient_id = auth.uid();
$$;

-- Envía una notificación a todos los usuarios con un permiso (el dueño siempre la recibe).
create or replace function private.notify_permission(p_perm text, p_type text, p_title text, p_body text, p_link text, p_data jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link, data)
  select distinct u.user_id, p_type, p_title, p_body, p_link, p_data
  from (
    select ur.user_id from public.user_roles ur join public.roles r on r.id = ur.role_id where r.key = 'owner'
    union
    select e.profile_id from public.employees e
      join public.employee_permissions ep on ep.employee_id = e.id
      join public.permissions p on p.id = ep.permission_id
    where e.active and p.key = p_perm
  ) u;
end $$;

-- Cola de trabajos (correos, IA, automatizaciones) con reintentos ------------------
create type public.job_status as enum ('pending', 'running', 'done', 'failed');
create table public.jobs (
  id bigint generated always as identity primary key,
  type text not null,
  payload jsonb not null default '{}',
  status public.job_status not null default 'pending',
  attempts int not null default 0,
  max_attempts int not null default 5,
  run_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_pending_idx on public.jobs (status, run_after) where status in ('pending', 'failed');
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();
alter table public.jobs enable row level security;
create policy "trabajos: dueño lee" on public.jobs for select to authenticated using ((select private.is_owner()));

grant execute on all functions in schema private to anon, authenticated, service_role;

-- ===== migrations/20261128220200_catalogo.sql =====
-- Fase 2 · 03 · Catálogo: categorías jerárquicas, atributos dinámicos, productos y variantes

create type public.product_status as enum ('draft', 'in_review', 'published', 'archived');
create type public.product_type as enum ('stock', 'unique', 'made_to_order', 'custom_special');
create type public.attribute_type as enum ('text', 'long_text', 'number', 'measure', 'select', 'multiselect', 'boolean', 'color');
create type public.attribute_scope as enum ('product', 'variant', 'personalization');
create type public.image_kind as enum ('original', 'processed', 'catalog', 'angle_360');

-- Categorías ---------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  icon text,
  image_path text,
  position int not null default 0,
  is_visible boolean not null default true,
  accepts_custom_requests boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index categories_parent_idx on public.categories (parent_id, position);
create trigger categories_updated_at before update on public.categories
  for each row execute function private.set_updated_at();

-- Impide ciclos (una categoría no puede ser descendiente de sí misma).
create or replace function private.check_category_cycle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select id, parent_id from public.categories where id = new.parent_id
      union all
      select c.id, c.parent_id from public.categories c join up on c.id = up.parent_id
    ) select 1 from up where id = new.id
  ) then
    raise exception 'Una categoría no puede ser subcategoría de sí misma';
  end if;
  return new;
end $$;
create trigger categories_no_cycle before insert or update of parent_id on public.categories
  for each row execute function private.check_category_cycle();

-- Atributos dinámicos ----------------------------------------------------------------
create table public.attribute_definitions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  label text not null,
  type public.attribute_type not null,
  unit text,
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  scope public.attribute_scope not null default 'product',
  is_filterable boolean not null default false,
  help_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type not in ('select', 'multiselect') or jsonb_array_length(options) > 0),
  check (type <> 'measure' or unit is not null)
);
create trigger attribute_definitions_updated_at before update on public.attribute_definitions
  for each row execute function private.set_updated_at();

create table public.category_attributes (
  category_id uuid not null references public.categories (id) on delete cascade,
  attribute_id uuid not null references public.attribute_definitions (id) on delete cascade,
  is_required boolean not null default false,
  position int not null default 0,
  primary key (category_id, attribute_id)
);

-- Atributos efectivos de una categoría, incluidos los heredados de sus padres.
create or replace function public.category_attribute_tree(p_category uuid)
returns table (attribute_id uuid, key text, label text, type public.attribute_type, unit text,
               options jsonb, scope public.attribute_scope, is_filterable boolean,
               is_required boolean, sort_order int, inherited_from uuid)
language sql stable set search_path = '' as $$
  with recursive chain as (
    select id, parent_id, 0 as depth from public.categories where id = p_category
    union all
    select c.id, c.parent_id, chain.depth + 1 from public.categories c join chain on c.id = chain.parent_id
  )
  select distinct on (ad.id) ad.id, ad.key, ad.label, ad.type, ad.unit, ad.options, ad.scope,
         ad.is_filterable, ca.is_required, ca.position, chain.id
  from chain
  join public.category_attributes ca on ca.category_id = chain.id
  join public.attribute_definitions ad on ad.id = ca.attribute_id
  order by ad.id, chain.depth
$$;

-- Artesanos ----------------------------------------------------------------------------
create table public.artisans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  community text,
  story text,
  photo_path text,
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger artisans_updated_at before update on public.artisans
  for each row execute function private.set_updated_at();

-- Productos -------------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 200),
  description text,
  category_id uuid not null references public.categories (id) on delete restrict,
  product_type public.product_type not null default 'stock',
  is_listed boolean not null default true,
  min_order_qty int not null default 1 check (min_order_qty > 0),
  materials text[] not null default '{}',
  care_instructions text,
  origin text,
  artisan_id uuid references public.artisans (id) on delete set null,
  production_days int check (production_days >= 0),
  is_customizable boolean not null default false,
  status public.product_status not null default 'draft',
  featured boolean not null default false,
  is_new_until date,
  seo_title text,
  seo_description text,
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  is_demo boolean not null default false,
  search_document text generated always as (private.normalize_text(name || ' ' || coalesce(description, ''))) stored,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (product_type <> 'custom_special' or is_listed = false)
);
create index products_category_idx on public.products (category_id, status);
create index products_status_idx on public.products (status) where status = 'published';
create index products_search_trgm on public.products using gin (search_document extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products
  for each row execute function private.set_updated_at();

-- Publicar requiere un permiso propio y registra quién y cuándo.
create or replace function private.guard_product_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not (private.has_permission('catalog.publish') or private.is_service()) then
      raise exception 'Publicar un producto requiere autorización (catalog.publish)' using errcode = '42501';
    end if;
    new.published_at := now();
    new.published_by := auth.uid();
  end if;
  return new;
end $$;
create trigger products_publication before insert or update of status on public.products
  for each row execute function private.guard_product_publication();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{2,64}$'),
  barcode text unique,
  title text,
  option_values jsonb not null default '{}' check (jsonb_typeof(option_values) = 'object'),
  price_cents bigint not null check (price_cents >= 0),
  compare_at_cents bigint check (compare_at_cents is null or compare_at_cents > price_cents),
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  weight_g int check (weight_g >= 0),
  length_mm int check (length_mm >= 0),
  width_mm int check (width_mm >= 0),
  height_mm int check (height_mm >= 0),
  hs_code text,
  country_of_origin char(2) not null default 'PE',
  min_stock int not null default 0 check (min_stock >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants (product_id);
create index product_variants_sku_trgm on public.product_variants using gin (sku extensions.gin_trgm_ops);
create unique index product_variants_one_default on public.product_variants (product_id) where is_default;
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function private.set_updated_at();

-- Costos separados: solo personal con finanzas o gestión de catálogo los ve.
create table public.product_variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_cents bigint not null check (cost_cents >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid()
);

create table public.product_attribute_values (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attribute_definitions (id) on delete restrict,
  value_text text,
  value_number numeric,
  value_bool boolean,
  value_json jsonb,
  primary key (product_id, attribute_id)
);
create index product_attribute_values_text_idx on public.product_attribute_values (attribute_id, value_text);
create index product_attribute_values_number_idx on public.product_attribute_values (attribute_id, value_number);

-- Valida que el valor coincida con el tipo del atributo.
create or replace function private.validate_attribute_value()
returns trigger language plpgsql set search_path = '' as $$
declare d public.attribute_definitions;
begin
  select * into d from public.attribute_definitions where id = new.attribute_id;
  if d.type in ('text', 'long_text', 'color') and new.value_text is null then
    raise exception 'El atributo % requiere un texto', d.label;
  elsif d.type in ('number', 'measure') and new.value_number is null then
    raise exception 'El atributo % requiere un número', d.label;
  elsif d.type = 'boolean' and new.value_bool is null then
    raise exception 'El atributo % requiere sí o no', d.label;
  elsif d.type = 'select' and (new.value_text is null or not d.options ? new.value_text) then
    raise exception 'El valor de % debe ser una de sus opciones', d.label;
  elsif d.type = 'multiselect' and (new.value_json is null or jsonb_typeof(new.value_json) <> 'array'
        or exists (select 1 from jsonb_array_elements_text(new.value_json) v where not d.options ? v)) then
    raise exception 'Los valores de % deben ser opciones válidas', d.label;
  end if;
  return new;
end $$;
create trigger product_attribute_values_validate before insert or update on public.product_attribute_values
  for each row execute function private.validate_attribute_value();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  kind public.image_kind not null,
  storage_bucket text not null,
  storage_path text not null,
  source_image_id uuid references public.product_images (id) on delete set null,
  alt text,
  position int not null default 0,
  width int,
  height int,
  is_ai_generated boolean not null default false,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);
create index product_images_product_idx on public.product_images (product_id, kind, position);

create table public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  kind text not null default 'video' check (kind in ('video')),
  storage_path text,
  url text check (url is null or url ~ '^https://'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  check (storage_path is not null or url is not null)
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  description text,
  hero_image_path text,
  is_visible boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger collections_updated_at before update on public.collections
  for each row execute function private.set_updated_at();

create table public.collection_products (
  collection_id uuid not null references public.collections (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null default 0,
  primary key (collection_id, product_id)
);

-- Visibilidad pública ---------------------------------------------------------------------
create or replace function private.product_is_public(p_product uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products where id = p_product and status = 'published' and is_listed)
$$;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- RLS ---------------------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.attribute_definitions enable row level security;
alter table public.category_attributes enable row level security;
alter table public.artisans enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_variant_costs enable row level security;
alter table public.product_attribute_values enable row level security;
alter table public.product_images enable row level security;
alter table public.product_media enable row level security;
alter table public.collections enable row level security;
alter table public.collection_products enable row level security;

create policy "categorías: visibles al público" on public.categories for select to anon, authenticated
  using ((is_visible and archived_at is null) or (select private.has_permission('catalog.view')));
create policy "categorías: gestión" on public.categories for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "atributos: lectura pública" on public.attribute_definitions for select to anon, authenticated using (true);
create policy "atributos: gestión" on public.attribute_definitions for all to authenticated
  using ((select private.has_permission('catalog.attributes'))) with check ((select private.has_permission('catalog.attributes')));
create policy "atributos por categoría: lectura pública" on public.category_attributes for select to anon, authenticated using (true);
create policy "atributos por categoría: gestión" on public.category_attributes for all to authenticated
  using ((select private.has_permission('catalog.attributes'))) with check ((select private.has_permission('catalog.attributes')));

create policy "artesanos: visibles" on public.artisans for select to anon, authenticated
  using (is_visible or (select private.has_permission('catalog.view')));
create policy "artesanos: gestión" on public.artisans for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "productos: publicados o personal" on public.products for select to anon, authenticated
  using ((status = 'published' and is_listed) or (select private.has_permission('catalog.view')));
create policy "productos: crear" on public.products for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));
create policy "productos: editar" on public.products for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
-- Sin política DELETE: se archivan (status = 'archived'). El borrado real es un procedimiento del dueño.

create policy "variantes: de productos públicos o personal" on public.product_variants for select to anon, authenticated
  using ((is_active and (select private.product_is_public(product_id))) or (select private.has_permission('catalog.view')));
create policy "variantes: gestión" on public.product_variants for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "costos: finanzas o catálogo" on public.product_variant_costs for select to authenticated
  using ((select private.has_permission('finance.view')) or (select private.has_permission('catalog.manage')));
create policy "costos: gestión" on public.product_variant_costs for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "valores de atributos: públicos o personal" on public.product_attribute_values for select to anon, authenticated
  using ((select private.product_is_public(product_id)) or (select private.has_permission('catalog.view')));
create policy "valores de atributos: gestión" on public.product_attribute_values for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "imágenes: aprobadas de catálogo o personal" on public.product_images for select to anon, authenticated
  using ((kind in ('catalog', 'angle_360') and approved_at is not null and (select private.product_is_public(product_id)))
    or (select private.has_permission('catalog.view')));
create policy "imágenes: subir" on public.product_images for insert to authenticated
  with check ((select private.has_permission('catalog.upload')) and approved_at is null);
create policy "imágenes: gestión" on public.product_images for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy "imágenes: borrar no originales" on public.product_images for delete to authenticated
  using (kind <> 'original' and (select private.has_permission('catalog.manage')));

create policy "videos: públicos o personal" on public.product_media for select to anon, authenticated
  using ((select private.product_is_public(product_id)) or (select private.has_permission('catalog.view')));
create policy "videos: gestión" on public.product_media for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "colecciones: visibles o personal" on public.collections for select to anon, authenticated
  using ((is_visible and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or (select private.has_permission('catalog.view')));
create policy "colecciones: gestión" on public.collections for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy "productos de colección: lectura" on public.collection_products for select to anon, authenticated using (true);
create policy "productos de colección: gestión" on public.collection_products for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create trigger audit_products after insert or update or delete on public.products
  for each row execute function private.audit_row();
create trigger audit_product_variants after insert or update or delete on public.product_variants
  for each row execute function private.audit_row();
create trigger audit_product_variant_costs after insert or update or delete on public.product_variant_costs
  for each row execute function private.audit_row();
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function private.audit_row();

-- ===== migrations/20261128220300_inventario.sql =====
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

-- ===== migrations/20261128220400_clientes_pedidos_pagos.sql =====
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

-- ===== migrations/20261128220500_personalizaciones.sql =====
-- Fase 2 · 06 · Pedidos personalizados ("Crea tu artesanía")
-- Una solicitud no es una venta hasta que el cliente acepta la cotización y se verifica el anticipo.

create type public.custom_request_status as enum (
  'received', 'in_review', 'needs_info', 'quote_sent', 'awaiting_approval', 'awaiting_deposit',
  'approved', 'in_production', 'quality_check', 'finished', 'preparing_shipment', 'shipped',
  'delivered', 'cancelled'
);
create type public.quote_status as enum ('draft', 'sent', 'accepted', 'rejected', 'expired', 'superseded');
create type public.proposal_status as enum ('draft', 'sent', 'approved', 'changes_requested', 'rejected', 'superseded');

create sequence public.custom_request_number_seq start 101;

create table public.custom_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('CT-' || nextval('public.custom_request_number_seq')),
  customer_id uuid not null references public.customers (id) on delete restrict,
  category_id uuid references public.categories (id) on delete set null,
  product_kind text not null check (char_length(product_kind) between 2 and 160),
  description text not null check (char_length(description) between 10 and 5000),
  colors text check (char_length(colors) <= 500),
  dimensions text check (char_length(dimensions) <= 500),
  materials text[] not null default '{}',
  quantity int not null default 1 check (quantity between 1 and 100000),
  personalization_text text check (char_length(personalization_text) <= 1000),
  desired_date date,
  extra_details text check (char_length(extra_details) <= 5000),
  status public.custom_request_status not null default 'received',
  assigned_to uuid references auth.users (id) on delete set null,
  special_product_id uuid references public.products (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index custom_requests_customer_idx on public.custom_requests (customer_id, created_at desc);
create index custom_requests_status_idx on public.custom_requests (status, created_at desc);
create trigger custom_requests_updated_at before update on public.custom_requests
  for each row execute function private.set_updated_at();

alter table public.orders
  add constraint orders_custom_request_fk foreign key (custom_request_id) references public.custom_requests (id) on delete set null;

create table public.custom_request_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.custom_requests (id) on delete cascade,
  kind text not null check (kind in ('reference_photo', 'design_file')),
  storage_path text not null unique, -- bucket privado custom-requests: <user_id>/<request_id>/<archivo>
  file_name text,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf')),
  size_bytes int not null check (size_bytes between 1 and 15728640),
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.custom_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.custom_requests (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  kind text not null default 'message' check (kind in ('message', 'info_request')),
  body text not null check (char_length(body) between 1 and 5000),
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index custom_request_messages_request_idx on public.custom_request_messages (request_id, created_at);

create table public.custom_quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.custom_requests (id) on delete cascade,
  version int not null,
  price_cents bigint not null check (price_cents >= 0),
  shipping_cents bigint not null default 0 check (shipping_cents >= 0),
  deposit_cents bigint not null default 0 check (deposit_cents >= 0),
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  production_days int not null check (production_days >= 0),
  valid_until date,
  terms text,
  status public.quote_status not null default 'draft',
  customer_comment text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  sent_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, version),
  check (deposit_cents <= price_cents + shipping_cents)
);

create table public.custom_quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.custom_quotes (id) on delete cascade,
  description text not null,
  quantity int not null check (quantity > 0),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  position int not null default 0
);

create table public.design_proposals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.custom_requests (id) on delete cascade,
  version int not null,
  note text,
  status public.proposal_status not null default 'draft',
  customer_comment text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  sent_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, version)
);

create table public.design_proposal_images (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.design_proposals (id) on delete cascade,
  storage_path text not null unique,
  -- Imagen generada con IA: se muestra como "Representación ilustrativa", nunca como foto del producto.
  is_ai_representation boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.custom_request_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.custom_requests (id) on delete cascade,
  from_status public.custom_request_status,
  to_status public.custom_request_status not null,
  changed_by uuid,
  note text,
  created_at timestamptz not null default now()
);
create index custom_request_status_history_idx on public.custom_request_status_history (request_id, created_at);

create or replace function private.log_custom_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.custom_request_status_history (request_id, from_status, to_status, changed_by, note)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid(),
            nullif(current_setting('app.status_note', true), ''));
  end if;
  return new;
end $$;
create trigger custom_requests_status_history after insert or update of status on public.custom_requests
  for each row execute function private.log_custom_status();

create or replace function private.notify_new_custom_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_permission('custom.view', 'custom_request_new', 'Nueva solicitud personalizada',
    new.number || ' · ' || new.product_kind, '/admin/personalizados/' || new.id, jsonb_build_object('request_id', new.id));
  return new;
end $$;
create trigger custom_requests_notify after insert on public.custom_requests
  for each row execute function private.notify_new_custom_request();

-- Transiciones manuales permitidas al personal. "awaiting_deposit" y "approved"
-- solo los asignan la aceptación de la cotización y la verificación del anticipo.
create or replace function private.custom_transition_allowed(p_from public.custom_request_status, p_to public.custom_request_status)
returns boolean language sql immutable set search_path = '' as $$
  select (p_from, p_to) in (
    ('received'::public.custom_request_status, 'in_review'::public.custom_request_status),
    ('received', 'needs_info'), ('in_review', 'needs_info'), ('needs_info', 'in_review'),
    ('quote_sent', 'in_review'), ('awaiting_approval', 'in_review'),
    ('approved', 'in_production'),
    ('in_production', 'quality_check'), ('quality_check', 'in_production'), ('quality_check', 'finished'),
    ('finished', 'preparing_shipment'), ('finished', 'delivered'),
    ('preparing_shipment', 'shipped'), ('shipped', 'delivered')
  ) or (p_to = 'cancelled' and p_from not in ('delivered', 'cancelled'))
$$;

create or replace function private.set_custom_status(p_request uuid, p_status public.custom_request_status, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.status_note', coalesce(p_note, ''), true);
  perform set_config('app.custom_status_fn', 'on', true);
  update public.custom_requests set status = p_status where id = p_request;
  perform set_config('app.custom_status_fn', '', true);
end $$;

create or replace function private.notify_customer_of_request(p_request uuid, p_type text, p_title text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select cr.id, cr.number, c.profile_id into r
  from public.custom_requests cr join public.customers c on c.id = cr.customer_id where cr.id = p_request;
  if r.profile_id is not null then
    insert into public.notifications (recipient_id, type, title, body, link, data)
    values (r.profile_id, p_type, p_title, 'Solicitud ' || r.number, '/cuenta/personalizados/' || r.id, jsonb_build_object('request_id', r.id));
  end if;
end $$;

create or replace function public.change_custom_request_status(p_request uuid, p_status public.custom_request_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_from public.custom_request_status;
begin
  if not private.has_permission('custom.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select status into v_from from public.custom_requests where id = p_request for update;
  if v_from is null then raise exception 'Solicitud no encontrada'; end if;
  if not private.custom_transition_allowed(v_from, p_status) then
    raise exception 'No se puede pasar de % a %', v_from, p_status;
  end if;
  perform private.set_custom_status(p_request, p_status, p_note);
  if p_status = 'cancelled' then
    update public.custom_quotes set status = 'expired' where request_id = p_request and status in ('draft', 'sent');
  end if;
  perform private.notify_customer_of_request(p_request, 'custom_request_status', 'Tu pedido personalizado cambió de estado');
end $$;

-- El personal pide información al cliente.
create or replace function public.request_custom_info(p_request uuid, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_from public.custom_request_status;
begin
  if not private.has_permission('custom.respond') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select status into v_from from public.custom_requests where id = p_request for update;
  if v_from not in ('received', 'in_review') then raise exception 'La solicitud no está en revisión'; end if;
  insert into public.custom_request_messages (request_id, kind, body) values (p_request, 'info_request', p_message);
  perform private.set_custom_status(p_request, 'needs_info', 'Se pidió información al cliente');
  perform private.notify_customer_of_request(p_request, 'custom_info_requested', 'Necesitamos más información');
end $$;

-- Enviar cotización: la anterior queda como "superseded" (no se borra).
create or replace function public.send_custom_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.custom_quotes; v_from public.custom_request_status;
begin
  if not private.has_permission('custom.quote') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into q from public.custom_quotes where id = p_quote for update;
  if q.status <> 'draft' then raise exception 'Solo se envían cotizaciones en borrador'; end if;
  select status into v_from from public.custom_requests where id = q.request_id for update;
  if v_from not in ('received', 'in_review', 'needs_info', 'quote_sent', 'awaiting_approval') then
    raise exception 'La solicitud ya no admite cotizaciones';
  end if;
  update public.custom_quotes set status = 'superseded' where request_id = q.request_id and status = 'sent';
  update public.custom_quotes set status = 'sent', sent_at = now() where id = p_quote;
  perform private.set_custom_status(q.request_id, 'quote_sent', 'Cotización v' || q.version || ' enviada');
  perform private.notify_customer_of_request(q.request_id, 'custom_quote_sent', 'Tienes una cotización');
end $$;

create or replace function public.send_design_proposal(p_proposal uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.design_proposals; v_from public.custom_request_status;
begin
  if not private.has_permission('custom.quote') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into p from public.design_proposals where id = p_proposal for update;
  if p.status <> 'draft' then raise exception 'Solo se envían propuestas en borrador'; end if;
  if not exists (select 1 from public.design_proposal_images where proposal_id = p_proposal) then
    raise exception 'La propuesta necesita al menos una imagen';
  end if;
  update public.design_proposals set status = 'superseded' where request_id = p.request_id and status = 'sent';
  update public.design_proposals set status = 'sent', sent_at = now() where id = p_proposal;
  select status into v_from from public.custom_requests where id = p.request_id for update;
  if v_from in ('received', 'in_review', 'needs_info', 'quote_sent') then
    perform private.set_custom_status(p.request_id, 'awaiting_approval', 'Propuesta de diseño v' || p.version || ' enviada');
  end if;
  perform private.notify_customer_of_request(p.request_id, 'custom_proposal_sent', 'Tienes una propuesta de diseño');
end $$;

-- El cliente responde una propuesta de diseño.
create or replace function public.respond_design_proposal(p_proposal uuid, p_decision public.proposal_status, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.design_proposals;
begin
  if p_decision not in ('approved', 'changes_requested', 'rejected') then raise exception 'Respuesta no válida'; end if;
  select dp.* into p from public.design_proposals dp
  join public.custom_requests cr on cr.id = dp.request_id
  where dp.id = p_proposal and cr.customer_id = private.current_customer_id()
  for update of dp;
  if p.id is null then raise exception 'Propuesta no encontrada' using errcode = '42501'; end if;
  if p.status <> 'sent' then raise exception 'Esta propuesta ya fue respondida o reemplazada'; end if;
  update public.design_proposals set status = p_decision, customer_comment = p_comment, responded_at = now() where id = p_proposal;
  if p_decision = 'changes_requested' then
    perform private.set_custom_status(p.request_id, 'in_review', 'El cliente pidió cambios al diseño');
  end if;
  perform private.notify_permission('custom.view', 'custom_proposal_answered', 'Respuesta a propuesta de diseño',
    p_decision::text, '/admin/personalizados/' || p.request_id, jsonb_build_object('request_id', p.request_id));
end $$;

-- El cliente acepta o rechaza la cotización. Aceptar crea el pedido con un producto especial
-- (no listado en el catálogo). El pedido queda pendiente de pago: aún no es venta confirmada.
create or replace function public.respond_custom_quote(p_quote uuid, p_accept boolean, p_comment text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  q public.custom_quotes;
  r public.custom_requests;
  v_product uuid;
  v_variant uuid;
  v_order uuid;
  v_sku text;
begin
  select cq.* into q from public.custom_quotes cq
  join public.custom_requests cr on cr.id = cq.request_id
  where cq.id = p_quote and cr.customer_id = private.current_customer_id()
  for update of cq;
  if q.id is null then raise exception 'Cotización no encontrada' using errcode = '42501'; end if;
  if q.status <> 'sent' then raise exception 'Esta cotización ya no está vigente'; end if;
  if q.valid_until is not null and q.valid_until < current_date then
    update public.custom_quotes set status = 'expired' where id = p_quote;
    raise exception 'La cotización venció; pide una nueva';
  end if;
  select * into r from public.custom_requests where id = q.request_id for update;

  if not p_accept then
    update public.custom_quotes set status = 'rejected', customer_comment = p_comment, responded_at = now() where id = p_quote;
    perform private.set_custom_status(r.id, 'in_review', 'El cliente rechazó la cotización v' || q.version);
    perform private.notify_permission('custom.view', 'custom_quote_rejected', 'Cotización rechazada', r.number, '/admin/personalizados/' || r.id, '{}');
    return null;
  end if;

  update public.custom_quotes set status = 'accepted', customer_comment = p_comment, responded_at = now() where id = p_quote;

  v_sku := 'CUS-' || r.number || '-V' || q.version;
  insert into public.products (slug, name, description, category_id, product_type, is_listed, status, production_days, is_customizable)
  values (lower(v_sku), r.product_kind, r.description,
          coalesce(r.category_id, (select id from public.categories where slug = 'personalizados')),
          'custom_special', false, 'draft', q.production_days, true)
  returning id into v_product;
  insert into public.product_variants (product_id, sku, price_cents, currency, is_default)
  values (v_product, v_sku, case when q.price_cents % r.quantity = 0 then q.price_cents / r.quantity else q.price_cents end, q.currency, true)
  returning id into v_variant;

  insert into public.orders (customer_id, channel, currency, subtotal_cents, shipping_cents, total_cents,
                             deposit_required_cents, custom_request_id)
  values (r.customer_id, 'custom', q.currency, q.price_cents, q.shipping_cents, q.price_cents + q.shipping_cents,
          q.deposit_cents, r.id)
  returning id into v_order;
  -- Si el precio no se divide exacto entre las unidades, se registra como un lote.
  if q.price_cents % r.quantity = 0 then
    insert into public.order_items (order_id, variant_id, product_id, sku, product_name, unit_price_cents, quantity)
    values (v_order, v_variant, v_product, v_sku, r.product_kind, q.price_cents / r.quantity, r.quantity);
  else
    insert into public.order_items (order_id, variant_id, product_id, sku, product_name, unit_price_cents, quantity)
    values (v_order, v_variant, v_product, v_sku, r.product_kind || ' (lote de ' || r.quantity || ' unidades)', q.price_cents, 1);
  end if;

  update public.custom_requests set special_product_id = v_product, order_id = v_order where id = r.id;
  if q.deposit_cents > 0 then
    perform private.set_custom_status(r.id, 'awaiting_deposit', 'Cotización v' || q.version || ' aceptada');
  else
    perform private.set_custom_status(r.id, 'approved', 'Cotización v' || q.version || ' aceptada sin anticipo');
  end if;
  perform private.notify_permission('custom.view', 'custom_quote_accepted', 'Cotización aceptada', r.number, '/admin/personalizados/' || r.id, '{}');
  return v_order;
end $$;

-- Al aprobar pagos: los pedidos personalizados pasan a "aprobado" cuando se cubre el anticipo.
create or replace function private.on_payment_approved(p_order uuid, p_paid_cents bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_order public.orders; v_status public.custom_request_status;
begin
  select * into v_order from public.orders where id = p_order;
  if v_order.channel = 'custom' and v_order.custom_request_id is not null then
    select status into v_status from public.custom_requests where id = v_order.custom_request_id for update;
    if v_status = 'awaiting_deposit' and p_paid_cents >= v_order.deposit_required_cents then
      perform private.set_custom_status(v_order.custom_request_id, 'approved', 'Anticipo verificado');
      perform private.notify_customer_of_request(v_order.custom_request_id, 'custom_deposit_verified', 'Recibimos tu anticipo');
    end if;
  end if;
  if v_order.status = 'pending_payment' and p_paid_cents >= v_order.total_cents then
    perform set_config('app.status_note', 'Pago verificado', true);
    update public.orders set status = 'paid' where id = p_order;
    perform private.consume_order_reservations(p_order);
    perform private.notify_permission('orders.view', 'order_paid', 'Pedido pagado', 'Pedido ' || v_order.number, '/admin/pedidos', jsonb_build_object('order_id', p_order));
  end if;
end $$;

grant execute on all functions in schema private to anon, authenticated, service_role;
revoke execute on function private.on_payment_approved(uuid, bigint) from anon, authenticated;
revoke execute on function private.set_custom_status(uuid, public.custom_request_status, text) from anon, authenticated;
revoke execute on function private.notify_permission(text, text, text, text, text, jsonb) from anon, authenticated;

-- RLS -----------------------------------------------------------------------------------
alter table public.custom_requests enable row level security;
alter table public.custom_request_attachments enable row level security;
alter table public.custom_request_messages enable row level security;
alter table public.custom_quotes enable row level security;
alter table public.custom_quote_lines enable row level security;
alter table public.design_proposals enable row level security;
alter table public.design_proposal_images enable row level security;
alter table public.custom_request_status_history enable row level security;

create or replace function private.owns_custom_request(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.custom_requests where id = p_request and customer_id = private.current_customer_id())
$$;
grant execute on function private.owns_custom_request(uuid) to authenticated;

create policy "solicitudes: propias o personal" on public.custom_requests for select to authenticated
  using (customer_id = (select private.current_customer_id()) or (select private.has_permission('custom.view')));
create policy "solicitudes: el cliente crea la suya" on public.custom_requests for insert to authenticated
  with check (customer_id = (select private.current_customer_id()) and status = 'received'
    and assigned_to is null and special_product_id is null and order_id is null and not is_demo);
create policy "solicitudes: asignación por personal" on public.custom_requests for update to authenticated
  using ((select private.has_permission('custom.manage'))) with check ((select private.has_permission('custom.manage')));

-- Evita que una edición directa salte estados: el estado solo cambia por funciones.
create or replace function private.guard_custom_status_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and coalesce(current_setting('app.custom_status_fn', true), '') <> 'on' then
    raise exception 'El estado se cambia con change_custom_request_status';
  end if;
  return new;
end $$;
create trigger custom_requests_guard_status before update of status on public.custom_requests
  for each row execute function private.guard_custom_status_update();

create policy "adjuntos: propios o personal" on public.custom_request_attachments for select to authenticated
  using ((select private.owns_custom_request(request_id)) or (select private.has_permission('custom.view')));
create policy "adjuntos: el cliente adjunta en su carpeta" on public.custom_request_attachments for insert to authenticated
  with check ((select private.owns_custom_request(request_id))
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and split_part(storage_path, '/', 2) = request_id::text);

create policy "mensajes: visibles al cliente o personal" on public.custom_request_messages for select to authenticated
  using ((not is_internal and (select private.owns_custom_request(request_id))) or (select private.has_permission('custom.view')));
create policy "mensajes: cliente escribe" on public.custom_request_messages for insert to authenticated
  with check ((select private.owns_custom_request(request_id)) and not is_internal and kind = 'message'
    and author_id = (select auth.uid()));
create policy "mensajes: personal escribe" on public.custom_request_messages for insert to authenticated
  with check ((select private.has_permission('custom.respond')) and author_id = (select auth.uid()));

create policy "cotizaciones: enviadas al cliente o personal" on public.custom_quotes for select to authenticated
  using ((status <> 'draft' and (select private.owns_custom_request(request_id))) or (select private.has_permission('custom.view')));
create policy "cotizaciones: personal crea borradores" on public.custom_quotes for insert to authenticated
  with check ((select private.has_permission('custom.quote')) and status = 'draft');
create policy "cotizaciones: personal edita borradores" on public.custom_quotes for update to authenticated
  using ((select private.has_permission('custom.quote')) and status = 'draft')
  with check ((select private.has_permission('custom.quote')) and status = 'draft');
create policy "líneas de cotización: visibles" on public.custom_quote_lines for select to authenticated
  using (quote_id in (select id from public.custom_quotes));
create policy "líneas de cotización: personal" on public.custom_quote_lines for all to authenticated
  using ((select private.has_permission('custom.quote')) and quote_id in (select id from public.custom_quotes where status = 'draft'))
  with check ((select private.has_permission('custom.quote')) and quote_id in (select id from public.custom_quotes where status = 'draft'));

create policy "propuestas: enviadas al cliente o personal" on public.design_proposals for select to authenticated
  using ((status <> 'draft' and (select private.owns_custom_request(request_id))) or (select private.has_permission('custom.view')));
create policy "propuestas: personal crea borradores" on public.design_proposals for insert to authenticated
  with check ((select private.has_permission('custom.quote')) and status = 'draft');
create policy "propuestas: personal edita borradores" on public.design_proposals for update to authenticated
  using ((select private.has_permission('custom.quote')) and status = 'draft')
  with check ((select private.has_permission('custom.quote')) and status = 'draft');
create policy "imágenes de propuesta: visibles" on public.design_proposal_images for select to authenticated
  using (proposal_id in (select id from public.design_proposals));
create policy "imágenes de propuesta: personal" on public.design_proposal_images for insert to authenticated
  with check ((select private.has_permission('custom.quote')) and proposal_id in (select id from public.design_proposals where status = 'draft'));

create policy "historial de solicitud: propio o personal" on public.custom_request_status_history for select to authenticated
  using ((select private.owns_custom_request(request_id)) or (select private.has_permission('custom.view')));

create trigger audit_custom_quotes after insert or update on public.custom_quotes
  for each row execute function private.audit_row();

-- ===== migrations/20261128220600_storage.sql =====
-- Fase 2 · 07 · Buckets de Storage y políticas de acceso a archivos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('originals', 'originals', false, 31457280, '{image/jpeg,image/png,image/webp,image/heic}'),
  ('processed', 'processed', false, 31457280, '{image/jpeg,image/png,image/webp}'),
  ('catalog', 'catalog', true, 10485760, '{image/jpeg,image/png,image/webp,video/mp4}'),
  ('cms', 'cms', true, 10485760, '{image/jpeg,image/png,image/webp,image/svg+xml,video/mp4}'),
  ('receipts', 'receipts', false, 10485760, '{image/jpeg,image/png,image/webp,image/heic,application/pdf}'),
  ('custom-requests', 'custom-requests', false, 15728640, '{image/jpeg,image/png,image/webp,image/heic,application/pdf}'),
  ('production', 'production', false, 15728640, '{image/jpeg,image/png,image/webp,image/heic}')
on conflict (id) do nothing;

-- Primer segmento de la ruta del archivo.
create or replace function private.path_part(p_name text, p_index int)
returns text language sql immutable set search_path = '' as $$
  select split_part(p_name, '/', p_index)
$$;

create or replace function private.try_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- Originales: se suben y se leen; nunca se modifican ni se borran desde la app.
create policy "originales: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and (select private.has_permission('catalog.upload')));
create policy "originales: leer" on storage.objects for select to authenticated
  using (bucket_id = 'originals' and (select private.has_permission('catalog.view')));

create policy "procesadas: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'processed' and ((select private.has_permission('ai_images.use')) or (select private.has_permission('catalog.manage'))));
create policy "procesadas: leer" on storage.objects for select to authenticated
  using (bucket_id = 'processed' and (select private.has_permission('catalog.view')));
create policy "procesadas: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'processed' and (select private.has_permission('catalog.manage')));

-- Catálogo y CMS: lectura pública (bucket público); escritura con permiso.
create policy "catálogo: escribir" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "catálogo: actualizar" on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "catálogo: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "cms: escribir" on storage.objects for insert to authenticated
  with check (bucket_id = 'cms' and (select private.has_permission('cms.edit')));
create policy "cms: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'cms' and (select private.has_permission('cms.edit')));

-- Comprobantes de pago: cada cliente en su carpeta <user_id>/...
create policy "comprobantes: cliente sube en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and private.path_part(name, 1) = (select auth.uid())::text);
create policy "comprobantes: propios o personal" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (private.path_part(name, 1) = (select auth.uid())::text
    or (select private.has_permission('payments.view'))));

-- Personalizaciones: cliente en <user_id>/<solicitud>/...; propuestas en proposals/<solicitud>/...
create policy "personalizados: cliente sube en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'custom-requests' and private.path_part(name, 1) = (select auth.uid())::text
    and (select private.owns_custom_request(private.try_uuid(private.path_part(name, 2)))));
create policy "personalizados: personal sube propuestas" on storage.objects for insert to authenticated
  with check (bucket_id = 'custom-requests' and private.path_part(name, 1) = 'proposals'
    and (select private.has_permission('custom.quote')));
create policy "personalizados: leer" on storage.objects for select to authenticated
  using (bucket_id = 'custom-requests' and (
    private.path_part(name, 1) = (select auth.uid())::text
    or (select private.has_permission('custom.view'))
    or (private.path_part(name, 1) = 'proposals'
        and (select private.owns_custom_request(private.try_uuid(private.path_part(name, 2)))))
  ));

create policy "producción: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'production' and (select private.has_permission('production.manage')));
create policy "producción: leer" on storage.objects for select to authenticated
  using (bucket_id = 'production' and (select private.has_permission('production.view')));

-- ===== migrations/20261128220700_datos_iniciales.sql =====
-- Fase 2 · 08 · Datos iniciales reales (no de demostración): categorías pedidas por el dueño,
-- atributos sugeridos y la ubicación principal. Todo es editable desde el panel.

insert into public.attribute_definitions (key, label, type, unit, options, scope, is_filterable, help_text) values
  ('alto', 'Alto', 'measure', 'cm', '[]'::jsonb, 'product', true, null),
  ('ancho', 'Ancho', 'measure', 'cm', '[]'::jsonb, 'product', true, null),
  ('peso', 'Peso', 'measure', 'g', '[]'::jsonb, 'product', false, null),
  ('material', 'Material', 'text', null, '[]'::jsonb, 'product', true, null),
  ('tecnica', 'Técnica de elaboración', 'text', null, '[]'::jsonb, 'product', true, null),
  ('acabado', 'Acabado', 'text', null, '[]'::jsonb, 'product', true, 'Por ejemplo: esmaltado, mate, bruñido'),
  ('dimensiones', 'Dimensiones', 'text', null, '[]'::jsonb, 'product', false, 'Alto × ancho × profundidad, en cm'),
  ('tipo_cierre', 'Tipo de cierre', 'select', null, '["Cierre","Botón","Imán","Hebilla","Cordón","Sin cierre"]'::jsonb, 'product', true, null),
  ('compartimentos', 'Compartimentos', 'number', null, '[]'::jsonb, 'product', false, null),
  ('colores', 'Colores', 'text', null, '[]'::jsonb, 'variant', true, 'Si el producto se vende en varios colores, cada color es una variante'),
  ('capacidad', 'Capacidad', 'measure', 'L', '[]'::jsonb, 'product', true, null),
  ('tipo_correas', 'Tipo de correas', 'text', null, '[]'::jsonb, 'product', false, null),
  ('talla', 'Talla', 'text', null, '[]'::jsonb, 'variant', true, null),
  ('fibra', 'Fibra', 'text', null, '[]'::jsonb, 'product', true, 'Por ejemplo: alpaca, lana de oveja, algodón'),
  ('tecnica_tejido', 'Técnica de tejido', 'text', null, '[]'::jsonb, 'product', false, null),
  ('cuidados', 'Cuidados', 'long_text', null, '[]'::jsonb, 'product', false, null),
  ('admite_personalizacion', 'Admite personalización', 'boolean', null, '[]'::jsonb, 'product', true, null),
  ('nombre_personalizado', 'Nombre a incluir', 'text', null, '[]'::jsonb, 'personalization', false, 'Lo escribe el cliente al comprar'),
  ('texto_personalizado', 'Texto o mensaje a incluir', 'text', null, '[]'::jsonb, 'personalization', false, 'Lo escribe el cliente al comprar');

insert into public.categories (slug, name, description, icon, position) values
  ('ceramicas', 'Cerámicas artesanales', 'Piezas modeladas y pintadas a mano para la mesa y el hogar.', 'ceramic', 0),
  ('carteras-y-bolsos', 'Carteras y bolsos', 'Carteras y bolsos tejidos y confeccionados de forma artesanal.', 'handbag', 1),
  ('mochilas', 'Mochilas', 'Mochilas artesanales y textiles, también personalizadas.', 'backpack', 2),
  ('textiles-y-prendas', 'Textiles y prendas', 'Prendas, tejidos y productos de lana hechos a mano.', 'textile', 3),
  ('recuerdos', 'Recuerdos y souvenirs', 'Regalos y artículos culturales para llevar o personalizar.', 'souvenir', 4),
  ('decoracion', 'Decoración', 'Adornos, esculturas y cuadros para dar carácter a cada espacio.', 'decor', 5),
  ('accesorios', 'Accesorios', 'Bisutería artesanal, accesorios textiles y complementos.', 'accessory', 6),
  ('personalizados', 'Productos personalizados', 'Piezas creadas a pedido, con tus colores, medidas y mensajes.', 'custom', 7);

insert into public.categories (slug, name, position, parent_id)
select v.slug, v.name, v.position, c.id from (values
  ('ceramicas-jarrones', 'Jarrones', 0, 'ceramicas'),
  ('ceramicas-vasijas', 'Vasijas', 1, 'ceramicas'),
  ('ceramicas-platos-decorativos', 'Platos decorativos', 2, 'ceramicas'),
  ('ceramicas-figuras', 'Figuras', 3, 'ceramicas'),
  ('ceramicas-tazas', 'Tazas', 4, 'ceramicas'),
  ('ceramicas-piezas-decorativas', 'Piezas decorativas', 5, 'ceramicas'),
  ('carteras-y-bolsos-carteras-artesanales', 'Carteras artesanales', 0, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-tejidos', 'Bolsos tejidos', 1, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-de-mano', 'Bolsos de mano', 2, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-de-viaje', 'Bolsos de viaje', 3, 'carteras-y-bolsos'),
  ('mochilas-mochilas-artesanales', 'Mochilas artesanales', 0, 'mochilas'),
  ('mochilas-mochilas-textiles', 'Mochilas textiles', 1, 'mochilas'),
  ('mochilas-mochilas-personalizadas', 'Mochilas personalizadas', 2, 'mochilas'),
  ('textiles-y-prendas-prendas-artesanales', 'Prendas artesanales', 0, 'textiles-y-prendas'),
  ('textiles-y-prendas-tejidos', 'Tejidos', 1, 'textiles-y-prendas'),
  ('textiles-y-prendas-accesorios-textiles', 'Accesorios textiles', 2, 'textiles-y-prendas'),
  ('textiles-y-prendas-productos-de-lana', 'Productos de lana', 3, 'textiles-y-prendas'),
  ('recuerdos-recuerdos-turisticos', 'Recuerdos turísticos', 0, 'recuerdos'),
  ('recuerdos-regalos', 'Regalos', 1, 'recuerdos'),
  ('recuerdos-articulos-culturales', 'Artículos culturales', 2, 'recuerdos'),
  ('recuerdos-recuerdos-personalizados', 'Recuerdos personalizados', 3, 'recuerdos'),
  ('decoracion-adornos', 'Adornos', 0, 'decoracion'),
  ('decoracion-esculturas', 'Esculturas', 1, 'decoracion'),
  ('decoracion-cuadros', 'Cuadros', 2, 'decoracion'),
  ('decoracion-objetos-decorativos', 'Objetos decorativos', 3, 'decoracion'),
  ('accesorios-bisuteria-artesanal', 'Bisutería artesanal', 0, 'accesorios'),
  ('accesorios-accesorios-textiles', 'Accesorios textiles', 1, 'accesorios'),
  ('accesorios-complementos', 'Complementos', 2, 'accesorios')
) as v(slug, name, position, parent_slug)
join public.categories c on c.slug = v.parent_slug;

insert into public.category_attributes (category_id, attribute_id, position)
select c.id, a.id, v.position from (values
  ('ceramicas', 'alto', 0),
  ('ceramicas', 'ancho', 1),
  ('ceramicas', 'peso', 2),
  ('ceramicas', 'material', 3),
  ('ceramicas', 'tecnica', 4),
  ('ceramicas', 'acabado', 5),
  ('carteras-y-bolsos', 'material', 0),
  ('carteras-y-bolsos', 'dimensiones', 1),
  ('carteras-y-bolsos', 'tipo_cierre', 2),
  ('carteras-y-bolsos', 'compartimentos', 3),
  ('carteras-y-bolsos', 'colores', 4),
  ('mochilas', 'capacidad', 0),
  ('mochilas', 'dimensiones', 1),
  ('mochilas', 'material', 2),
  ('mochilas', 'tipo_correas', 3),
  ('textiles-y-prendas', 'talla', 0),
  ('textiles-y-prendas', 'fibra', 1),
  ('textiles-y-prendas', 'colores', 2),
  ('textiles-y-prendas', 'tecnica_tejido', 3),
  ('textiles-y-prendas', 'cuidados', 4),
  ('recuerdos', 'admite_personalizacion', 0),
  ('recuerdos', 'nombre_personalizado', 1),
  ('recuerdos', 'texto_personalizado', 2),
  ('decoracion', 'dimensiones', 0),
  ('decoracion', 'material', 1),
  ('decoracion', 'tecnica', 2),
  ('decoracion', 'peso', 3),
  ('accesorios', 'material', 0),
  ('accesorios', 'dimensiones', 1),
  ('accesorios', 'colores', 2),
  ('personalizados', 'admite_personalizacion', 0),
  ('personalizados', 'texto_personalizado', 1)
) as v(category_slug, attribute_key, position)
join public.categories c on c.slug = v.category_slug
join public.attribute_definitions a on a.key = v.attribute_key;

insert into public.inventory_locations (code, name, kind, sells_online, sells_pos) values
  ('TIENDA', 'Tienda principal', 'store', true, true);

-- ===== migrations/20261128220800_tareas_programadas.sql =====
-- Fase 2 · 09 · Tareas programadas: libera cada minuto las reservas de stock vencidas.
-- pg_cron solo existe en Supabase; en una base local este paso se omite.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('liberar-reservas-vencidas', '* * * * *', 'select private.release_expired_reservations()');
  else
    raise notice 'pg_cron no disponible: se omite la programación';
  end if;
end $$;

commit;
