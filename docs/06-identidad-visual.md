# 06 · Identidad visual

Basada en los tres renders de la futura tienda física (`docs/referencias/`).

## Lo que dicen las imágenes

- **Muro de listones de madera** con luz cálida indirecta detrás del rótulo: la pieza protagonista. Ritmo vertical, textura natural.
- **Rótulo** "ARTESANÍAS / QORI / KANCHA" en mayúsculas con serifa clásica, letras retroiluminadas en tono dorado cálido.
- **Muebles** lacados en taupe y crema, nichos iluminados, mucho espacio entre prendas: cada pieza tiene su lugar.
- **Fotografía en blanco y negro** de llamas en los Andes: tradición y origen, con un tratamiento editorial sobrio.
- **Productos**: tejidos de alpaca en crema, gris, negro y rayas; sombreros de paja. Los colores del producto son los que dan vida; el entorno es neutro.

## Alcance de la marca

**ARTESANÍAS QORI KANCHA · Arte, cultura y tradición hecha a mano.** La tienda vende cerámica, carteras y bolsos, mochilas, textiles y prendas, recuerdos, decoración, accesorios y piezas personalizadas. La ropa es una categoría más: ninguna imagen de una sola categoría representa a toda la marca. La portada muestra la diversidad con accesos por categoría.

Mientras no haya fotos reales de productos, las categorías se representan con ilustraciones de línea fina sobre nichos iluminados (como los de la tienda). Se reemplazan por fotografías reales desde el CMS; no se usan imágenes generadas que puedan confundirse con productos reales.

## Principios para la web

1. El entorno es neutro y cálido; el color lo pone la fotografía del producto.
2. Mucho aire. Pocas tarjetas: productos sobre fondo continuo, como en los nichos de la tienda.
3. Serifa para la voz de la marca, sans limpia para la información.
4. Detalles de madera y luz como acentos (líneas finas, el ritmo de listones), nunca como textura de fondo pesada.
5. Movimiento lento y discreto: aparición suave al hacer scroll, zoom leve en fotos. Respeta `prefers-reduced-motion`.

## Paleta

| Token | Hex | Uso |
|---|---|---|
| `--color-warm-white` | `#FBF8F3` | Fondo principal |
| `--color-cream` | `#F3EDE3` | Secciones alternas, paneles |
| `--color-beige` | `#E4D9C8` | Bordes suaves, fondos de imagen |
| `--color-taupe` | `#B9AC9A` | Muebles: separadores, estados inactivos |
| `--color-wood` | `#B4875A` | Listones: acentos, enlaces activos |
| `--color-wood-light` | `#D2B08A` | Hover sobre madera, fondos de etiquetas |
| `--color-glow` | `#C9A86A` | Luz del rótulo: detalles mínimos (líneas, iconos de destacado) |
| `--color-brown` | `#5E4532` | Botón principal, encabezados de panel |
| `--color-ink` | `#1F1B18` | Texto principal, negro suave |
| `--color-ink-muted` | `#6B625A` | Texto secundario |

Estados del sistema (pedidos, stock) usan versiones apagadas: verde oliva `#5F7A52`, ámbar `#B7863B`, terracota `#A4553F`, azul pizarra `#4F6375`. Sin colores saturados ni gradientes decorativos.

Contraste verificado: `ink` sobre `warm-white` ≈ 16:1; `ink-muted` sobre `warm-white` ≈ 5,6:1; `warm-white` sobre `brown` ≈ 8,3:1 (AA o mejor). `wood` sobre `warm-white` da 3:1: sirve para líneas, iconos y textos grandes, no para texto pequeño (los enlaces usan `brown`).

## Tipografía

- **Cormorant Garamond** (títulos, nombre de la marca, citas): serifa clásica de alto contraste, cercana al rótulo de la tienda. Títulos grandes con interletrado amplio en mayúsculas para el logotipo.
- **Manrope** (texto, interfaz, paneles, POS): sans geométrica cálida, muy legible en tamaños pequeños y en cifras.
- Escala: 12 · 14 · 16 · 18 · 22 · 28 · 36 · 48 · 64 px. Texto base 16 px; en paneles 14 px.

## Componentes base

- **Botón principal**: fondo `brown`, texto `warm-white`, esquinas casi rectas (2 px), mayúsculas pequeñas con interletrado.
- **Botón secundario**: contorno fino `ink`, fondo transparente.
- **Campos**: línea inferior o borde fino `beige`, foco con anillo `wood`.
- **Fotografía de producto**: proporción 4:5, fondo `cream` o `beige` (el mismo que producirá el editor IA), sin sombras de tarjeta.
- **Paneles (admin, trabajo, POS)**: misma paleta con más densidad, fondo `warm-white`, sidebar `cream`, tablas con filas separadas por líneas `beige`. El POS usa botones grandes (mínimo 48 px) para pantalla táctil.

## Fotografía

- Producto: fondo crema o beige continuo, luz suave lateral, sin reflejos fríos. Es el preset por defecto del editor IA.
- Ambiente: madera, lana, piedra, luz cálida. Siempre con el producto real.
- Historia y artesanos: blanco y negro o color desaturado, como los cuadros de la tienda.

## Lo que se evita

Plantillas genéricas, gradientes, sombras grandes, exceso de tarjetas, colores chillones, carruseles automáticos rápidos, animaciones que retrasan la navegación.
