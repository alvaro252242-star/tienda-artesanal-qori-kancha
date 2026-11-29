# 17 · Fase 11: pruebas finales, seguridad y lanzamiento

## Seguridad (revisada el 29-nov-2026)
- **Asesor de Supabase:** las funciones que el asesor marca como "ejecutables" son las previstas: las de compra como invitado validan el token del carrito y las del panel verifican el permiso por dentro (`private.has_permission`), comprobado en las pruebas de la base (261/261). Se cerró la única que no debía estar expuesta (`rls_auto_enable`, función interna del disparador de RLS).
- **Pendiente del dueño:** activar "Leaked password protection" en Supabase → Authentication → Settings (rechaza contraseñas filtradas en internet). Puede requerir plan Pro.
- **Cabeceras:** HSTS (solo HTTPS), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (cámara solo para el escáner propio) y `Content-Security-Policy` con `frame-ancestors`, `base-uri`, `form-action` y `object-src`.
- **Claves:** solo la clave pública (publishable) de Supabase llega al navegador. Las secretas viven en variables de entorno de Vercel y el módulo `src/lib/env.ts` es `server-only`: si algún componente del navegador lo importara, la compilación falla.
- **Descargas:** el CSV de reportes exige permiso y neutraliza fórmulas (`=`, `+`, `-`, `@`) para que Excel no las ejecute.

## Rendimiento
- 78 índices nuevos para todas las llaves foráneas que no tenían (migración `20261129110000_rendimiento_seguridad.sql`): acelera pedidos, inventario, reseñas y reportes cuando crezca el volumen.
- Páginas públicas en caché con etiquetas (`cacheTag`) y refresco al guardar; imágenes optimizadas con `next/image`.

## Pruebas en el navegador (Playwright)
`e2e/`: 20 recorridos × 2 pantallas (escritorio y celular): portada, búsqueda, ficha de producto, carrito, "Crea tu artesanía", seguimiento, ingreso/registro, 404, cabeceras de seguridad, que ninguna página se desplace a los lados en celular, y que sin sesión ninguna parte privada (panel, finanzas, reportes, cuenta) se abra.
- Local: `BASE_URL=http://localhost:3000 npm run e2e`.
- Automático: `.github/workflows/e2e.yml` las corre contra la web publicada después de cada despliegue de producción.
- Solo leen: nunca crean pedidos ni datos en producción.

## Respaldos
- Supabase hace respaldos diarios automáticos (plan gratuito: 7 días de historial, sin restauración a un punto exacto; plan Pro: restauración a cualquier punto).
- El esquema completo está versionado en `supabase/migrations/` (GitHub), así que la estructura se puede recrear desde cero.
- Recomendado antes del lanzamiento: descargar un respaldo manual desde Supabase → Database → Backups, y guardar copia de las fotos del bucket `catalog`.

## Lista de lanzamiento
| Punto | Estado |
|---|---|
| Web en Vercel con HTTPS | ✅ https://qori-kancha.vercel.app |
| Base con RLS en todas las tablas y pruebas automáticas | ✅ 261/261 |
| Cabeceras de seguridad | ✅ |
| Pruebas en el navegador | ✅ 38 recorridos |
| Dominio propio (ej. qorikancha.pe) | ⏳ Comprar el dominio; luego se conecta en Vercel → Domains y se actualiza `NEXT_PUBLIC_SITE_URL` y la URL de Auth en Supabase |
| Protección de contraseñas filtradas | ⏳ Activar en Supabase |
| Pasarela de pago con tarjeta | ⏳ Cuando haya cuenta (Mercado Pago u otra) |
| Correos automáticos (Resend) | ⏳ Cuenta Resend + dominio verificado |
| Editor de fotos IA | ⏳ Tarjeta registrada en Vercel → AI Gateway |
| Cargar productos reales con fotos y precios | ⏳ Dueño |
