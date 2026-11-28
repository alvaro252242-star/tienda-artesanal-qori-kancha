-- Fase 2 · 08 · Datos iniciales reales (no de demostración): categorías pedidas por el dueño,
-- atributos sugeridos y la ubicación principal. Todo es editable desde el panel.

insert into public.attribute_definitions (key, label, type, unit, options, scope, is_filterable, help_text) values
  ('alto', 'Alto', 'measure', 'cm', '[]'::jsonb, 'product', true, null),
  ('ancho', 'Ancho', 'measure', 'cm', '[]'::jsonb, 'product', true, null),
  ('peso', 'Peso', 'measure', 'g', '[]'::jsonb, 'product', false, null),
  ('material', 'Material', 'text', null, '[]'::jsonb, 'product', true, null),
  ('tecnica', 'Técnica de elaboración', 'text', null, '[]'::jsonb, 'product', true, null),
  ('acabado', 'Acabado', 'text', null, '[]'::jsonb, 'product', true, 'Por ejemplo: esmaltado, mate, bruñido'),
  ('dimensiones', 'Dimensiones', 'text', null, '[]'::jsonb, 'product', false, 'Alto × ancho × profundidad, en cm'),
  ('tipo_cierre', 'Tipo de cierre', 'select', null, '["Cierre","Botón","Imán","Hebilla","Cordón","Sin cierre"]'::jsonb, 'product', true, null),
  ('compartimentos', 'Compartimentos', 'number', null, '[]'::jsonb, 'product', false, null),
  ('colores', 'Colores', 'text', null, '[]'::jsonb, 'variant', true, 'Si el producto se vende en varios colores, cada color es una variante'),
  ('capacidad', 'Capacidad', 'measure', 'L', '[]'::jsonb, 'product', true, null),
  ('tipo_correas', 'Tipo de correas', 'text', null, '[]'::jsonb, 'product', false, null),
  ('talla', 'Talla', 'text', null, '[]'::jsonb, 'variant', true, null),
  ('fibra', 'Fibra', 'text', null, '[]'::jsonb, 'product', true, 'Por ejemplo: alpaca, lana de oveja, algodón'),
  ('tecnica_tejido', 'Técnica de tejido', 'text', null, '[]'::jsonb, 'product', false, null),
  ('cuidados', 'Cuidados', 'long_text', null, '[]'::jsonb, 'product', false, null),
  ('admite_personalizacion', 'Admite personalización', 'boolean', null, '[]'::jsonb, 'product', true, null),
  ('nombre_personalizado', 'Nombre a incluir', 'text', null, '[]'::jsonb, 'personalization', false, 'Lo escribe el cliente al comprar'),
  ('texto_personalizado', 'Texto o mensaje a incluir', 'text', null, '[]'::jsonb, 'personalization', false, 'Lo escribe el cliente al comprar');

insert into public.categories (slug, name, description, icon, position) values
  ('ceramicas', 'Cerámicas artesanales', 'Piezas modeladas y pintadas a mano para la mesa y el hogar.', 'ceramic', 0),
  ('carteras-y-bolsos', 'Carteras y bolsos', 'Carteras y bolsos tejidos y confeccionados de forma artesanal.', 'handbag', 1),
  ('mochilas', 'Mochilas', 'Mochilas artesanales y textiles, también personalizadas.', 'backpack', 2),
  ('textiles-y-prendas', 'Textiles y prendas', 'Prendas, tejidos y productos de lana hechos a mano.', 'textile', 3),
  ('recuerdos', 'Recuerdos y souvenirs', 'Regalos y artículos culturales para llevar o personalizar.', 'souvenir', 4),
  ('decoracion', 'Decoración', 'Adornos, esculturas y cuadros para dar carácter a cada espacio.', 'decor', 5),
  ('accesorios', 'Accesorios', 'Bisutería artesanal, accesorios textiles y complementos.', 'accessory', 6),
  ('personalizados', 'Productos personalizados', 'Piezas creadas a pedido, con tus colores, medidas y mensajes.', 'custom', 7);

