-- Fase 6 · Trabajadores con permisos individuales.
-- El dueño (o quien tenga users.manage) da de alta trabajadores que ya tienen cuenta y marca sus permisos.
-- Reglas que la base hace cumplir aunque alguien llame a la API directamente:
--   · Los permisos sensibles (finanzas, usuarios, configuración, reportes) solo los asigna o quita el dueño.
--   · Nadie que no sea el dueño puede cambiar sus propios permisos ni su propia ficha.
--   · Nadie que no sea el dueño puede tocar la ficha o los permisos del dueño.
-- Las operaciones hechas desde la consola SQL (sin usuario) no se bloquean.

create or replace function private.employee_is_owner(p_employee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees e
    join public.user_roles ur on ur.user_id = e.profile_id
    join public.roles ro on ro.id = ur.role_id and ro.key = 'owner'
    where e.id = p_employee
  )
$$;
revoke execute on function private.employee_is_owner(uuid) from public, anon, authenticated;

create or replace function private.guard_employee_permission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row public.employee_permissions := case when tg_op = 'DELETE' then old else new end;
begin
  if auth.uid() is null or private.is_owner() then return v_row; end if;
  if (select sensitive from public.permissions where id = v_row.permission_id) then
    raise exception 'Solo el dueño puede asignar o quitar permisos sensibles' using errcode = '42501';
  end if;
  if exists (select 1 from public.employees where id = v_row.employee_id and profile_id = auth.uid()) then
    raise exception 'No puedes cambiar tus propios permisos' using errcode = '42501';
  end if;
  if private.employee_is_owner(v_row.employee_id) then
    raise exception 'Los permisos del dueño no se cambian' using errcode = '42501';
  end if;
  return v_row;
end $$;
revoke execute on function private.guard_employee_permission() from public, anon, authenticated;
create trigger employee_permissions_guard before insert or update or delete on public.employee_permissions
  for each row execute function private.guard_employee_permission();

create or replace function private.guard_employee()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row public.employees := case when tg_op = 'DELETE' then old else new end;
begin
  if auth.uid() is null or private.is_owner() then return v_row; end if;
  if v_row.profile_id = auth.uid() or (tg_op <> 'INSERT' and old.profile_id = auth.uid()) then
    raise exception 'No puedes cambiar tu propia ficha de trabajador' using errcode = '42501';
  end if;
  if tg_op <> 'INSERT' and private.employee_is_owner(old.id) then
    raise exception 'La ficha del dueño no se cambia' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.profile_id is distinct from old.profile_id then
    raise exception 'No se puede cambiar la persona de una ficha';
  end if;
  return v_row;
end $$;
revoke execute on function private.guard_employee() from public, anon, authenticated;
create trigger employees_guard before insert or update or delete on public.employees
  for each row execute function private.guard_employee();

alter table public.employees add constraint employees_text_lengths check (
  coalesce(char_length(position), 0) <= 80 and coalesce(char_length(code), 0) <= 30
) not valid;

