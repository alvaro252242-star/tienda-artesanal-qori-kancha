-- Fase 8 · Editor de fotografías con IA (proveedor intercambiable; hoy Vercel AI Gateway).
-- Reglas:
--  * El original nunca se modifica: vive en el bucket privado "originals" como imagen kind='original'.
--  * La IA produce una PROPUESTA en el bucket privado "processed" (ruta products/<producto>/ai/<trabajo>.<ext>).
--  * Nada llega a la tienda sin que una persona con catalog.manage la apruebe; al aprobarla se copia
--    al bucket público "catalog" y queda marcada como is_ai_generated.

create type public.ai_job_status as enum ('processing', 'ready', 'failed', 'approved', 'rejected');

create table public.ai_image_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  source_image_id uuid not null references public.product_images (id) on delete cascade,
  operation text not null check (operation in ('white_background', 'beige_background', 'enhance', 'studio_scene', 'custom')),
  instructions text check (char_length(instructions) <= 500),
  provider text not null check (char_length(provider) between 1 and 60),
  model text not null check (char_length(model) between 1 and 120),
  status public.ai_job_status not null default 'processing',
  result_path text check (char_length(result_path) <= 300),
  error text check (char_length(error) <= 500),
  catalog_image_id uuid references public.product_images (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  check (operation <> 'custom' or char_length(trim(coalesce(instructions, ''))) >= 5)
);
create index ai_image_jobs_product_idx on public.ai_image_jobs (product_id, created_at desc);
create index ai_image_jobs_day_idx on public.ai_image_jobs (created_at);
create trigger audit_ai_image_jobs after insert or update or delete on public.ai_image_jobs
  for each row execute function private.audit_row();

alter table public.ai_image_jobs enable row level security;
create policy "editor IA: ver" on public.ai_image_jobs for select to authenticated
  using ((select private.has_permission('catalog.view')) or (select private.has_permission('ai_images.use')));
-- Sin políticas de escritura: todo pasa por las funciones de abajo.

-- Tope diario de ediciones para que el gasto no se dispare (cuenta todas las de la tienda).
create or replace function private.ai_daily_limit()
returns int language sql immutable set search_path = '' as $$ select 60 $$;
grant execute on function private.ai_daily_limit() to authenticated;

