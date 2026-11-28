import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CatalogResults } from "@/components/catalog/catalog-results";
import { buttonClasses } from "@/components/ui/button";
import { parseCatalogParams } from "@/modules/catalog/params";
import { searchProducts } from "@/modules/catalog/queries";

export const metadata: Metadata = { title: "Buscar productos", robots: { index: false } };

export default function SearchPage({ searchParams }: PageProps<"/buscar">) {
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
      <h1 className="font-display text-5xl font-medium">Buscar</h1>
      <Suspense fallback={<p className="mt-8 text-ink-muted">Buscando…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/buscar">["searchParams"] }) {
  const sp = await searchParams;
  const { query, sort, page, filters } = parseCatalogParams(sp);
  const { products, total } = await searchProducts({ query, sort, page, filters });
  return (
    <>
      <form method="get" action="/buscar" role="search" className="mt-8 flex max-w-2xl gap-3">
        <label htmlFor="q" className="sr-only">Qué buscas</label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          maxLength={100}
          placeholder="Jarrón, mochila, chullo, retablo…"
          className="h-12 flex-1 rounded-xs border border-beige bg-warm-white px-4 outline-none focus:border-wood"
        />
        <button type="submit" className={buttonClasses("primary")}>Buscar</button>
      </form>
      {query || total > 0 ? (
        <div className="mt-12 border-t border-beige pt-10">
          <CatalogResults
            path="/buscar"
            searchParams={sp}
            products={products}
            total={total}
            page={page}
            sort={sort}
            query={query}
            filters={[]}
            selected={filters}
            empty={
              <div className="bg-cream p-8 sm:p-12">
                <h2 className="font-display text-3xl font-medium">No encontramos “{query}”</h2>
                <p className="mt-3 text-ink-muted">
                  Prueba con otra palabra o revisa las <Link href="/#categorias" className="text-brown underline underline-offset-4">categorías</Link>.
                  Si buscas algo especial, también podemos <Link href="/crea-tu-artesania" className="text-brown underline underline-offset-4">crearlo para ti</Link>.
                </p>
              </div>
            }
          />
        </div>
      ) : (
        <p className="mt-8 text-ink-muted">Todavía no hay productos publicados. Escribe lo que buscas o pide una pieza a medida.</p>
      )}
    </>
  );
}
