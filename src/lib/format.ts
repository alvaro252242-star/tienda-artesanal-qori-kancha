/** Montos en céntimos → texto con moneda (es-PE). */
export function formatMoney(cents: number | null | undefined, currency = "PEN") {
  if (cents == null) return "";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency, minimumFractionDigits: 2 }).format(cents / 100);
}

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeStyle: "short", timeZone: "America/Lima" }).format(
    new Date(value),
  );
}

/** Código de seguimiento en grupos de 4 para leerlo y dictarlo con facilidad. */
export function formatAccessCode(code: string) {
  return code.replace(/[^A-Za-z0-9]/g, "").toUpperCase().match(/.{1,4}/g)?.join("-") ?? code;
}
