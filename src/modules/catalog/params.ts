import type { SortKey } from "./types";

type Raw = Record<string, string | string[] | undefined>;

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "relevance", label: "Destacados" },
  { value: "newest", label: "Más recientes" },
  { value: "price_asc", label: "Precio: menor a mayor" },
  { value: "price_desc", label: "Precio: mayor a menor" },
];

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

/** Lee búsqueda, orden, página y filtros (?a_color=Rojo&a_color=Azul) de la URL. */
export function parseCatalogParams(sp: Raw) {
  const filters: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(sp)) {
    if (!k.startsWith("a_") || !/^a_[a-z0-9_]{1,40}$/.test(k)) continue;
    const values = list(v).map((x) => x.slice(0, 80)).filter(Boolean).slice(0, 20);
    if (values.length) filters[k.slice(2)] = values;
  }
  const sortRaw = list(sp.orden)[0];
  const sort = SORT_OPTIONS.some((o) => o.value === sortRaw) ? (sortRaw as SortKey) : "relevance";
  const page = Math.min(500, Math.max(1, Number.parseInt(list(sp.pagina)[0] ?? "1", 10) || 1));
  const query = (list(sp.q)[0] ?? "").trim().slice(0, 100);
  return { filters, sort, page, query };
}

/** Construye una URL conservando los parámetros y cambiando los indicados. */
export function catalogHref(path: string, sp: Raw, changes: Record<string, string | null>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of list(v)) params.append(k, x);
  for (const [k, v] of Object.entries(changes)) {
    params.delete(k);
    if (v != null) params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
