-- Fase 2 · 09 · Tareas programadas: libera cada minuto las reservas de stock vencidas.
-- pg_cron solo existe en Supabase; en una base local este paso se omite.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('liberar-reservas-vencidas', '* * * * *', 'select private.release_expired_reservations()');
  else
    raise notice 'pg_cron no disponible: se omite la programación';
  end if;
end $$;
