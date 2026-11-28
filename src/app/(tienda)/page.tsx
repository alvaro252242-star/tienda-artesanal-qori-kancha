import Image from "next/image";
import Link from "next/link";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { ProductGrid } from "@/components/catalog/product-card";
import { getCategories, searchProducts } from "@/modules/catalog/queries";

/*
 * Portada. Categorías y novedades salen de la base de datos (en caché unos minutos).
 * Si todavía no hay productos publicados, la sección de novedades no se muestra.
 */

const heroPieces = ["ceramic", "handbag", "backpack", "textile", "decor", "souvenir"] as const;

const customSteps = [
  ["Cuéntanos tu idea", "Tipo de pieza, colores, medidas, materiales, cantidades y fotos de referencia."],
  ["Recibe tu cotización", "Precio, tiempo de elaboración, envío y anticipo, en tu cuenta."],
  ["Aprueba el diseño", "Revisa la propuesta, pide cambios o apruébala."],
  ["La creamos a mano", "Sigue la producción con fotos del proceso hasta la entrega."],
] as const;

export default async function Home() {
  const [categories, { products: latest }] = await Promise.all([
    getCategories(),
    searchProducts({ sort: "newest" }),
  ]);
  return (
    <>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:py-24">
        <div className="reveal lg:col-span-5">
          <p className="eyebrow">Tienda física y online</p>
          <h1 className="mt-6 font-display font-medium uppercase leading-[0.95] text-ink">
            <span className="block text-base tracking-[0.42em] text-ink-muted">Artesanías</span>
            <span className="mt-3 block text-6xl tracking-[0.08em] sm:text-7xl">Qori Kancha</span>
          </h1>
          <p className="mt-6 font-display text-3xl italic leading-snug text-brown">
            Arte, cultura y tradición hecha a mano.
          </p>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-muted">
            Cerámica, bolsos, mochilas, textiles, decoración, recuerdos y piezas
            creadas a pedido.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link href="#categorias" className={buttonClasses("primary")}>
              Explorar categorías
            </Link>
            <Link href="/crea-tu-artesania" className={buttonClasses("secondary")}>
              Crea tu artesanía
            </Link>
          </div>
        </div>

        <div className="reveal grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-7" aria-hidden>
          {heroPieces.map((icon, i) => (
            <Niche
              key={icon}
              className={`aspect-[3/4] ${i % 3 === 1 ? "translate-y-6" : ""}`}
            >
              <CraftIcon name={icon} className="float-slow w-1/2 text-brown" />
            </Niche>
          ))}
        </div>
      </section>

      <section id="categorias" className="scroll-mt-8 border-t border-beige">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">Categorías</p>
              <h2 className="mt-3 font-display text-4xl font-medium sm:text-5xl">
                Una pieza para cada historia
              </h2>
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
                <p className="eyebrow">Novedades</p>
                <h2 className="mt-3 font-display text-4xl font-medium sm:text-5xl">Recién llegadas al taller</h2>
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

      <section className="bg-brown text-warm-white">
        <div className="wood-slats h-3" aria-hidden />
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-5">
            <p className="text-xs tracking-[0.24em] text-beige uppercase">Artesanías personalizadas</p>
            <h2 className="mt-4 font-display text-4xl font-medium leading-tight sm:text-5xl">
              Crea tu artesanía
            </h2>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-beige">
              Una vasija con el nombre de tu familia, mochilas para tu equipo o
              recuerdos para un evento. Diseñamos contigo una pieza única o una
              producción en cantidad.
            </p>
            <Link
              href="/crea-tu-artesania"
              className="mt-10 inline-flex h-11 items-center justify-center rounded-xs bg-warm-white px-6 text-xs font-semibold tracking-[0.16em] text-brown uppercase transition-colors hover:bg-beige"
            >
              Solicitar una creación especial
            </Link>
          </div>
          <ol className="grid gap-8 sm:grid-cols-2 lg:col-span-7">
            {customSteps.map(([title, text], i) => (
              <li key={title} className="border-t border-warm-white/25 pt-6">
                <span className="font-display text-3xl text-glow">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-2 font-display text-2xl">{title}</h3>
                <p className="mt-2 text-beige">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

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
