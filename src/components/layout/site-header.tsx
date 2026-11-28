import Link from "next/link";
import { Wordmark } from "./wordmark";

export function SiteHeader() {
  return (
    <header className="border-b border-beige bg-warm-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-5 sm:px-8">
        <Wordmark />
        <nav aria-label="Principal" className="flex items-center gap-4 text-[0.7rem] tracking-[0.14em] uppercase sm:gap-8 sm:text-xs">
          <Link href="/#categorias" className="hidden hover:text-brown sm:inline">
            Categorías
          </Link>
          <Link href="/crea-tu-artesania" className="hover:text-brown">
            Crea tu artesanía
          </Link>
          <Link href="/cuenta" className="hover:text-brown">
            Mi cuenta
          </Link>
        </nav>
      </div>
    </header>
  );
}
