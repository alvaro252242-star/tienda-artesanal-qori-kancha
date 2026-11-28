import Image from "next/image";
import Link from "next/link";
import { Wordmark } from "@/components/layout/wordmark";

/*
 * Vista previa de marca (Fase 1). La tienda real (catálogo, carrito, checkout)
 * se construye en la Fase 3 sobre la base de datos de la Fase 2.
 * Aquí no hay botones de compra: solo contenido real y enlaces que funcionan.
 */
export default function Home() {
  return (
    <>
      <header className="border-b border-beige">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <Wordmark />
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:py-24">
          <div className="reveal flex flex-col justify-center lg:col-span-5">
            <p className="eyebrow">Artesanía andina · Hecho a mano</p>
            <h1 className="mt-6 font-display text-5xl leading-[1.05] font-medium text-ink sm:text-6xl">
              La tradición andina, tejida para durar.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-muted">
              Estamos preparando nuestra tienda online. Muy pronto podrás
              recorrer la colección completa y recibirla donde estés.
            </p>
            <div className="mt-10 h-px w-24 bg-glow" aria-hidden />
          </div>

          <figure className="reveal relative lg:col-span-7">
            <div className="relative aspect-[4/3] overflow-hidden bg-cream">
              <Image
                src="/referencias/tienda-frente.png"
                alt="Interior de la tienda Qori Kancha: muro de listones de madera iluminado, nichos con sombreros y tejidos de alpaca"
                fill
                priority
                sizes="(min-width: 1024px) 58vw, 100vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3 text-sm text-ink-muted">
              Nuestra futura tienda (render de proyecto).
            </figcaption>
          </figure>
        </section>

        <section className="bg-cream">
          <div className="mx-auto grid max-w-7xl gap-6 px-5 py-16 sm:grid-cols-2 sm:px-8 lg:py-24">
            {[
              ["tienda-izquierda.png", "Nichos iluminados con tejidos y sombreros"],
              ["tienda-derecha.png", "Fotografías de llamas andinas sobre muros cálidos"],
            ].map(([file, alt]) => (
              <div key={file} className="relative aspect-[4/3] overflow-hidden">
                <Image
                  src={`/referencias/${file}`}
                  alt={alt}
                  fill
                  sizes="(min-width: 640px) 50vw, 100vw"
                  className="object-cover transition-transform duration-[1200ms] ease-[var(--ease-calm)] hover:scale-[1.02]"
                />
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="bg-brown">
        <div className="wood-slats h-3" aria-hidden />
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-10 text-warm-white sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="font-display text-2xl tracking-[0.18em] uppercase">
            Qori Kancha
          </p>
          <Link href="/sistema-de-diseno" className="text-sm underline-offset-4 hover:underline">
            Sistema de diseño
          </Link>
        </div>
      </footer>
    </>
  );
}
