-- Avances del taller que el cliente puede ver en su pedido personalizado.
create or replace function public.custom_request_progress(p_request uuid)
returns table (id uuid, body text, image_path text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.owns_custom_request(p_request) or private.has_permission('production.view')) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
  select u.id, u.body, u.image_path, u.created_at
  from public.production_updates u join public.production_orders po on po.id = u.production_id
  where po.custom_request_id = p_request and u.shared_with_customer
  order by u.created_at desc limit 100;
end $$;
revoke execute on function public.custom_request_progress(uuid) from public, anon;
grant execute on function public.custom_request_progress(uuid) to authenticated;
