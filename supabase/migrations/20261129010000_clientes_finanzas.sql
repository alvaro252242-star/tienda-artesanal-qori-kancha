-- Fase 5 · Clientes y finanzas del panel del dueño.
-- Todo sale de datos reales: pagos aprobados, pedidos y gastos que registra el dueño.
-- Las operaciones en modo prueba (is_test) no cuentan como ingresos.

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default (now() at time zone 'America/Lima')::date,
  category text not null check (category in ('materiales', 'mano_de_obra', 'envios', 'alquiler', 'servicios', 'publicidad', 'comisiones', 'otros')),
  description text not null check (char_length(description) between 2 and 300),
  amount_cents bigint not null check (amount_cents > 0),
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (spent_on desc);
alter table public.expenses enable row level security;
create policy "gastos: ver con finanzas" on public.expenses for select to authenticated
  using ((select private.has_permission('finance.view')));
create policy "gastos: registrar" on public.expenses for insert to authenticated
  with check ((select private.has_permission('finance.manage')));
create policy "gastos: corregir" on public.expenses for update to authenticated
  using ((select private.has_permission('finance.manage'))) with check ((select private.has_permission('finance.manage')));
create policy "gastos: borrar" on public.expenses for delete to authenticated
  using ((select private.has_permission('finance.manage')));
create trigger audit_expenses after insert or update or delete on public.expenses
  for each row execute function private.audit_row();

-- Resumen por moneda del periodo [p_from, p_to] (fechas de Lima).
create or replace function public.finance_summary(p_from date, p_to date)
returns table (
  currency char(3), revenue_cents bigint, payments_count int, orders_count int, sales_cents bigint,
  cogs_cents bigint, items_without_cost int, expenses_cents bigint
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('finance.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Periodo no válido'; end if;
  return query
  with pay as (
    select pa.currency, sum(pa.amount_cents)::bigint s, count(*)::int n
    from public.payments pa
    where pa.status = 'approved' and not pa.is_test
      and (coalesce(pa.verified_at, pa.created_at) at time zone 'America/Lima')::date between p_from and p_to
    group by pa.currency
  ), ord as (
    select o.id, o.currency, o.total_cents from public.orders o
    where o.status in ('paid', 'preparing', 'shipped', 'in_transit', 'delivered') and not o.is_test
      and (o.created_at at time zone 'America/Lima')::date between p_from and p_to
  ), sales as (
    select ord.currency, count(*)::int n, sum(ord.total_cents)::bigint s from ord group by ord.currency
  ), cogs as (
    select ord.currency, coalesce(sum(oi.quantity * c.cost_cents), 0)::bigint s, count(*) filter (where c.cost_cents is null)::int missing
    from ord join public.order_items oi on oi.order_id = ord.id
    left join public.product_variant_costs c on c.variant_id = oi.variant_id
    group by ord.currency
  ), exp as (
    select e.currency, sum(e.amount_cents)::bigint s from public.expenses e where e.spent_on between p_from and p_to group by e.currency
  ), cur as (
    select pay.currency c from pay union select sales.currency from sales union select exp.currency from exp
  )
  select cur.c, coalesce(pay.s, 0), coalesce(pay.n, 0), coalesce(sales.n, 0), coalesce(sales.s, 0),
         coalesce(cogs.s, 0), coalesce(cogs.missing, 0), coalesce(exp.s, 0)
  from cur
  left join pay on pay.currency = cur.c
  left join sales on sales.currency = cur.c
  left join cogs on cogs.currency = cur.c
  left join exp on exp.currency = cur.c
  order by cur.c;
end $$;

-- Ingresos cobrados por día (para el gráfico).
create or replace function public.finance_daily(p_from date, p_to date)
returns table (day date, currency char(3), revenue_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('finance.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Periodo no válido'; end if;
  return query
  select (coalesce(pa.verified_at, pa.created_at) at time zone 'America/Lima')::date d, pa.currency, sum(pa.amount_cents)::bigint
  from public.payments pa
  where pa.status = 'approved' and not pa.is_test
    and (coalesce(pa.verified_at, pa.created_at) at time zone 'America/Lima')::date between p_from and p_to
  group by 1, 2 order by 1;
end $$;

-- Productos más vendidos del periodo.
create or replace function public.finance_top_products(p_from date, p_to date, p_limit int default 10)
returns table (product_id uuid, product_name text, units bigint, sales_cents bigint, currency char(3))
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('finance.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select oi.product_id, max(oi.product_name), sum(oi.quantity)::bigint, sum(oi.quantity * oi.unit_price_cents - oi.discount_cents)::bigint, o.currency
  from public.order_items oi join public.orders o on o.id = oi.order_id
  where o.status in ('paid', 'preparing', 'shipped', 'in_transit', 'delivered') and not o.is_test
    and (o.created_at at time zone 'America/Lima')::date between p_from and p_to
  group by oi.product_id, o.currency
  order by 4 desc limit least(greatest(coalesce(p_limit, 10), 1), 50);
end $$;

-- Lista de clientes con su historial de compras (registrados e invitados).
create or replace function public.customer_overview(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, full_name text, email text, phone text, country char(2), is_registered boolean, created_at timestamptz,
  orders_count int, paid_orders int, spent_cents bigint, last_order_at timestamptz, custom_requests int
) language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not private.has_permission('customers.view') then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select c.id, c.full_name, c.email::text, c.phone, c.country, c.profile_id is not null, c.created_at,
    (select count(*)::int from public.orders o where o.customer_id = c.id and not o.is_test),
    (select count(*)::int from public.orders o where o.customer_id = c.id and not o.is_test
       and o.status in ('paid', 'preparing', 'shipped', 'in_transit', 'delivered')),
    (select coalesce(sum(pa.amount_cents), 0)::bigint from public.payments pa join public.orders o on o.id = pa.order_id
       where o.customer_id = c.id and pa.status = 'approved' and not pa.is_test),
    (select max(o.created_at) from public.orders o where o.customer_id = c.id),
    (select count(*)::int from public.custom_requests cr where cr.customer_id = c.id)
  from public.customers c
  where not c.is_demo and (v_q is null
    or c.email::text ilike '%' || v_q || '%' or c.full_name ilike '%' || v_q || '%' or c.phone ilike '%' || v_q || '%')
  order by coalesce((select max(o.created_at) from public.orders o where o.customer_id = c.id), c.created_at) desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

revoke execute on function public.finance_summary(date, date) from public, anon;
revoke execute on function public.finance_daily(date, date) from public, anon;
revoke execute on function public.finance_top_products(date, date, int) from public, anon;
revoke execute on function public.customer_overview(text, int, int) from public, anon;
grant execute on function public.finance_summary(date, date) to authenticated;
grant execute on function public.finance_daily(date, date) to authenticated;
grant execute on function public.finance_top_products(date, date, int) to authenticated;
grant execute on function public.customer_overview(text, int, int) to authenticated;
