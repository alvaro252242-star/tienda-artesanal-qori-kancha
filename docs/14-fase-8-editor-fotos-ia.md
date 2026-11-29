# Fase 8 · Editor de fotos con IA y vista 360

## Qué hace

En **Panel → Productos → (producto)** hay dos secciones nuevas:

**Originales y editor IA**
1. *Subir originales*: las fotos tal como salen de la cámara (JPG/PNG/WEBP, hasta 20 MB) se guardan en el bucket privado `originals`. **Nunca se modifican ni se borran desde la app** (lo impide la base: un original no puede aprobarse, marcarse como IA ni cambiar de archivo).
2. Por cada original:
   - *Usar tal cual*: copia el original al catálogo público (el original sigue intacto).
   - *Editar con IA* (permiso `ai_images.use`): fondo blanco, fondo crema, mejorar luz y nitidez, escena con madera o una instrucción propia. Cada pedido lleva reglas fijas: no cambiar forma, proporciones, colores, materiales, texturas ni detalles hechos a mano.
3. La IA deja una **propuesta privada** (bucket `processed`) que se muestra al lado del original.
4. Una persona con `catalog.manage` la **aprueba** (se copia al catálogo, marcada `is_ai_generated`) o la **descarta**. Nada llega a la tienda sin esa aprobación. La marca de IA no se puede quitar a mano.
5. En la ficha pública, las fotos aprobadas con IA llevan la nota “Foto real retocada con IA”.

**Vista 360**
- Se suben entre 8 y 72 fotos reales tomadas girando la pieza (mismo encuadre y luz), ordenadas por nombre de archivo. Reemplazar sube una vuelta nueva y quita la anterior.
- En la ficha aparece el visor: se arrastra con mouse o dedo, flechas del teclado, o “Girar sola”. Precarga los cuadros mostrando el avance.

## Proveedor de IA (intercambiable)

- Hoy: **Vercel AI Gateway**, modelo `google/gemini-2.5-flash-image` (≈ US$0,04 por foto). Se puede cambiar con `AI_IMAGE_MODEL` sin tocar código; otro proveedor se agrega implementando `ImageAIProvider` en `src/lib/ai-images/`.
- Credencial: en Vercel se usa el **token OIDC del despliegue** (rota solo, no hay clave que guardar). Fuera de Vercel, `AI_GATEWAY_API_KEY`. Nada de esto llega al navegador (`server-only`).
- `AI_IMAGE_PROVIDER=off` apaga el editor.
- El uso se cobra en el saldo de AI Gateway de la cuenta de Vercel. Hay un tope de **60 ediciones cada 24 horas** en toda la tienda (`private.ai_daily_limit()`), y una misma foto no se edita dos veces a la vez.

## Base de datos (`20261129080000_editor_fotos.sql`)

- `ai_image_jobs`: cada edición con operación, instrucción, proveedor, modelo, estado (`processing → ready → approved/rejected`, o `failed` con el error), quién la pidió y quién la revisó. Solo lectura por RLS (`catalog.view` o `ai_images.use`); escritura solo por funciones:
  - `create_ai_image_job` (ai_images.use; solo desde un original; tope diario).
  - `finish_ai_image_job` (solo quien la lanzó; la propuesta debe existir en `processed/products/<producto>/ai/<trabajo>.*`).
  - `review_ai_image_job` (catalog.manage; al aprobar, la copia debe existir en `catalog/products/<producto>/`).
- Trigger `product_images_guard`: protege originales y la marca de IA.

## Pruebas

`supabase/tests/rls_y_reglas.sql` sección 16: 28 pruebas nuevas (218 en total, todas pasan): permisos, aislamiento del público y clientes, rutas válidas, propuesta que no llega sola al catálogo, aprobación con registro de quién aprobó, original intacto, errores del proveedor registrados.

## Pendiente / notas

- Si el AI Gateway responde “sin saldo”, hay que activar o recargar créditos en Vercel → AI Gateway.
- Las fotos HEIC del iPhone no se aceptan como originales (los modelos no las leen todos); el iPhone las convierte a JPG al compartir.
