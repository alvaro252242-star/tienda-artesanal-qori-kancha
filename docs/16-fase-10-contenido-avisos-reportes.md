# 16 · Fase 10: contenido editable, avisos y reportes

## Contenido de la web (`/admin/contenido`)
Bloques editables: barra de anuncios, portada (con imagen opcional), títulos de secciones y la sección "Crea tu artesanía".

- **Guardar** crea un borrador nuevo (`cms_save_draft`, permiso `cms.edit`). No cambia la web.
- **Vista previa** (`/admin/contenido/vista-previa/[id]`) muestra el borrador con el diseño real antes de publicarlo.
- **Publicar ahora o programar** (`cms_publish`, permiso `cms.publish`). La hora se ingresa en hora de Perú.
- **Cancelar programación** (`cms_unschedule`) devuelve la versión a borrador mientras no haya salido.
- La web muestra la versión publicada más reciente cuya fecha ya llegó (`cms_current`). Sin versiones publicadas se usan los textos originales (`DEFAULTS` en `src/modules/cms/blocks.ts`).
- Nada se borra: todas las versiones quedan como historial y se auditan.
- Los campos tienen largo máximo y los enlaces solo pueden ser rutas de la tienda (`/…`) o `https://`, validado en la app (zod) y en la base (`cms_links_ok`). Así un cambio de texto no rompe el diseño.
- Imágenes de portada: bucket `cms`, carpeta `home/`, JPG/PNG/WEBP hasta 10 MB.

## Avisos (`/admin/avisos` y `/cuenta/avisos`)
Lista de las notificaciones que la base ya genera (pagos por verificar, solicitudes, devoluciones, tareas). Cada persona ve solo las suyas (RLS). Al tocar un aviso se marca como leído y abre su enlace (solo enlaces internos). "Marcar todo como leído" usa `mark_all_notifications_read`. El resumen del dueño muestra los avisos sin leer.

## Reportes (`/admin/reportes`, permiso `reports.view`)
`sales_report(desde, hasta, agrupación)` agrupa por producto, categoría, canal, día o mes. Cuenta solo pedidos cobrados y excluye pruebas. Rango máximo de 2 años. Descarga en CSV compatible con Excel (`/admin/reportes/csv`, con protección contra fórmulas inyectadas).

## Pendiente
- **Correos automáticos (Resend):** la conexión con Resend no está completa. Los avisos quedan en el panel; cuando se configure `RESEND_API_KEY` y el dominio, se agregará el envío por correo con reintentos usando la cola `jobs` que ya existe.

## Pruebas
Sección 18 de `supabase/tests/rls_y_reglas.sql`: permisos de edición/publicación, enlaces inválidos rechazados, programación, cancelación, `cms_current`, avisos solo propios y reporte que coincide con la suma directa. 261/261 en local.
