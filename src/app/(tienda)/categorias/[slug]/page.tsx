import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogResults } from "@/components/catalog/catalog-results";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { parseCatalogParams } from "@/modules/catalog/params";
import { findCategory, getCategoryFilters, searchProducts } from "@/modules/catalog/queries";

export async function generateMetadata({ params }: PageProps<"/categorias/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await findCategory(slug);
  return found ? { title: found.category.name, description: found.category.description ?? undefined } : {};
}

export default function CategoryPage(props: PageProps<"/categorias/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-5 py-16 text-ink-muted sm:px-8">Cargando…</div>}>
      <CategoryContent {...props} />
    </Suspense>
  );
}

async function CategoryContent({ params, searchParams }: PageProps<"/categorias/[slug]">) {
  const { slug } = await params;
  const found = await findCategory(slug);
  if (!found) notFound();
  const { category, trail } = found;

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
      <nav aria-label="Ruta" className="text-sm text-ink-muted">
        <Link href="/" className="hover:text-brown">Inicio</Link>
        {trail.map((t) => (
          <span key={t.slug}>
            <span className="mx-2">/</span>
            <Link href={`/categorias/${t.slug}`} className="hover:text-brown">{t.name}</Link>
          </span>
        ))}
        <span className="mx-2">/</span>
        <span className="text-ink">{category.name}</span>
      </nav>

      <div className="mt-8 grid items-center gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <h1 className="font-display text-5xl font-medium leading-tight sm:text-6xl">{category.name}</h1>
          {category.description && <p className="mt-4 max-w-xl text-lg text-ink-muted">{category.description}</p>}
        </div>
        <Niche className="hidden aspect-[4/3] lg:col-span-4 lg:flex">
          <CraftIcon name={category.icon} className="w-1/4 text-brown" />
        </Niche>
      </div>

      {category.children.length > 0 && (
        <ul className="mt-10 flex flex-wrap gap-3" aria-label="Subcategorías">
          {category.children.map((s) => (
            <li key={s.slug}>
              <Link href={`/categorias/${s.slug}`} className="block border border-beige px-4 py-2 text-sm transition-colors hover:border-wood hover:text-brown">
                {s.name}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-12 border-t border-beige pt-10">
        <Suspense fallback={<p className="text-ink-muted">Cargando productos…</p>}>
          <CategoryProducts
            slug={slug}
            icon={category.icon}
            acceptsCustom={category.acceptsCustomRequests}
            searchParams={searchParams}
          />
        </Suspense>
      </div>
    </div>
  );
}

async function CategoryProducts({
  slug,
  icon,
  acceptsCustom,
  searchParams,
}: {
  slug: string;
  icon: Parameters<typeof CraftIcon>[0]["name"];
  acceptsCustom: boolean;
  searchParams: PageProps<"/categorias/[slug]">["searchParams"];
}) {
  const sp = await searchParams;
  const { filters, sort, page } = parseCatalogParams(sp);
  const [{ products, total }, available] = await Promise.all([
    searchProducts({ category: slug, filters, sort, page }),
    getCategoryFilters(slug),
  ]);
  return (
    <CatalogResults
      path={`/categorias/${slug}`}
      searchParams={sp}
      products={products}
      total={total}
      page={page}
      sort={sort}
      filters={available}
      selected={filters}
      icon={icon}
      empty={
        <div className="grid gap-6 bg-cream p-8 sm:p-12">
          <h2 className="font-display text-3xl font-medium">
            {Object.keys(filters).length ? "Ningún producto coincide con esos filtros" : "Aún no hay productos publicados aquí"}
          </h2>
          <p className="text-ink-muted">
            Estamos fotografiando y registrando cada pieza.
            {acceptsCustom ? " Mientras tanto, puedes pedir una creación hecha especialmente para ti." : ""}
          </p>
          {acceptsCustom && (
            <Link href="/crea-tu-artesania" className={`${buttonClasses("primary")} justify-self-start`}>Crea tu artesanía</Link>
          )}
        </div>
      }
    />
  );
}
