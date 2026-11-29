# 04 · Integraciones pendientes y variables de entorno

Ninguna integración externa se presenta como funcionando si no está configurada. Cada una tiene un adaptador que informa `no_configurado`.

## Estado

| Integración | Estado | Qué falta | Bloquea |
|---|---|---|---|
| GitHub | Cuenta conectada, repositorio no creado o sin acceso | Crear repo privado `tienda-artesanal-diego` y dar acceso a la app de Claude | Subir el código (Fase 1 queda en la carpeta del proyecto mientras tanto) |
| Supabase | Conectado, vacío | Aprobar el esquema para aplicar migraciones (Fase 2) | Nada |
| Vercel | Conectado | Crear el proyecto al existir el repo; cargar variables | Despliegue |
| Dominio | No hay | Comprar o indicar dominio | Correos con remitente propio, producción |
| Resend | Conector incompleto; otro hilo lo está configurando | `RESEND_API_KEY`, dominio verificado, remitente | Solo los correos (las notificaciones internas funcionan sin él) |
| Mercado Pago | Sin cuenta | Crear cuenta y credenciales de prueba y producción | Cobro con tarjeta online. Yape, Plin, transferencia y efectivo funcionan como pagos manuales con verificación |
| Otras pasarelas en Perú | Por evaluar | Comparar Mercado Pago, Izipay, Niubiz, Culqi, PayPal (internacional) en Fase 9 con tarifas vigentes | — |
| Comprobantes electrónicos (SUNAT) | Sin proveedor | Elegir OSE/PSE (por ejemplo Nubefact u otro) y RUC | Boletas y facturas electrónicas desde el POS |
| IA de imágenes | Sin proveedor | Elegir proveedor(es) en Fase 8 y su clave | Editor IA (la carga de fotos originales y la aprobación funcionan sin IA) |
| Tipos de cambio | Manual | Opcional: API de tipo de cambio | — |
| Transportistas | Manual | APIs de transportistas cuando se elijan | Seguimiento automático |

## Variables de entorno

Se listan en `.env.example` (sin valores). En local se copian a `.env.local`, que Git ignora. En producción se cargan en Vercel → Project → Settings → Environment Variables. **Nunca se escriben en el código ni se envían por chat.**

| Variable | Dónde | Pública | Cuándo |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Vercel | Sí | Fase 2 |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel | Sí | Fase 2 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel | Sí (protegida por RLS) | Fase 2 |
| `SUPABASE_SECRET_KEY` | Vercel (solo servidor) | **No** | Fase 2 |
| `RESEND_API_KEY` | Vercel o secreto de Supabase | **No** | Cuando Resend esté listo |
| `EMAIL_FROM` | Vercel | No | Con Resend |
| `MERCADOPAGO_ACCESS_TOKEN` | Vercel | **No** | Fase 9 |
| `MERCADOPAGO_WEBHOOK_SECRET` | Vercel | **No** | Fase 9 |
| `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY` | Vercel | Sí | Fase 9 |
| `AI_IMAGE_PROVIDER` (opcional: `off` apaga el editor) y `AI_IMAGE_MODEL` (opcional) | Vercel | No | Fase 8 ✅ |
| `AI_GATEWAY_API_KEY` (solo fuera de Vercel; en Vercel se usa el token OIDC automático) | Local | **No** | Fase 8 ✅ |
| `INVOICING_PROVIDER_TOKEN` | Vercel | **No** | Cuando se elija OSE/PSE |
| `CRON_SECRET` | Vercel | **No** | Fase 10 |

Las claves de Supabase y la URL se pueden leer con el conector y cargar en Vercel sin que nadie las copie a mano; la clave secreta se cargará como variable sensible.

## Lo que necesito del dueño (sin publicar credenciales)

1. Crear el repositorio privado en GitHub (paso a paso en el mensaje del hilo).
2. Confirmar o ajustar la propuesta de base de datos y roles.
3. Datos del negocio: razón social, RUC, dirección de la tienda, horarios, redes sociales, políticas de cambios y devoluciones.
4. Logotipo en archivo (SVG o PNG grande) si existe; si no, se usa el rótulo de las imágenes como base tipográfica.
5. Fotografías reales de productos (aunque sean del celular) para las primeras pruebas del catálogo.
