-- El costo de producción es dato de finanzas: va en su propia tabla, visible solo con finance.view.
-- (La columna production_orders.cost_cents queda siempre vacía para no exponerla a quien ve producción.)
create table public.production_costs (
  production_id uuid primary key references public.production_orders (id) on delete cascade,
  cost_cents bigint not null check (cost_cents >= 0),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.production_costs enable row level security;
create policy "costos de producción: finanzas" on public.production_costs for select to authenticated
  using ((select private.has_permission('finance.view')));
create trigger audit_production_costs after insert or update or delete on public.production_costs
  for each row execute function private.audit_row();
alter table public.production_orders add constraint production_orders_no_cost check (cost_cents is null);

create or replace function public.set_production_cost(p_order uuid, p_cost_cents bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('finance.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from public.production_orders where id = p_order) then raise exception 'Orden no encontrada'; end if;
  if p_cost_cents is null then
    update public.production_costs set cost_cents = 0, updated_by = auth.uid(), updated_at = now() where production_id = p_order;
    return;
  end if;
  if p_cost_cents < 0 then raise exception 'El costo no puede ser negativo'; end if;
  insert into public.production_costs (production_id, cost_cents) values (p_order, p_cost_cents)
  on conflict (production_id) do update set cost_cents = excluded.cost_cents, updated_by = auth.uid(), updated_at = now();
end $$;
revoke execute on function public.set_production_cost(uuid, bigint) from public, anon;
grant execute on function public.set_production_cost(uuid, bigint) to authenticated;
