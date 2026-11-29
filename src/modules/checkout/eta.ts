/** "Llega en 3 a 7 días" a partir de los plazos que fija el dueño. */
export function etaLabel(min: number | null | undefined, max: number | null | undefined) {
  if (min == null && max == null) return null;
  if (min != null && max != null && min !== max) return `Llega en ${min} a ${max} días`;
  const d = max ?? min!;
  return d === 0 ? "Llega hoy" : `Llega en ${d} día${d === 1 ? "" : "s"}`;
}