insert into public.categories (slug, name, position, parent_id)
select v.slug, v.name, v.position, c.id from (values
  ('ceramicas-jarrones', 'Jarrones', 0, 'ceramicas'),
  ('ceramicas-vasijas', 'Vasijas', 1, 'ceramicas'),
  ('ceramicas-platos-decorativos', 'Platos decorativos', 2, 'ceramicas'),
  ('ceramicas-figuras', 'Figuras', 3, 'ceramicas'),
  ('ceramicas-tazas', 'Tazas', 4, 'ceramicas'),
  ('ceramicas-piezas-decorativas', 'Piezas decorativas', 5, 'ceramicas'),
  ('carteras-y-bolsos-carteras-artesanales', 'Carteras artesanales', 0, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-tejidos', 'Bolsos tejidos', 1, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-de-mano', 'Bolsos de mano', 2, 'carteras-y-bolsos'),
  ('carteras-y-bolsos-bolsos-de-viaje', 'Bolsos de viaje', 3, 'carteras-y-bolsos'),
  ('mochilas-mochilas-artesanales', 'Mochilas artesanales', 0, 'mochilas'),
  ('mochilas-mochilas-textiles', 'Mochilas textiles', 1, 'mochilas'),
  ('mochilas-mochilas-personalizadas', 'Mochilas personalizadas', 2, 'mochilas'),
  ('textiles-y-prendas-prendas-artesanales', 'Prendas artesanales', 0, 'textiles-y-prendas'),
  ('textiles-y-prendas-tejidos', 'Tejidos', 1, 'textiles-y-prendas'),
  ('textiles-y-prendas-accesorios-textiles', 'Accesorios textiles', 2, 'textiles-y-prendas'),
  ('textiles-y-prendas-productos-de-lana', 'Productos de lana', 3, 'textiles-y-prendas'),
  ('recuerdos-recuerdos-turisticos', 'Recuerdos turísticos', 0, 'recuerdos'),
  ('recuerdos-regalos', 'Regalos', 1, 'recuerdos'),
  ('recuerdos-articulos-culturales', 'Artículos culturales', 2, 'recuerdos'),
  ('recuerdos-recuerdos-personalizados', 'Recuerdos personalizados', 3, 'recuerdos'),
  ('decoracion-adornos', 'Adornos', 0, 'decoracion'),
  ('decoracion-esculturas', 'Esculturas', 1, 'decoracion'),
  ('decoracion-cuadros', 'Cuadros', 2, 'decoracion'),
  ('decoracion-objetos-decorativos', 'Objetos decorativos', 3, 'decoracion'),
  ('accesorios-bisuteria-artesanal', 'Bisutería artesanal', 0, 'accesorios'),
  ('accesorios-accesorios-textiles', 'Accesorios textiles', 1, 'accesorios'),
  ('accesorios-complementos', 'Complementos', 2, 'accesorios')
) as v(slug, name, position, parent_slug)
join public.categories c on c.slug = v.parent_slug;

insert into public.category_attributes (category_id, attribute_id, position)
select c.id, a.id, v.position from (values
  ('ceramicas', 'alto', 0),
  ('ceramicas', 'ancho', 1),
  ('ceramicas', 'peso', 2),
  ('ceramicas', 'material', 3),
  ('ceramicas', 'tecnica', 4),
  ('ceramicas', 'acabado', 5),
  ('carteras-y-bolsos', 'material', 0),
  ('carteras-y-bolsos', 'dimensiones', 1),
  ('carteras-y-bolsos', 'tipo_cierre', 2),
  ('carteras-y-bolsos', 'compartimentos', 3),
  ('carteras-y-bolsos', 'colores', 4),
  ('mochilas', 'capacidad', 0),
  ('mochilas', 'dimensiones', 1),
  ('mochilas', 'material', 2),
  ('mochilas', 'tipo_correas', 3),
  ('textiles-y-prendas', 'talla', 0),
  ('textiles-y-prendas', 'fibra', 1),
  ('textiles-y-prendas', 'colores', 2),
  ('textiles-y-prendas', 'tecnica_tejido', 3),
  ('textiles-y-prendas', 'cuidados', 4),
  ('recuerdos', 'admite_personalizacion', 0),
  ('recuerdos', 'nombre_personalizado', 1),
  ('recuerdos', 'texto_personalizado', 2),
  ('decoracion', 'dimensiones', 0),
  ('decoracion', 'material', 1),
  ('decoracion', 'tecnica', 2),
  ('decoracion', 'peso', 3),
  ('accesorios', 'material', 0),
  ('accesorios', 'dimensiones', 1),
  ('accesorios', 'colores', 2),
  ('personalizados', 'admite_personalizacion', 0),
  ('personalizados', 'texto_personalizado', 1)
) as v(category_slug, attribute_key, position)
join public.categories c on c.slug = v.category_slug
join public.attribute_definitions a on a.key = v.attribute_key;

insert into public.inventory_locations (code, name, kind, sells_online, sells_pos) values
  ('TIENDA', 'Tienda principal', 'store', true, true);
