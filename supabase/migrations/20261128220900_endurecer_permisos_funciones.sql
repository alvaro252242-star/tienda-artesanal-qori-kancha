-- Fase 2 · 10 · Endurecimiento: solo usuarios con sesión pueden llamar las funciones que la requieren.
-- (Aviso del asesor de seguridad de Supabase: funciones SECURITY DEFINER ejecutables por anon.)
-- Todas ya verificaban permisos por dentro; esto cierra además la puerta a llamadas anónimas.
-- Quedan públicas a propósito: create_guest_cart, set_cart_item, reserve_cart, release_cart y get_availability
-- (compras como invitado), que validan el token del carrito.

do $$
declare f text;
begin
  foreach f in array array[
    'public.change_custom_request_status(uuid, public.custom_request_status, text)',
    'public.grant_role(uuid, public.app_role)',
    'public.revoke_role(uuid, public.app_role)',
    'public.mark_notification_read(uuid)',
    'public.my_permissions()',
    'public.my_roles()',
    'public.register_inventory_movement(uuid, uuid, int, public.movement_type, text)',
    'public.request_custom_info(uuid, text)',
    'public.respond_custom_quote(uuid, boolean, text)',
    'public.respond_design_proposal(uuid, public.proposal_status, text)',
    'public.send_custom_quote(uuid)',
    'public.send_design_proposal(uuid)',
    'public.submit_manual_payment(uuid, text, bigint, text, text, public.payment_kind)',
    'public.transfer_inventory(uuid, uuid, uuid, int, text)',
    'public.update_order_status(uuid, public.order_status, text)',
    'public.verify_manual_payment(uuid, boolean, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
