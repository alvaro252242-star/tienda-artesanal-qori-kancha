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
