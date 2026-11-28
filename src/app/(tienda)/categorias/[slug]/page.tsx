import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { getInitialCategory, initialCategories } from "@/modules/catalog/initial-categories";

export function generateStaticParams() {
  return initialCategories.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/categorias/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const category = getInitialCategory(slug);
  return category ? { title: category.name, description: category.description } : {};
}

export default async function CategoryPage({ params }: PageProps<"/categorias/[slug]">) {
  const { slug } = await params;
  const category = getInitialCategory(slug);
  if (!category) notFound();

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-20">
      <nav aria-label="Ruta" className="text-sm text-ink-muted">
        <Link href="/" className="hover:text-brown">Inicio</Link>
        <span className="mx-2">/</span>
        <Link href="/#categorias" className="hover:text-brown">Categorías</Link>
        <span className="mx-2">/</span>
        <span className="text-ink">{category.name}</span>
      </nav>

      <div className="mt-10 grid items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h1 className="font-display text-5xl font-medium leading-tight sm:text-6xl">{category.name}</h1>
          <p className="mt-5 max-w-xl text-lg text-ink-muted">{category.description}</p>
        </div>
        <Niche className="aspect-[4/3] lg:col-span-5">
          <CraftIcon name={category.icon} className="w-1/3 text-brown" />
        </Niche>
      </div>

      {category.subcategories.length > 0 && (
        <section className="mt-16 border-t border-beige pt-10">
          <h2 className="eyebrow">Subcategorías</h2>
          <ul className="mt-6 flex flex-wrap gap-3">
            {category.subcategories.map((s) => (
              <li key={s} className="border border-beige px-4 py-2 text-sm">
                {s}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-16 grid gap-8 bg-cream p-8 sm:p-12 lg:grid-cols-[2fr_1fr] lg:items-center">
        <div>
          <h2 className="font-display text-3xl font-medium">Los productos se publicarán muy pronto</h2>
          <p className="mt-3 text-ink-muted">
            Estamos fotografiando y registrando cada pieza. Mientras tanto, puedes
            pedir una creación hecha especialmente para ti.
          </p>
        </div>
        {category.acceptsCustomRequests && (
          <Link href="/crea-tu-artesania" className={`${buttonClasses("primary")} justify-self-start lg:justify-self-end`}>
            Crea tu artesanía
          </Link>
        )}
      </section>
    </div>
  );
}
