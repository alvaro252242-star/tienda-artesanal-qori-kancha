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
