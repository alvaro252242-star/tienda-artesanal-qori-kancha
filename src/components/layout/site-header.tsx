import Link from "next/link";
import { Suspense } from "react";
import { getCart } from "@/modules/cart/cart";
import { Wordmark } from "./wordmark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-beige/80 bg-warm-white/85 backdrop-blur-md supports-[backdrop-filter]:bg-warm-white/70">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-5 sm:px-8">
        <Wordmark />
        <nav aria-label="Principal" className="flex items-center gap-4 text-[0.7rem] tracking-[0.14em] uppercase sm:gap-7 sm:text-xs">
          <Link href="/#categorias" className="nav-link hidden pb-0.5 hover:text-brown md:inline">Categorías</Link>
          <Link href="/crea-tu-artesania" className="nav-link hidden pb-0.5 hover:text-brown sm:inline">Crea tu artesanía</Link>
          <Link href="/buscar" className="nav-link pb-0.5 hover:text-brown">Buscar</Link>
          <Link href="/cuenta" className="nav-link pb-0.5 hover:text-brown">Mi cuenta</Link>
          <Suspense fallback={<Link href="/carrito" className="hover:text-brown">Carrito</Link>}>
            <CartLink />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function CartLink() {
  const { count } = await getCart();
  return (
    <Link href="/carrito" className="hover:text-brown">
      Carrito{count > 0 && <span className="ml-1 inline-block min-w-5 rounded-full bg-brown px-1.5 py-0.5 text-center text-[0.65rem] text-warm-white">{count}</span>}
      {count > 0 && <span className="sr-only"> ({count} productos)</span>}
    </Link>
  );
}
