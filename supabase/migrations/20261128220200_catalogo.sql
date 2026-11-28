-- Fase 2 · 03 · Catálogo: categorías jerárquicas, atributos dinámicos, productos y variantes

create type public.product_status as enum ('draft', 'in_review', 'published', 'archived');
create type public.product_type as enum ('stock', 'unique', 'made_to_order', 'custom_special');
create type public.attribute_type as enum ('text', 'long_text', 'number', 'measure', 'select', 'multiselect', 'boolean', 'color');
create type public.attribute_scope as enum ('product', 'variant', 'personalization');
create type public.image_kind as enum ('original', 'processed', 'catalog', 'angle_360');

-- Categorías ---------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  icon text,
  image_path text,
  position int not null default 0,
  is_visible boolean not null default true,
  accepts_custom_requests boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index categories_parent_idx on public.categories (parent_id, position);
create trigger categories_updated_at before update on public.categories
  for each row execute function private.set_updated_at();

-- Impide ciclos (una categoría no puede ser descendiente de sí misma).
create or replace function private.check_category_cycle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select id, parent_id from public.categories where id = new.parent_id
      union all
      select c.id, c.parent_id from public.categories c join up on c.id = up.parent_id
    ) select 1 from up where id = new.id
  ) then
    raise exception 'Una categoría no puede ser subcategoría de sí misma';
  end if;
  return new;
end $$;
create trigger categories_no_cycle before insert or update of parent_id on public.categories
  for each row execute function private.check_category_cycle();

-- Atributos dinámicos ----------------------------------------------------------------
create table public.attribute_definitions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  label text not null,
  type public.attribute_type not null,
  unit text,
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  scope public.attribute_scope not null default 'product',
  is_filterable boolean not null default false,
  help_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type not in ('select', 'multiselect') or jsonb_array_length(options) > 0),
  check (type <> 'measure' or unit is not null)
);
create trigger attribute_definitions_updated_at before update on public.attribute_definitions
  for each row execute function private.set_updated_at();

create table public.category_attributes (
  category_id uuid not null references public.categories (id) on delete cascade,
  attribute_id uuid not null references public.attribute_definitions (id) on delete cascade,
  is_required boolean not null default false,
  position int not null default 0,
  primary key (category_id, attribute_id)
);

-- Atributos efectivos de una categoría, incluidos los heredados de sus padres.
create or replace function public.category_attribute_tree(p_category uuid)
returns table (attribute_id uuid, key text, label text, type public.attribute_type, unit text,
               options jsonb, scope public.attribute_scope, is_filterable boolean,
               is_required boolean, sort_order int, inherited_from uuid)
language sql stable set search_path = '' as $$
  with recursive chain as (
    select id, parent_id, 0 as depth from public.categories where id = p_category
    union all
    select c.id, c.parent_id, chain.depth + 1 from public.categories c join chain on c.id = chain.parent_id
  )
  select distinct on (ad.id) ad.id, ad.key, ad.label, ad.type, ad.unit, ad.options, ad.scope,
         ad.is_filterable, ca.is_required, ca.position, chain.id
  from chain
  join public.category_attributes ca on ca.category_id = chain.id
  join public.attribute_definitions ad on ad.id = ca.attribute_id
  order by ad.id, chain.depth
$$;

-- Artesanos ----------------------------------------------------------------------------
create table public.artisans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  community text,
  story text,
  photo_path text,
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger artisans_updated_at before update on public.artisans
  for each row execute function private.set_updated_at();

