import Link from "next/link";
import { initialCategories } from "@/modules/catalog/initial-categories";
import { CurrencySwitch } from "@/modules/currency/currency";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-brown text-warm-white">
      <div className="wood-slats h-3" aria-hidden />
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1fr_2fr]">
        <div>
          <p className="font-display text-2xl tracking-[0.18em] uppercase">Qori Kancha</p>
          <p className="mt-2 font-display text-lg italic text-beige">
            Arte, cultura y tradición hecha a mano.
          </p>
        </div>
        <nav aria-label="Categorías" className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          {initialCategories.map((c) => (
            <Link key={c.slug} href={`/categorias/${c.slug}`} className="text-beige hover:text-warm-white">
              {c.name}
            </Link>
          ))}
          <Link href="/crea-tu-artesania" className="text-beige hover:text-warm-white">
            Crea tu artesanía
          </Link>
          <Link href="/seguimiento" className="text-beige hover:text-warm-white">
            Seguimiento de pedido
          </Link>
        </nav>
        <div className="md:col-span-2"><CurrencySwitch /></div>
      </div>
    </footer>
  );
}
