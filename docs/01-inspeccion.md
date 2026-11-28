# 01 · Inspección inicial del proyecto

Fecha: 28 de noviembre de 2026 · Fase 1

## Archivos existentes

Antes de esta fase la carpeta del proyecto solo tenía dos archivos:

| Archivo | Contenido | Decisión |
|---|---|---|
| `README.md` | Descripción breve y stack previsto (Vercel, Supabase, Resend) | Reescrito con el nombre real de la marca, conservando el stack |
| `.gitignore` | Node, builds, `.env*` (excepto `.env.example`), `.vercel/`, `supabase/.temp/` | Conservado y ampliado |

No había código, migraciones ni configuración. No se eliminó ninguna funcionalidad.

## Conexiones comprobadas

| Servicio | Estado real | Detalle |
|---|---|---|
| **Supabase** | Conectado y funcionando | Un proyecto (`aezhvmqfnxazdokwnzxy`, región us-east-1, Postgres 17, estado `ACTIVE_HEALTHY`). Esquema `public` vacío: sin tablas, funciones ni buckets de Storage. Extensiones activas: `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`. Disponibles para activar: `pg_trgm`, `unaccent`, `citext`, `pg_cron`, `pgmq`, `pg_net`. |
| **GitHub** | Cuenta conectada, **repositorio inexistente o sin acceso** | La cuenta `alvaro252242-star` está vinculada, pero el repositorio `tienda-artesanal-diego` no existe todavía o la app de Claude en GitHub no tiene acceso a él. |
| **Vercel** | Conectado | Hay 5 proyectos de otros trabajos; ninguno de la tienda. Sin dominios. El proyecto se creará al conectar el repositorio. |
| **Figma** | Conectado | Cuenta en plan Starter con asiento de solo lectura (View). Sirve para leer diseños; crear archivos puede estar limitado. |
| **MotionSites** | Conectado | Útil como referencia de animación; no se usará para generar la tienda (el diseño debe ser propio y no de plantilla). |
| **Resend** | Instalación incompleta | Otro hilo del proyecto está terminando la configuración (dominio y remitente). Aquí solo se prepara el adaptador. |
| **Mercado Pago** | Sin cuenta | Se prepara un adaptador de pagos intercambiable; no bloquea el desarrollo. |
| **Proveedor de IA de imágenes** | Sin definir | Arquitectura de proveedores intercambiables; ninguno configurado. |

## Qué funciona hoy

- Base de datos Supabase vacía y sana, lista para migraciones.
- Esqueleto Next.js 16 (App Router, TypeScript, Tailwind CSS 4) creado en esta fase, con identidad visual aplicada, que compila y pasa lint y verificación de tipos.

## Configuraciones faltantes

1. Repositorio GitHub privado `tienda-artesanal-diego` (lo crea el dueño; ver `04-integraciones.md`).
2. Variables de entorno en Vercel y en local (`.env.local`), ver `.env.example`.
3. Dominio propio de la tienda (necesario para Resend y para producción).
4. Cuentas de pago (Mercado Pago u otra pasarela) e IA de imágenes.
5. Datos reales de la empresa: RUC, razón social, dirección, horarios, políticas.
