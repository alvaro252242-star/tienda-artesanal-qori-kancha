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
