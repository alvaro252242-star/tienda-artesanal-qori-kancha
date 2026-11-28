# Artesanías Qori Kancha

Plataforma de comercio electrónico, administración, inventario, POS e IA de fotografías para la tienda física y online de Artesanías Qori Kancha.

## Stack

- **Next.js 16** (App Router, TypeScript, Tailwind CSS 4), desplegado en **Vercel**
- **Supabase**: PostgreSQL con RLS, Auth y Storage
- **Resend** para correos (se activa con `RESEND_API_KEY`)
- Integraciones intercambiables para pagos, IA de imágenes, envíos y comprobantes

## Estado

**Fase 1 completada**: inspección, arquitectura, esquema propuesto, identidad visual y esqueleto con sistema de diseño. Ampliada con el catálogo multicategoría y el módulo de pedidos personalizados (etapa A). Ver [docs/](docs/).

| Documento | Contenido |
|---|---|
| [01-inspeccion.md](docs/01-inspeccion.md) | Estado del proyecto y conexiones |
| [02-arquitectura.md](docs/02-arquitectura.md) | Arquitectura, roles, inventario, estructura de carpetas |
| [03-base-de-datos.md](docs/03-base-de-datos.md) | Esquema propuesto, RLS y Storage |
| [04-integraciones.md](docs/04-integraciones.md) | Integraciones pendientes y variables de entorno |
| [05-plan-de-ejecucion.md](docs/05-plan-de-ejecucion.md) | Fases 1 a 11 |
| [06-identidad-visual.md](docs/06-identidad-visual.md) | Paleta, tipografía, componentes |
| [08-fase-2-seguridad.md](docs/08-fase-2-seguridad.md) | Base de datos, autenticación, permisos y pruebas de la Fase 2 |
| [07-ampliacion-multicategoria.md](docs/07-ampliacion-multicategoria.md) | Tienda multicategoría, atributos dinámicos y "Crea tu artesanía" |

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # completa los valores en tu computadora, nunca en GitHub
npm run dev                  # http://localhost:3000
```

Comprobaciones: `npm run lint`, `npm run typecheck`, `npm run build`.