create or replace function public.create_ai_image_job(
  p_source uuid, p_operation text, p_instructions text, p_provider text, p_model text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_img public.product_images;
  v_id uuid;
  v_today int;
begin
  if not private.has_permission('ai_images.use') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v_img from public.product_images where id = p_source;
  if v_img.id is null or v_img.kind <> 'original' then raise exception 'Elige una foto original del producto'; end if;
  if p_operation not in ('white_background', 'beige_background', 'enhance', 'studio_scene', 'custom') then
    raise exception 'Elige qué quieres hacer con la foto';
  end if;
  if p_operation = 'custom' and char_length(trim(coalesce(p_instructions, ''))) < 5 then
    raise exception 'Describe el cambio que quieres';
  end if;
  select count(*) into v_today from public.ai_image_jobs where created_at > now() - interval '24 hours';
  if v_today >= private.ai_daily_limit() then
    raise exception 'Se alcanzó el límite de % ediciones con IA en 24 horas', private.ai_daily_limit();
  end if;
  if exists (select 1 from public.ai_image_jobs where source_image_id = p_source and status = 'processing'
             and created_at > now() - interval '5 minutes') then
    raise exception 'Esta foto ya se está editando; espera a que termine';
  end if;
  insert into public.ai_image_jobs (product_id, source_image_id, operation, instructions, provider, model)
  values (v_img.product_id, p_source, p_operation, nullif(trim(p_instructions), ''), p_provider, p_model)
  returning id into v_id;
  return v_id;
end $$;

-- Cierra el trabajo: con p_error queda fallido; si no, valida que la propuesta exista en "processed".
create or replace function public.finish_ai_image_job(p_job uuid, p_result_path text, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j public.ai_image_jobs;
  v_prefix text;
begin
  if not private.has_permission('ai_images.use') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into j from public.ai_image_jobs where id = p_job for update;
  if j.id is null or j.created_by is distinct from auth.uid() then raise exception 'Trabajo no encontrado'; end if;
  if j.status <> 'processing' then raise exception 'Este trabajo ya terminó'; end if;
  if p_error is not null then
    update public.ai_image_jobs set status = 'failed', error = left(p_error, 500), finished_at = now() where id = p_job;
    return;
  end if;
  v_prefix := 'products/' || j.product_id || '/ai/' || j.id || '.';
  if p_result_path is null or left(p_result_path, char_length(v_prefix)) <> v_prefix or p_result_path like '%/%/%/%/%'
     or not exists (select 1 from storage.objects where bucket_id = 'processed' and name = p_result_path) then
    raise exception 'Ruta de la propuesta no válida';
  end if;
  update public.ai_image_jobs set status = 'ready', result_path = p_result_path, finished_at = now() where id = p_job;
end $$;

-- Revisión humana. Al aprobar, la copia ya debe estar en "catalog" (la sube el servidor con la sesión del revisor).
create or replace function public.review_ai_image_job(p_job uuid, p_approve boolean, p_catalog_path text default null, p_alt text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  j public.ai_image_jobs;
  v_img uuid;
  v_pos int;
begin
  if not private.has_permission('catalog.manage') then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into j from public.ai_image_jobs where id = p_job for update;
  if j.id is null then raise exception 'Trabajo no encontrado'; end if;
  if j.status <> 'ready' then raise exception 'Solo se revisan propuestas listas'; end if;
  if not coalesce(p_approve, false) then
    update public.ai_image_jobs set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now() where id = p_job;
    return null;
  end if;
  if p_catalog_path is null or left(p_catalog_path, char_length('products/' || j.product_id || '/')) <> 'products/' || j.product_id || '/'
     or p_catalog_path like '%..%'
     or not exists (select 1 from storage.objects where bucket_id = 'catalog' and name = p_catalog_path) then
    raise exception 'Ruta de la foto aprobada no válida';
  end if;
  select coalesce(max(position) + 1, 0) into v_pos from public.product_images where product_id = j.product_id and kind = 'catalog';
  insert into public.product_images (product_id, kind, storage_bucket, storage_path, source_image_id, alt, position,
    is_ai_generated, approved_by, approved_at)
  values (j.product_id, 'catalog', 'catalog', p_catalog_path, j.source_image_id, nullif(left(trim(p_alt), 200), ''), v_pos,
    true, auth.uid(), now())
  returning id into v_img;
  update public.ai_image_jobs set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), catalog_image_id = v_img
  where id = p_job;
  return v_img;
end $$;

revoke execute on function public.create_ai_image_job(uuid, text, text, text, text) from public, anon;
revoke execute on function public.finish_ai_image_job(uuid, text, text) from public, anon;
revoke execute on function public.review_ai_image_job(uuid, boolean, text, text) from public, anon;
grant execute on function public.create_ai_image_job(uuid, text, text, text, text) to authenticated;
grant execute on function public.finish_ai_image_job(uuid, text, text) to authenticated;
grant execute on function public.review_ai_image_job(uuid, boolean, text, text) to authenticated;

-- Un original nunca se marca como generado por IA ni se aprueba para la tienda,
-- y una foto del catálogo marcada como IA no puede desmarcarse a mano.
create or replace function private.product_images_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.kind = 'original' and (new.is_ai_generated or new.approved_at is not null or new.storage_bucket <> 'originals') then
    raise exception 'Una foto original no se publica ni se marca como IA';
  end if;
  if tg_op = 'UPDATE' then
    if old.is_ai_generated and not new.is_ai_generated then raise exception 'No se puede quitar la marca de IA'; end if;
    if old.storage_bucket <> new.storage_bucket or old.storage_path <> new.storage_path or old.kind <> new.kind then
      raise exception 'El archivo de una foto no se cambia; sube una nueva';
    end if;
  end if;
  return new;
end $$;
create trigger product_images_guard before insert or update on public.product_images
  for each row execute function private.product_images_guard();
