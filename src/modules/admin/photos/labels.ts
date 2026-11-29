export const AI_OPERATIONS = {
  white_background: { label: "Fondo blanco", hint: "Fondo blanco limpio de estudio, con una sombra suave." },
  beige_background: { label: "Fondo crema", hint: "Fondo crema cálido, en la línea de la tienda." },
  enhance: { label: "Mejorar luz y nitidez", hint: "Corrige luz, balance de blancos y nitidez; mantiene el fondo." },
  studio_scene: { label: "Escena con madera", hint: "Sobre una superficie de madera clara con luz natural." },
  custom: { label: "Instrucción propia", hint: "Describe el cambio, por ejemplo: “fondo de piedra cusqueña”." },
} as const;
export type AiOperation = keyof typeof AI_OPERATIONS;

export const AI_STATUS = {
  processing: "Editando…",
  ready: "Lista para revisar",
  failed: "Falló",
  approved: "Aprobada",
  rejected: "Descartada",
} as const;

/** Formatos que aceptan los originales y el editor IA (HEIC no lo leen todos los modelos). */
export const ORIGINAL_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ORIGINAL_MAX_MB = 20;
/** Lo que se envía a la IA: por encima de esto se pide una foto más liviana. */
export const AI_MAX_MB = 8;
/** Mínimo de fotos para armar la vista 360. */
export const SPIN_MIN_FRAMES = 8;
export const SPIN_MAX_FRAMES = 72;