-- Productos -------------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 200),
  description text,
  category_id uuid not null references public.categories (id) on delete restrict,
  product_type public.product_type not null default 'stock',
  is_listed boolean not null default true,
  min_order_qty int not null default 1 check (min_order_qty > 0),
  materials text[] not null default '{}',
  care_instructions text,
  origin text,
  artisan_id uuid references public.artisans (id) on delete set null,
  production_days int check (production_days >= 0),
  is_customizable boolean not null default false,
  status public.product_status not null default 'draft',
  featured boolean not null default false,
  is_new_until date,
  seo_title text,
  seo_description text,
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  is_demo boolean not null default false,
  search_document text generated always as (private.normalize_text(name || ' ' || coalesce(description, ''))) stored,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (product_type <> 'custom_special' or is_listed = false)
);
create index products_category_idx on public.products (category_id, status);
create index products_status_idx on public.products (status) where status = 'published';
create index products_search_trgm on public.products using gin (search_document extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products
  for each row execute function private.set_updated_at();

-- Publicar requiere un permiso propio y registra quién y cuándo.
create or replace function private.guard_product_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not (private.has_permission('catalog.publish') or private.is_service()) then
      raise exception 'Publicar un producto requiere autorización (catalog.publish)' using errcode = '42501';
    end if;
    new.published_at := now();
    new.published_by := auth.uid();
  end if;
  return new;
end $$;
create trigger products_publication before insert or update of status on public.products
  for each row execute function private.guard_product_publication();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{2,64}$'),
  barcode text unique,
  title text,
  option_values jsonb not null default '{}' check (jsonb_typeof(option_values) = 'object'),
  price_cents bigint not null check (price_cents >= 0),
  compare_at_cents bigint check (compare_at_cents is null or compare_at_cents > price_cents),
  currency char(3) not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  weight_g int check (weight_g >= 0),
  length_mm int check (length_mm >= 0),
  width_mm int check (width_mm >= 0),
  height_mm int check (height_mm >= 0),
  hs_code text,
  country_of_origin char(2) not null default 'PE',
  min_stock int not null default 0 check (min_stock >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants (product_id);
create index product_variants_sku_trgm on public.product_variants using gin (sku extensions.gin_trgm_ops);
create unique index product_variants_one_default on public.product_variants (product_id) where is_default;
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function private.set_updated_at();

-- Costos separados: solo personal con finanzas o gestión de catálogo los ve.
create table public.product_variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_cents bigint not null check (cost_cents >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid()
);

create table public.product_attribute_values (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attribute_definitions (id) on delete restrict,
  value_text text,
  value_number numeric,
  value_bool boolean,
  value_json jsonb,
  primary key (product_id, attribute_id)
);
create index product_attribute_values_text_idx on public.product_attribute_values (attribute_id, value_text);
create index product_attribute_values_number_idx on public.product_attribute_values (attribute_id, value_number);

-- Valida que el valor coincida con el tipo del atributo.
create or replace function private.validate_attribute_value()
returns trigger language plpgsql set search_path = '' as $$
declare d public.attribute_definitions;
begin
  select * into d from public.attribute_definitions where id = new.attribute_id;
  if d.type in ('text', 'long_text', 'color') and new.value_text is null then
    raise exception 'El atributo % requiere un texto', d.label;
  elsif d.type in ('number', 'measure') and new.value_number is null then
    raise exception 'El atributo % requiere un número', d.label;
  elsif d.type = 'boolean' and new.value_bool is null then
    raise exception 'El atributo % requiere sí o no', d.label;
  elsif d.type = 'select' and (new.value_text is null or not d.options ? new.value_text) then
    raise exception 'El valor de % debe ser una de sus opciones', d.label;
  elsif d.type = 'multiselect' and (new.value_json is null or jsonb_typeof(new.value_json) <> 'array'
        or exists (select 1 from jsonb_array_elements_text(new.value_json) v where not d.options ? v)) then
    raise exception 'Los valores de % deben ser opciones válidas', d.label;
  end if;
  return new;
end $$;
create trigger product_attribute_values_validate before insert or update on public.product_attribute_values
  for each row execute function private.validate_attribute_value();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  kind public.image_kind not null,
  storage_bucket text not null,
  storage_path text not null,
  source_image_id uuid references public.product_images (id) on delete set null,
  alt text,
  position int not null default 0,
  width int,
  height int,
  is_ai_generated boolean not null default false,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);
create index product_images_product_idx on public.product_images (product_id, kind, position);

create table public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  kind text not null default 'video' check (kind in ('video')),
  storage_path text,
  url text check (url is null or url ~ '^https://'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  check (storage_path is not null or url is not null)
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  description text,
  hero_image_path text,
  is_visible boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger collections_updated_at before update on public.collections
  for each row execute function private.set_updated_at();

create table public.collection_products (
  collection_id uuid not null references public.collections (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null default 0,
  primary key (collection_id, product_id)
);

-- Visibilidad pública ---------------------------------------------------------------------
create or replace function private.product_is_public(p_product uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products where id = p_product and status = 'published' and is_listed)
$$;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- RLS ---------------------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.attribute_definitions enable row level security;
alter table public.category_attributes enable row level security;
alter table public.artisans enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_variant_costs enable row level security;
alter table public.product_attribute_values enable row level security;
alter table public.product_images enable row level security;
alter table public.product_media enable row level security;
alter table public.collections enable row level security;
alter table public.collection_products enable row level security;

create policy "categorías: visibles al público" on public.categories for select to anon, authenticated
  using ((is_visible and archived_at is null) or (select private.has_permission('catalog.view')));
create policy "categorías: gestión" on public.categories for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "atributos: lectura pública" on public.attribute_definitions for select to anon, authenticated using (true);
create policy "atributos: gestión" on public.attribute_definitions for all to authenticated
  using ((select private.has_permission('catalog.attributes'))) with check ((select private.has_permission('catalog.attributes')));
create policy "atributos por categoría: lectura pública" on public.category_attributes for select to anon, authenticated using (true);
create policy "atributos por categoría: gestión" on public.category_attributes for all to authenticated
  using ((select private.has_permission('catalog.attributes'))) with check ((select private.has_permission('catalog.attributes')));

create policy "artesanos: visibles" on public.artisans for select to anon, authenticated
  using (is_visible or (select private.has_permission('catalog.view')));
create policy "artesanos: gestión" on public.artisans for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "productos: publicados o personal" on public.products for select to anon, authenticated
  using ((status = 'published' and is_listed) or (select private.has_permission('catalog.view')));
create policy "productos: crear" on public.products for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));
create policy "productos: editar" on public.products for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
-- Sin política DELETE: se archivan (status = 'archived'). El borrado real es un procedimiento del dueño.

create policy "variantes: de productos públicos o personal" on public.product_variants for select to anon, authenticated
  using ((is_active and (select private.product_is_public(product_id))) or (select private.has_permission('catalog.view')));
create policy "variantes: gestión" on public.product_variants for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "costos: finanzas o catálogo" on public.product_variant_costs for select to authenticated
  using ((select private.has_permission('finance.view')) or (select private.has_permission('catalog.manage')));
create policy "costos: gestión" on public.product_variant_costs for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "valores de atributos: públicos o personal" on public.product_attribute_values for select to anon, authenticated
  using ((select private.product_is_public(product_id)) or (select private.has_permission('catalog.view')));
create policy "valores de atributos: gestión" on public.product_attribute_values for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "imágenes: aprobadas de catálogo o personal" on public.product_images for select to anon, authenticated
  using ((kind in ('catalog', 'angle_360') and approved_at is not null and (select private.product_is_public(product_id)))
    or (select private.has_permission('catalog.view')));
create policy "imágenes: subir" on public.product_images for insert to authenticated
  with check ((select private.has_permission('catalog.upload')) and approved_at is null);
create policy "imágenes: gestión" on public.product_images for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy "imágenes: borrar no originales" on public.product_images for delete to authenticated
  using (kind <> 'original' and (select private.has_permission('catalog.manage')));

create policy "videos: públicos o personal" on public.product_media for select to anon, authenticated
  using ((select private.product_is_public(product_id)) or (select private.has_permission('catalog.view')));
create policy "videos: gestión" on public.product_media for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create policy "colecciones: visibles o personal" on public.collections for select to anon, authenticated
  using ((is_visible and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or (select private.has_permission('catalog.view')));
create policy "colecciones: gestión" on public.collections for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy "productos de colección: lectura" on public.collection_products for select to anon, authenticated using (true);
create policy "productos de colección: gestión" on public.collection_products for all to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));

create trigger audit_products after insert or update or delete on public.products
  for each row execute function private.audit_row();
create trigger audit_product_variants after insert or update or delete on public.product_variants
  for each row execute function private.audit_row();
create trigger audit_product_variant_costs after insert or update or delete on public.product_variant_costs
  for each row execute function private.audit_row();
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function private.audit_row();
