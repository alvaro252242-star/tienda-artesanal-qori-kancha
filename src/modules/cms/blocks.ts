import { z } from "zod";

/**
 * Bloques de contenido editables de la web. Los valores por defecto son los textos actuales:
 * si nunca se publicó nada, la web se ve igual que siempre.
 */
const href = z.string().trim().max(300).regex(/^(\/(?!\/)|https:\/\/)/, { error: "El enlace debe empezar con / (página de la tienda) o https://" });
const text = (max: number) => z.string().trim().max(max);
const cta = z.object({ label: text(40), href });

export const announcementSchema = z.object({
  enabled: z.boolean(),
  text: text(160),
  link: z.object({ label: text(40), href }).nullable(),
});
export const heroSchema = z.object({
  eyebrow: text(60),
  titleSmall: text(40),
  title: text(40).min(2, { error: "Escribe el título" }),
  tagline: text(120),
  intro: text(300),
  primary: cta,
  secondary: cta.nullable(),
  imagePath: z.string().max(300).regex(/^home\/[\w.-]+$/).nullable(),
  imageAlt: text(160),
});
export const sectionsSchema = z.object({
  categoriesEyebrow: text(40),
  categoriesTitle: text(80),
  latestEyebrow: text(40),
  latestTitle: text(80),
});
export const customSchema = z.object({
  eyebrow: text(60),
  title: text(80),
  text: text(400),
  cta,
  steps: z.array(z.object({ title: text(60), text: text(200) })).length(4),
});

export type Announcement = z.infer<typeof announcementSchema>;
export type Hero = z.infer<typeof heroSchema>;
export type Sections = z.infer<typeof sectionsSchema>;
export type Custom = z.infer<typeof customSchema>;

export const BLOCKS = {
  announcement: { label: "Barra de anuncio", hint: "Franja delgada arriba de toda la tienda (envíos, promociones, horarios).", schema: announcementSchema },
  home_hero: { label: "Portada: bloque principal", hint: "Lo primero que se ve al entrar.", schema: heroSchema },
  home_sections: { label: "Portada: títulos de secciones", hint: "Títulos de Categorías y Novedades.", schema: sectionsSchema },
  home_custom: { label: "Portada: Crea tu artesanía", hint: "Bloque oscuro con los 4 pasos del pedido personalizado.", schema: customSchema },
} as const;
export type BlockKey = keyof typeof BLOCKS;
export const BLOCK_KEYS = Object.keys(BLOCKS) as BlockKey[];

export const DEFAULTS = {
  announcement: { enabled: false, text: "", link: null } satisfies Announcement,
  home_hero: {
    eyebrow: "Tienda física y online",
    titleSmall: "Artesanías",
    title: "Qori Kancha",
    tagline: "Arte, cultura y tradición hecha a mano.",
    intro: "Cerámica, bolsos, mochilas, textiles, decoración, recuerdos y piezas creadas a pedido.",
    primary: { label: "Explorar categorías", href: "/#categorias" },
    secondary: { label: "Crea tu artesanía", href: "/crea-tu-artesania" },
    imagePath: null,
    imageAlt: "",
  } satisfies Hero,
  home_sections: {
    categoriesEyebrow: "Categorías",
    categoriesTitle: "Una pieza para cada historia",
    latestEyebrow: "Novedades",
    latestTitle: "Recién llegadas al taller",
  } satisfies Sections,
  home_custom: {
    eyebrow: "Artesanías personalizadas",
    title: "Crea tu artesanía",
    text: "Una vasija con el nombre de tu familia, mochilas para tu equipo o recuerdos para un evento. Diseñamos contigo una pieza única o una producción en cantidad.",
    cta: { label: "Solicitar una creación especial", href: "/crea-tu-artesania" },
    steps: [
      { title: "Cuéntanos tu idea", text: "Tipo de pieza, colores, medidas, materiales, cantidades y fotos de referencia." },
      { title: "Recibe tu cotización", text: "Precio, tiempo de elaboración, envío y anticipo, en tu cuenta." },
      { title: "Aprueba el diseño", text: "Revisa la propuesta, pide cambios o apruébala." },
      { title: "La creamos a mano", text: "Sigue la producción con fotos del proceso hasta la entrega." },
    ],
  } satisfies Custom,
};
export type SiteContent = typeof DEFAULTS;

/** Contenido guardado → contenido seguro: si algo no valida, se usa el valor por defecto de ese bloque. */
export function parseBlock<K extends BlockKey>(key: K, raw: unknown): SiteContent[K] {
  const parsed = BLOCKS[key].schema.safeParse(raw);
  return (parsed.success ? parsed.data : DEFAULTS[key]) as SiteContent[K];
}
