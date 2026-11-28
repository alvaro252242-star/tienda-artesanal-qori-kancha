-- Fase 5 · Pedidos personalizados: pago del anticipo y del saldo desde la cuenta del cliente.
-- El monto lo calcula la base (anticipo pendiente o saldo), nunca el navegador.

create or replace function public.submit_custom_payment(p_order uuid, p_method text, p_operation_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_paid bigint;
  v_amount bigint;
  v_kind public.payment_kind;
  v_id uuid;
  v_op text := upper(trim(coalesce(p_operation_code, '')));
begin
  select * into v_order from public.orders where id = p_order for update;
  if v_order.id is null or v_order.customer_id is distinct from private.current_customer_id() then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  if v_order.channel <> 'custom' then raise exception 'Este pedido se paga desde su página de seguimiento'; end if;
  if v_order.status <> 'pending_payment' then raise exception 'Este pedido ya no espera pago'; end if;
  if not exists (select 1 from public.payment_methods_config where key = p_method and enabled and is_manual and available_online) then
    raise exception 'Método de pago no disponible';
  end if;
  if v_op !~ '^[A-Z0-9-]{4,40}$' then raise exception 'Escribe el número de operación tal como aparece en tu comprobante'; end if;
  if exists (select 1 from public.payments where order_id = p_order and status = 'pending_verification') then
    raise exception 'Ya informaste un pago para este pedido; lo estamos verificando';
  end if;
  if exists (select 1 from public.payments where method = p_method and operation_code = v_op and status in ('pending_verification', 'approved')) then
    raise exception 'Ese número de operación ya fue informado';
  end if;

  select coalesce(sum(amount_cents), 0) into v_paid from public.payments where order_id = p_order and status = 'approved';
  if v_order.total_cents - v_paid <= 0 then raise exception 'Este pedido no tiene saldo pendiente'; end if;
  if v_order.deposit_required_cents > v_paid then
    v_amount := v_order.deposit_required_cents - v_paid;
    v_kind := 'deposit';
  else
    v_amount := v_order.total_cents - v_paid;
    v_kind := case when v_paid > 0 then 'balance'::public.payment_kind else 'full'::public.payment_kind end;
  end if;

  insert into public.payments (order_id, kind, method, amount_cents, currency, status, operation_code, is_test)
  values (p_order, v_kind, p_method, v_amount, v_order.currency, 'pending_verification', v_op, v_order.is_test)
  returning id into v_id;
  perform private.notify_permission('payments.verify', 'payment_pending', 'Pago por verificar',
    'Pedido ' || v_order.number, '/admin/pagos', jsonb_build_object('payment_id', v_id));
  return v_id;
end $$;

-- La versión anterior aceptaba el monto que enviaba el cliente. Ya no se expone.
revoke execute on function public.submit_manual_payment(uuid, text, bigint, text, text, public.payment_kind) from public, anon, authenticated;
revoke execute on function public.submit_custom_payment(uuid, text, text) from public, anon;
grant execute on function public.submit_custom_payment(uuid, text, text) to authenticated;

-- El personal puede borrar imágenes de una propuesta mientras sigue en borrador.
create policy "imágenes de propuesta: personal borra" on public.design_proposal_images for delete to authenticated
  using ((select private.has_permission('custom.quote')) and proposal_id in (select id from public.design_proposals where status = 'draft'));

-- Cuando el cliente escribe: aviso al taller y, si se le había pedido información, la solicitud vuelve a revisión.
create or replace function private.on_customer_custom_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select cr.id, cr.number, cr.status, c.profile_id into r
  from public.custom_requests cr join public.customers c on c.id = cr.customer_id where cr.id = new.request_id;
  if new.is_internal or r.profile_id is null or new.author_id is distinct from r.profile_id then return new; end if;
  if r.status = 'needs_info' then
    perform private.set_custom_status(r.id, 'in_review', 'El cliente respondió');
  end if;
  perform private.notify_permission('custom.view', 'custom_customer_message', 'Mensaje del cliente', r.number,
    '/admin/personalizados/' || r.id, jsonb_build_object('request_id', r.id));
  return new;
end $$;
revoke execute on function private.on_customer_custom_message() from public, anon, authenticated;
create trigger custom_request_messages_customer after insert on public.custom_request_messages
  for each row execute function private.on_customer_custom_message();
