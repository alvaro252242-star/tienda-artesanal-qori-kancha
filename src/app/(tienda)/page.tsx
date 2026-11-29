import Image from "next/image";
import Link from "next/link";
import { CraftIcon } from "@/components/icons/craft-icon";
import { Niche } from "@/components/ui/niche";
import { ProductGrid } from "@/components/catalog/product-card";
import { getCategories, searchProducts } from "@/modules/catalog/queries";
import { getSiteContent } from "@/modules/cms/content";
import { CustomSection, HeroSection } from "@/modules/cms/sections";

/*
 * Portada. Categorías y novedades salen de la base de datos (en caché unos minutos).
 * Si todavía no hay productos publicados, la sección de novedades no se muestra.
 */

export default async function Home() {
  const [categories, { products: latest }, content] = await Promise.all([
    getCategories(),
    searchProducts({ sort: "newest" }),
    getSiteContent(),
  ]);
  const sec = content.home_sections;
  return (
    <>
      <HeroSection h={content.home_hero} />

      <section id="categorias" className="scroll-mt-8 border-t border-beige">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">{sec.categoriesEyebrow}</p>
              <h2 className="mt-3 font-display text-4xl font-medium sm:text-5xl">{sec.categoriesTitle}</h2>
            </div>
          </div>

          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/categorias/${c.slug}`} className="group block">
                  <Niche className="aspect-square">
                    <CraftIcon
                      name={c.icon}
                      className="w-2/5 text-brown transition-transform duration-700 ease-[var(--ease-calm)] group-hover:-translate-y-1"
                    />
                  </Niche>
                  <h3 className="mt-4 font-display text-xl font-medium leading-tight sm:text-2xl group-hover:text-brown">
                    {c.name}
                  </h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    {c.children.length > 0
                      ? c.children.slice(0, 3).map((s) => s.name).join(" · ")
                      : "Creadas a pedido"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {latest.length > 0 && (
        <section className="border-t border-beige">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
            <div className="flex items-end justify-between gap-6">
              <div>
                <p className="eyebrow">{sec.latestEyebrow}</p>
                <h2 className="mt-3 font-display text-4xl font-medium sm:text-5xl">{sec.latestTitle}</h2>
              </div>
              <Link href="/buscar?orden=newest" className="hidden text-sm text-brown underline-offset-4 hover:underline sm:inline">
                Ver más
              </Link>
            </div>
            <div className="mt-12">
              <ProductGrid products={latest.slice(0, 8)} />
            </div>
          </div>
        </section>
      )}

      <CustomSection c={content.home_custom} />

      <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-4">
          <p className="eyebrow">Nuestra tienda</p>
          <h2 className="mt-3 font-display text-4xl font-medium">Pronto, también en persona</h2>
          <p className="mt-4 text-ink-muted">
            La tienda física y la online comparten el mismo inventario: lo que ves
            disponible aquí, existe en nuestros estantes.
          </p>
        </div>
        <figure className="lg:col-span-8">
          <div className="relative aspect-[16/10] overflow-hidden bg-cream">
            <Image
              src="/referencias/tienda-izquierda.png"
              alt="Interior de la futura tienda Qori Kancha: muro de listones de madera iluminado y nichos con productos"
              fill
              sizes="(min-width: 1024px) 66vw, 100vw"
              className="object-cover"
            />
          </div>
          <figcaption className="mt-3 text-sm text-ink-muted">Render del proyecto de la tienda física.</figcaption>
        </figure>
      </section>
    </>
  );
}
