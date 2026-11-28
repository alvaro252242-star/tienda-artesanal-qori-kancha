/** "Jarrón Ñusta 30 cm" → "jarron-nusta-30-cm" */
export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** "120", "120.50", "120,5" → céntimos. Devuelve null si no es un monto válido. */
export function parseMoney(value: FormDataEntryValue | null | undefined): number | null {
  const s = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number.parseFloat(s) * 100);
}

export function centsToInput(cents: number | null | undefined) {
  return cents == null ? "" : (Number(cents) / 100).toFixed(2);
}

export type ActionState = { status: "idle" | "ok" | "error"; message?: string };

/** Traduce errores de la base a mensajes claros sin exponer detalles internos. */
export function dbMessage(message: string | undefined, fallback = "No se pudo guardar. Inténtalo de nuevo.") {
  if (!message) return fallback;
  if (message.includes("duplicate key") && message.includes("slug")) return "Ya existe otro elemento con esa dirección web (slug).";
  if (message.includes("duplicate key") && message.includes("sku")) return "Ese SKU ya está en uso.";
  if (message.includes("duplicate key")) return "Ya existe un registro con esos datos.";
  if (message.includes("catalog.publish")) return "No tienes permiso para publicar.";
  if (message.includes("violates check constraint")) return "Algún dato no tiene el formato correcto.";
  if (message.includes("row-level security") || message.includes("No autorizado")) return "No tienes permiso para esta acción.";
  // Mensajes propios de nuestras funciones (en español) se muestran tal cual.
  if (/^[A-ZÁÉÍÓÚÑ¿]/.test(message) && !/[a-z]+_[a-z]+/.test(message)) return message;
  return fallback;
}
