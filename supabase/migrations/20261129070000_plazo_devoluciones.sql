-- Plazo de devoluciones: 7 días desde la entrega (decisión de Alvaro, 2026-11-29).
-- Para cambiarlo basta con redefinir private.return_window_days().
create or replace function private.return_window_days()
returns int language sql immutable set search_path = '' as $$ select 7 $$;
grant execute on function private.return_window_days() to authenticated;

create or replace function public.request_return(p_order uuid, p_items jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_return uuid;
  it record;
  v_avail int;
  v_count int := 0;
  v_delivered timestamptz;
begin
  select * into v_order from public.orders where id = p_order for update;
  if v_order.id is null or v_order.customer_id is distinct from private.current_customer_id() then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  if v_order.status <> 'delivered' then raise exception 'Solo se pueden devolver pedidos entregados'; end if;
  select max(created_at) into v_delivered from public.order_status_history where order_id = p_order and to_status = 'delivered';
  if v_delivered is null or now() > v_delivered + make_interval(days => private.return_window_days()) then
    raise exception 'El plazo para pedir una devolución es de % días desde la entrega', private.return_window_days();
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Cuéntanos el motivo de la devolución'; end if;
  if exists (select 1 from public.returns where order_id = p_order and status = 'requested') then
    raise exception 'Ya tienes una devolución en revisión para este pedido';
  end if;

  insert into public.returns (order_id, customer_id, reason) values (p_order, v_order.customer_id, trim(p_reason)) returning id into v_return;
  for it in
    select (e ->> 'order_item_id')::uuid oi, (e ->> 'quantity')::int q
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
  loop
    if it.q is null or it.q <= 0 then continue; end if;
    select oi.quantity - coalesce((
      select sum(ri.quantity) from public.return_items ri join public.returns r on r.id = ri.return_id
      where ri.order_item_id = oi.id and r.status <> 'rejected'), 0)
    into v_avail
    from public.order_items oi where oi.id = it.oi and oi.order_id = p_order;
    if v_avail is null then raise exception 'Producto no pertenece al pedido'; end if;
    if it.q > v_avail then raise exception 'Cantidad a devolver mayor a la comprada'; end if;
    insert into public.return_items (return_id, order_item_id, quantity) values (v_return, it.oi, it.q);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then raise exception 'Elige al menos un producto para devolver'; end if;

  perform private.notify_permission('returns.manage', 'return_requested', 'Solicitud de devolución',
    'Pedido ' || v_order.number, '/admin/devoluciones', jsonb_build_object('return_id', v_return));
  return v_return;
end $$;
