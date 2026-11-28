# 08 · Fase 2: base de datos, autenticación, roles, permisos y seguridad

Fecha: 28 de noviembre de 2026.

## Qué se construyó

### Base de datos (`supabase/migrations/`)

| Migración | Contenido |
|---|---|
| `…220000_identidad_y_permisos` | Roles (dueño, trabajador, cliente), 40 permisos por módulo (5 sensibles), perfiles, trabajadores, permisos individuales, funciones `has_permission`, `is_owner`, `is_staff`, `my_permissions`, `grant_role` |
| `…220100_configuracion_auditoria` | Configuración de la tienda, auditoría inmutable por triggers, notificaciones internas, cola de trabajos con reintentos |
| `…220200_catalogo` | Categorías jerárquicas sin ciclos, atributos dinámicos con validación de tipo, productos (stock, pieza única, por encargo, especial), variantes, costos separados, imágenes, videos, colecciones, artesanos. Publicar exige `catalog.publish` |
| `…220300_inventario` | Inventario por variante y ubicación, movimientos que no se pueden borrar ni editar, entradas y ajustes con motivo obligatorio, transferencias, reservas con vencimiento, disponibilidad pública, alertas de stock bajo |
| `…220400_clientes_pedidos_pagos` | Clientes, direcciones, carritos (también de invitado con token), reserva de todo el carrito, pedidos con transiciones de estado válidas e historial, notas internas, devoluciones, favoritos, reseñas solo tras compra entregada, métodos de pago, pagos manuales con verificación humana, eventos de webhook idempotentes |
| `…220500_personalizaciones` | "Crea tu artesanía": solicitudes, adjuntos, mensajes (con notas internas), cotizaciones y propuestas con versiones, 14 estados con transiciones controladas, aceptar cotización crea el pedido especial, anticipo verificado aprueba la solicitud |
| `…220600_storage` | 7 buckets con límites de tamaño y tipo, y políticas por carpeta |
| `…220700_datos_iniciales` | 8 categorías, 28 subcategorías, 19 atributos sugeridos, ubicación "Tienda principal" (datos reales y editables, no de demostración) |
| `…220800_tareas_programadas` | Liberación automática de reservas vencidas cada minuto (`pg_cron`) |
| `…220900_endurecer_permisos_funciones` | Quita a visitantes sin sesión la ejecución de 16 funciones que exigen sesión. Solo quedan públicas las del carrito de invitado y la disponibilidad |

Las 50 tablas tienen RLS activo.

### Autenticación en la web

- Ingreso, registro, recuperación y cambio de contraseña (`/ingresar`, `/registro`, `/recuperar`, `/cuenta/nueva-contrasena`), con validación en servidor y mensajes en español.
- `/auth/confirm` recibe los enlaces de correo (confirmación y recuperación).
- `src/proxy.ts` refresca la sesión y envía a `/ingresar` a quien entra sin sesión a `/cuenta`, `/admin`, `/trabajo` o `/pos`.
- Cada página privada vuelve a verificar en el servidor: `/admin` solo dueño, `/trabajo` solo trabajadores activos. Sin permiso se muestra "Acceso restringido" (403).
- Redirecciones solo a rutas internas (evita redirecciones abiertas).
- Mi cuenta, panel del dueño y panel de trabajo muestran datos reales de la sesión; sus módulos aparecen como "En construcción" con su fase.

## Pruebas

| Prueba | Resultado |
|---|---|
| `supabase/tests/rls_y_reglas.sql` (seguridad y reglas de negocio) | 48 de 48 en base local y 48 de 48 en Supabase (producción) |
| `supabase/tests/local/concurrencia.sh` (compradores simultáneos por la última unidad) | 20, 25 y 40 compradores a la vez: exactamente 1 reserva, el resto rechazado |
| Asesor de seguridad de Supabase | Solo avisos esperados (ver abajo) |
| Lint, tipos y compilación de Next.js | Sin errores |
| Rutas protegidas sin sesión | Redirigen a `/ingresar` conservando el destino |
| Validación de formularios | Mensajes de error por campo |

El archivo de pruebas se ejecuta como un solo bloque y al final se deshace todo, así que también se puede correr en Supabase sin dejar datos.

## Seguridad: resumen

- Clientes solo ven su propia información (probado entre dos clientes).
- Trabajadores sin permisos extra no ven costos, finanzas, auditoría ni pueden moverse stock ni darse permisos.
- Ningún permiso sensible (finanzas, usuarios, configuración, reportes) puede asignarse a un rol completo.
- El rol de dueño no se asigna desde la aplicación; solo desde la consola de Supabase con `private.bootstrap_owner('correo')`.
- El stock solo cambia con funciones que bloquean filas. El historial de movimientos y la auditoría no se pueden modificar ni borrar.
- Un pago informado (captura de Yape/Plin) queda "pendiente de verificación" hasta que alguien con `payments.verify` lo aprueba.
- Tokens de carrito de invitado guardados solo como hash.

### Avisos del asesor de Supabase que son intencionales

- Funciones del carrito de invitado (`create_guest_cart`, `set_cart_item`, `reserve_cart`, `release_cart`) y `get_availability` se pueden llamar sin sesión porque la tienda permite comprar como invitado. Validan el token y el stock por dentro.
- Las funciones `SECURITY DEFINER` que usan usuarios con sesión verifican el permiso adentro (`has_permission`, `is_owner`), así que el aviso "authenticated puede ejecutar" es esperado.
- `rls_auto_enable` es una función propia de Supabase.

## Pasos pendientes del dueño

1. ~~Aplicar la base de datos en Supabase~~ Hecho el 28/11/2026 (migraciones 1 a 10 y pruebas 48/48).
2. Registrarse en la web y pedir que se ejecute `select private.bootstrap_owner('su-correo');` para tener el rol de dueño.
3. En Supabase → Authentication → URL Configuration: Site URL con el dominio final y `https://<dominio>/auth/confirm` en Redirect URLs (además de `http://localhost:3000/auth/confirm` para desarrollo).
4. En Supabase → Authentication → Providers → Email: activar "Confirm email" y la protección contra contraseñas filtradas.
5. Mientras Resend no esté configurado, Supabase envía los correos de autenticación con su servidor por defecto, que tiene un límite bajo de envíos por hora. Cuando Resend esté listo se configura como SMTP de Supabase.

## Limitaciones conocidas

- Desde el entorno de desarrollo en la nube no hay conexión de red a Supabase, por eso el ingreso real se probará en el despliegue de Vercel o en la computadora del dueño.
- Los límites de intentos de ingreso los aplica Supabase Auth. Los límites para formularios propios (por ejemplo "Crea tu artesanía") se agregan en la Fase 3.
- Producción, POS, caja, envíos, CMS e IA tendrán sus tablas en sus fases.
