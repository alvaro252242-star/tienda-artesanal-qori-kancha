-- Nombres del equipo activo, para asignar tareas (sin correos ni permisos).
create or replace function public.team_names()
returns table (employee_id uuid, full_name text, job_title text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select e.id, coalesce(nullif(trim(p.full_name), ''), 'Sin nombre'), e.position
  from public.employees e join public.profiles p on p.id = e.profile_id
  where e.active order by 2;
end $$;
revoke execute on function public.team_names() from public, anon;
grant execute on function public.team_names() to authenticated;
