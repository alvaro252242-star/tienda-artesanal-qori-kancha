import { formatMoney } from "@/lib/format";
import { ApproxUsd } from "@/modules/currency/currency";

export function Price({
  cents,
  compareAt,
  currency,
  from = false,
  className = "",
}: {
  cents: number;
  compareAt?: number | null;
  currency: string;
  from?: boolean;
  className?: string;
}) {
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
      {from && <span className="text-xs tracking-[0.12em] text-ink-muted uppercase">Desde</span>}
      <span className="font-medium text-ink">{formatMoney(cents, currency)}</span>
      <ApproxUsd cents={cents} currency={currency} />
      {compareAt != null && compareAt > cents && (
        <span className="text-sm text-ink-muted line-through">
          <span className="sr-only">Antes </span>
          {formatMoney(compareAt, currency)}
        </span>
      )}
    </p>
  );
}

/** Texto de disponibilidad honesto según el tipo de producto. */
export function availabilityLabel(p: { productType: string; available: number | null; productionDays: number | null }) {
  if (p.productType === "made_to_order") {
    return p.productionDays ? `Hecho a pedido · ${p.productionDays} días` : "Hecho a pedido";
  }
  if (p.available == null) return null;
  if (p.available <= 0) return "Agotado";
  if (p.productType === "unique") return "Pieza única";
  if (p.available <= 3) return `Últimas ${p.available} unidades`;
  return "Disponible";
}
