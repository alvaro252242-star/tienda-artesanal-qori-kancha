/**
 * Categorías iniciales de ejemplo (pedido del dueño, 28/11/2026).
 * En la Fase 2 se cargan en la tabla `categories` y desde ahí el dueño las
 * crea, edita, ordena y archiva sin límite desde su panel. Hasta entonces la
 * portada y las páginas de categoría leen esta lista.
 *
 * `suggestedAttributes` son atributos dinámicos propuestos para la categoría
 * (tabla `attribute_definitions`); el dueño puede cambiarlos.
 */

export type CraftIcon =
  | "ceramic"
  | "handbag"
  | "backpack"
  | "textile"
  | "souvenir"
  | "decor"
  | "accessory"
  | "custom";

export type InitialCategory = {
  slug: string;
  name: string;
  description: string;
  icon: CraftIcon;
  subcategories: string[];
  suggestedAttributes: string[];
  acceptsCustomRequests: boolean;
};

export const initialCategories: InitialCategory[] = [
  {
    slug: "ceramicas",
    name: "Cerámicas artesanales",
    description: "Piezas modeladas y pintadas a mano para la mesa y el hogar.",
    icon: "ceramic",
    subcategories: ["Jarrones", "Vasijas", "Platos decorativos", "Figuras", "Tazas", "Piezas decorativas"],
    suggestedAttributes: ["Alto", "Ancho", "Peso", "Material", "Técnica de elaboración", "Acabado"],
    acceptsCustomRequests: true,
  },
  {
    slug: "carteras-y-bolsos",
    name: "Carteras y bolsos",
    description: "Carteras y bolsos tejidos y confeccionados de forma artesanal.",
    icon: "handbag",
    subcategories: ["Carteras artesanales", "Bolsos tejidos", "Bolsos de mano", "Bolsos de viaje"],
    suggestedAttributes: ["Material", "Dimensiones", "Tipo de cierre", "Compartimentos", "Colores"],
    acceptsCustomRequests: true,
  },
  {
    slug: "mochilas",
    name: "Mochilas",
    description: "Mochilas artesanales y textiles, también personalizadas.",
    icon: "backpack",
    subcategories: ["Mochilas artesanales", "Mochilas textiles", "Mochilas personalizadas"],
    suggestedAttributes: ["Capacidad", "Dimensiones", "Material", "Tipo de correas"],
    acceptsCustomRequests: true,
  },
  {
    slug: "textiles-y-prendas",
    name: "Textiles y prendas",
    description: "Prendas, tejidos y productos de lana hechos a mano.",
    icon: "textile",
    subcategories: ["Prendas artesanales", "Tejidos", "Accesorios textiles", "Productos de lana"],
    suggestedAttributes: ["Talla", "Fibra", "Colores", "Técnica de tejido", "Cuidados"],
    acceptsCustomRequests: true,
  },
  {
    slug: "recuerdos",
    name: "Recuerdos y souvenirs",
    description: "Regalos y artículos culturales para llevar o personalizar.",
    icon: "souvenir",
    subcategories: ["Recuerdos turísticos", "Regalos", "Artículos culturales", "Recuerdos personalizados"],
    suggestedAttributes: ["Personalización", "Nombre", "Texto", "Cantidad mínima"],
    acceptsCustomRequests: true,
  },
  {
    slug: "decoracion",
    name: "Decoración",
    description: "Adornos, esculturas y cuadros para dar carácter a cada espacio.",
    icon: "decor",
    subcategories: ["Adornos", "Esculturas", "Cuadros", "Objetos decorativos"],
    suggestedAttributes: ["Dimensiones", "Material", "Técnica", "Peso"],
    acceptsCustomRequests: true,
  },
  {
    slug: "accesorios",
    name: "Accesorios",
    description: "Bisutería artesanal, accesorios textiles y complementos.",
    icon: "accessory",
    subcategories: ["Bisutería artesanal", "Accesorios textiles", "Complementos"],
    suggestedAttributes: ["Material", "Medidas", "Colores"],
    acceptsCustomRequests: true,
  },
  {
    slug: "personalizados",
    name: "Productos personalizados",
    description: "Piezas creadas a pedido, con tus colores, medidas y mensajes.",
    icon: "custom",
    subcategories: [],
    suggestedAttributes: ["Personalización", "Cantidad mínima", "Tiempo de elaboración"],
    acceptsCustomRequests: true,
  },
];

export function getInitialCategory(slug: string) {
  return initialCategories.find((c) => c.slug === slug);
}