-- Lista del equipo con correo y permisos.
create or replace function public.staff_directory()
returns table (
  employee_id uuid, profile_id uuid, full_name text, email text, job_title text, code text,
  active boolean, hired_at date, is_owner boolean, permissions text[], created_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('users.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select e.id, e.profile_id, p.full_name, u.email::text, e.position, e.code, e.active, e.hired_at,
    private.employee_is_owner(e.id),
    coalesce((select array_agg(pe.key order by pe.key) from public.employee_permissions ep
      join public.permissions pe on pe.id = ep.permission_id where ep.employee_id = e.id), '{}'),
    e.created_at
  from public.employees e
  join public.profiles p on p.id = e.profile_id
  join auth.users u on u.id = e.profile_id
  order by private.employee_is_owner(e.id) desc, e.active desc, p.full_name;
end $$;

-- Alta de un trabajador a partir del correo con el que ya se registró en la tienda.
create or replace function public.staff_add(p_email text, p_position text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_emp uuid;
begin
  if not private.has_permission('users.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(coalesce(p_email, '')));
  if v_user is null then
    raise exception 'Ese correo aún no tiene cuenta. Pídele que se registre en la tienda y vuelve a intentarlo';
  end if;
  if v_user = auth.uid() then raise exception 'Ya formas parte del equipo'; end if;
  insert into public.profiles (id) values (v_user) on conflict (id) do nothing;
  insert into public.employees (profile_id, position, hired_at)
  values (v_user, nullif(trim(p_position), ''), (now() at time zone 'America/Lima')::date)
  on conflict (profile_id) do update set active = true, position = coalesce(excluded.position, public.employees.position)
  returning id into v_emp;
  insert into public.user_roles (user_id, role_id, granted_by)
  select v_user, id, auth.uid() from public.roles where key = 'staff' on conflict do nothing;
  insert into public.notifications (recipient_id, type, title, body, link)
  values (v_user, 'staff_added', 'Ya formas parte del equipo', 'Entra al panel de trabajo para ver tus herramientas', '/trabajo');
  return v_emp;
end $$;

-- Reemplaza los permisos individuales de un trabajador. Quien no es dueño no ve ni toca los sensibles.
create or replace function public.staff_set_permissions(p_employee uuid, p_keys text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := private.is_owner();
  v_unknown text;
begin
  if not private.has_permission('users.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from public.employees where id = p_employee) then raise exception 'Trabajador no encontrado'; end if;
  select k into v_unknown from unnest(coalesce(p_keys, '{}')) k
  where not exists (select 1 from public.permissions where key = k) limit 1;
  if v_unknown is not null then raise exception 'Permiso desconocido: %', v_unknown; end if;
  if not v_owner and exists (select 1 from public.permissions where key = any(coalesce(p_keys, '{}')) and sensitive) then
    raise exception 'Solo el dueño puede asignar permisos sensibles' using errcode = '42501';
  end if;
  delete from public.employee_permissions ep using public.permissions p
  where ep.employee_id = p_employee and p.id = ep.permission_id
    and not (p.key = any(coalesce(p_keys, '{}'))) and (v_owner or not p.sensitive);
  insert into public.employee_permissions (employee_id, permission_id, granted_by)
  select p_employee, p.id, auth.uid() from public.permissions p
  where p.key = any(coalesce(p_keys, '{}'))
  on conflict do nothing;
end $$;

-- Activa o desactiva: al desactivar pierde el acceso al panel de trabajo (sus permisos quedan guardados).
create or replace function public.staff_set_active(p_employee uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_profile uuid;
begin
  if not private.has_permission('users.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select profile_id into v_profile from public.employees where id = p_employee;
  if v_profile is null then raise exception 'Trabajador no encontrado'; end if;
  if private.employee_is_owner(p_employee) then raise exception 'La ficha del dueño no se desactiva'; end if;
  update public.employees set active = coalesce(p_active, false) where id = p_employee;
  if coalesce(p_active, false) then
    insert into public.user_roles (user_id, role_id, granted_by)
    select v_profile, id, auth.uid() from public.roles where key = 'staff' on conflict do nothing;
  else
    delete from public.user_roles where user_id = v_profile and role_id = (select id from public.roles where key = 'staff');
  end if;
end $$;

revoke execute on function public.staff_directory() from public, anon;
revoke execute on function public.staff_add(text, text) from public, anon;
revoke execute on function public.staff_set_permissions(uuid, text[]) from public, anon;
revoke execute on function public.staff_set_active(uuid, boolean) from public, anon;
grant execute on function public.staff_directory() to authenticated;
grant execute on function public.staff_add(text, text) to authenticated;
grant execute on function public.staff_set_permissions(uuid, text[]) to authenticated;
grant execute on function public.staff_set_active(uuid, boolean) to authenticated;
