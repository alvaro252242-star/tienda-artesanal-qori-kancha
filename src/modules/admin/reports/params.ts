export const GROUPS = { product: "Producto", category: "Categoría", channel: "Canal", day: "Día", month: "Mes" } as const;
export type Group = keyof typeof GROUPS;
export type ReportRow = { label: string; orders: number; units: number; revenue_cents: number; currency: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function limaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}

/** Lee desde/hasta/agrupación de la URL. Por defecto: lo que va del mes, por producto. */
export function reportParams(sp: Record<string, string | string[] | undefined> | URLSearchParams) {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return typeof v === "string" ? v : "";
  };
  const today = limaToday();
  const from = DAY.test(get("desde")) ? get("desde") : `${today.slice(0, 7)}-01`;
  const to = DAY.test(get("hasta")) ? get("hasta") : today;
  const g = get("por");
  const group: Group = g in GROUPS ? (g as Group) : "product";
  return { from, to, group };
}
