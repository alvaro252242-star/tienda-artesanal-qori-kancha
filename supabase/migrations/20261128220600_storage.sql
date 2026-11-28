-- Fase 2 · 07 · Buckets de Storage y políticas de acceso a archivos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('originals', 'originals', false, 31457280, '{image/jpeg,image/png,image/webp,image/heic}'),
  ('processed', 'processed', false, 31457280, '{image/jpeg,image/png,image/webp}'),
  ('catalog', 'catalog', true, 10485760, '{image/jpeg,image/png,image/webp,video/mp4}'),
  ('cms', 'cms', true, 10485760, '{image/jpeg,image/png,image/webp,image/svg+xml,video/mp4}'),
  ('receipts', 'receipts', false, 10485760, '{image/jpeg,image/png,image/webp,image/heic,application/pdf}'),
  ('custom-requests', 'custom-requests', false, 15728640, '{image/jpeg,image/png,image/webp,image/heic,application/pdf}'),
  ('production', 'production', false, 15728640, '{image/jpeg,image/png,image/webp,image/heic}')
on conflict (id) do nothing;

-- Primer segmento de la ruta del archivo.
create or replace function private.path_part(p_name text, p_index int)
returns text language sql immutable set search_path = '' as $$
  select split_part(p_name, '/', p_index)
$$;

create or replace function private.try_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- Originales: se suben y se leen; nunca se modifican ni se borran desde la app.
create policy "originales: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and (select private.has_permission('catalog.upload')));
create policy "originales: leer" on storage.objects for select to authenticated
  using (bucket_id = 'originals' and (select private.has_permission('catalog.view')));

create policy "procesadas: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'processed' and ((select private.has_permission('ai_images.use')) or (select private.has_permission('catalog.manage'))));
create policy "procesadas: leer" on storage.objects for select to authenticated
  using (bucket_id = 'processed' and (select private.has_permission('catalog.view')));
create policy "procesadas: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'processed' and (select private.has_permission('catalog.manage')));

-- Catálogo y CMS: lectura pública (bucket público); escritura con permiso.
create policy "catálogo: escribir" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "catálogo: actualizar" on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "catálogo: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and (select private.has_permission('catalog.manage')));
create policy "cms: escribir" on storage.objects for insert to authenticated
  with check (bucket_id = 'cms' and (select private.has_permission('cms.edit')));
create policy "cms: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'cms' and (select private.has_permission('cms.edit')));

-- Comprobantes de pago: cada cliente en su carpeta <user_id>/...
create policy "comprobantes: cliente sube en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and private.path_part(name, 1) = (select auth.uid())::text);
create policy "comprobantes: propios o personal" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (private.path_part(name, 1) = (select auth.uid())::text
    or (select private.has_permission('payments.view'))));

-- Personalizaciones: cliente en <user_id>/<solicitud>/...; propuestas en proposals/<solicitud>/...
create policy "personalizados: cliente sube en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'custom-requests' and private.path_part(name, 1) = (select auth.uid())::text
    and (select private.owns_custom_request(private.try_uuid(private.path_part(name, 2)))));
create policy "personalizados: personal sube propuestas" on storage.objects for insert to authenticated
  with check (bucket_id = 'custom-requests' and private.path_part(name, 1) = 'proposals'
    and (select private.has_permission('custom.quote')));
create policy "personalizados: leer" on storage.objects for select to authenticated
  using (bucket_id = 'custom-requests' and (
    private.path_part(name, 1) = (select auth.uid())::text
    or (select private.has_permission('custom.view'))
    or (private.path_part(name, 1) = 'proposals'
        and (select private.owns_custom_request(private.try_uuid(private.path_part(name, 2)))))
  ));

create policy "producción: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'production' and (select private.has_permission('production.manage')));
create policy "producción: leer" on storage.objects for select to authenticated
  using (bucket_id = 'production' and (select private.has_permission('production.view')));
