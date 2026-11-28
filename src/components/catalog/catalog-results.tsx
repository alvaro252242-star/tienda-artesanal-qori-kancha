import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { PAGE_SIZE } from "@/modules/catalog/queries";
import type { CraftIcon } from "@/modules/catalog/initial-categories";
import { SORT_OPTIONS, catalogHref } from "@/modules/catalog/params";
import type { CategoryFilter, ProductCard, SortKey } from "@/modules/catalog/types";
import { ProductGrid } from "./product-card";

type Raw = Record<string, string | string[] | undefined>;

/**
 * Resultados del catálogo con filtros y orden. Funciona sin JavaScript:
 * los filtros son un formulario GET y la URL guarda la selección (se puede compartir).
 */
export function CatalogResults({
  path,
  searchParams,
  products,
  total,
  page,
  sort,
  query,
  filters,
  selected,
  icon,
  empty,
}: {
  path: string;
  searchParams: Raw;
  products: ProductCard[];
  total: number;
  page: number;
  sort: SortKey;
  query?: string;
  filters: CategoryFilter[];
  selected: Record<string, string[]>;
  icon?: CraftIcon;
  empty: React.ReactNode;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasSelection = Object.keys(selected).length > 0;
  if (total === 0 && !hasSelection) return <>{empty}</>;
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <form method="get" action={path} className="space-y-8" aria-label="Filtros">
        {query ? <input type="hidden" name="q" value={query} /> : null}
        <div>
          <label htmlFor="orden" className="eyebrow block">Ordenar</label>
          <select
            id="orden"
            name="orden"
            defaultValue={sort}
            className="mt-3 h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        {filters.map((f) => (
          <fieldset key={f.key}>
            <legend className="eyebrow">{f.label}</legend>
            <ul className="mt-3 space-y-2">
              {f.options.map((o) => (
                <li key={o.value}>
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      name={`a_${f.key}`}
                      value={o.value}
                      defaultChecked={selected[f.key]?.includes(o.value)}
                      className="size-4 accent-brown"
                    />
                    <span className="flex-1">
                      {o.value === "true" ? "Sí" : o.value === "false" ? "No" : o.value}
                      {f.unit ? ` ${f.unit}` : ""}
                    </span>
                    <span className="text-ink-muted">{o.count}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className={buttonClasses("secondary")}>Aplicar</button>
          {(hasSelection || sort !== "relevance") && (
            <Link href={query ? `${path}?q=${encodeURIComponent(query)}` : path} className="text-sm text-brown underline-offset-4 hover:underline">
              Limpiar
            </Link>
          )}
        </div>
      </form>

      <section aria-live="polite">
        <p className="text-sm text-ink-muted">
          {total === 1 ? "1 producto" : `${total} productos`}
        </p>
        <div className="mt-6">{products.length ? <ProductGrid products={products} icon={icon} /> : empty}</div>
        {pages > 1 && (
          <nav aria-label="Páginas" className="mt-14 flex items-center justify-between border-t border-beige pt-6 text-sm">
            {page > 1 ? (
              <Link href={catalogHref(path, searchParams, { pagina: String(page - 1) })} className="hover:text-brown">← Anterior</Link>
            ) : <span />}
            <span className="text-ink-muted">Página {page} de {pages}</span>
            {page < pages ? (
              <Link href={catalogHref(path, searchParams, { pagina: String(page + 1) })} className="hover:text-brown">Siguiente →</Link>
            ) : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}
