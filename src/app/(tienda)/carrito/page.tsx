import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { updateCartLine } from "@/modules/cart/actions";
import { getCart } from "@/modules/cart/cart";

export const metadata: Metadata = { title: "Carrito", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 lg:py-16">
      <h1 className="font-display text-5xl font-medium">Tu carrito</h1>
      <Suspense fallback={<p className="mt-8 text-ink-muted">Cargando carrito…</p>}>
        <CartContent />
      </Suspense>
    </div>
  );
}

async function CartContent() {
  const cart = await getCart();
  if (cart.lines.length === 0) {
    return (
      <div className="mt-10 bg-cream p-8 sm:p-12">
        <p className="text-lg">Tu carrito está vacío.</p>
        <Link href="/#categorias" className={`${buttonClasses("primary")} mt-6`}>Explorar categorías</Link>
      </div>
    );
  }
  return (
    <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_20rem]">
      <ul className="divide-y divide-beige border-y border-beige">
        {cart.lines.map((l) => (
          <li key={l.itemId} className="grid grid-cols-[5rem_1fr] gap-4 py-6 sm:grid-cols-[6rem_1fr_auto]">
            <div className="relative aspect-square bg-cream">
              {l.imageUrl && <Image src={l.imageUrl} alt="" fill sizes="96px" className="object-cover" />}
            </div>
            <div>
              <Link href={`/productos/${l.productSlug}`} className="font-display text-xl hover:text-brown">{l.productName}</Link>
              {l.variantTitle && <p className="text-sm text-ink-muted">{l.variantTitle}</p>}
              <p className="mt-1 text-sm">{formatMoney(l.unitPriceCents, l.currency)} c/u</p>
              <form action={updateCartLine} className="mt-3 flex items-center gap-3">
                <input type="hidden" name="variantId" value={l.variantId} />
                <label htmlFor={`q-${l.itemId}`} className="sr-only">Cantidad</label>
                <input
                  id={`q-${l.itemId}`}
                  name="quantity"
                  type="number"
                  min={0}
                  max={l.available ?? 999}
                  defaultValue={l.quantity}
                  className="h-10 w-20 rounded-xs border border-beige bg-warm-white px-3"
                />
                <button type="submit" className="text-sm text-brown underline-offset-4 hover:underline">Actualizar</button>
              </form>
              <form action={updateCartLine} className="mt-2">
                <input type="hidden" name="variantId" value={l.variantId} />
                <input type="hidden" name="quantity" value="0" />
                <button type="submit" className="text-sm text-ink-muted underline-offset-4 hover:text-status-error hover:underline">Quitar</button>
              </form>
            </div>
            <p className="col-start-2 font-medium sm:col-start-auto">{formatMoney(l.unitPriceCents * l.quantity, l.currency)}</p>
          </li>
        ))}
      </ul>

      <aside className="h-fit space-y-5 bg-cream p-6">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="font-medium">{formatMoney(cart.subtotalCents, cart.currency)}</span>
        </div>
        <p className="text-sm text-ink-muted">La entrega se elige en el siguiente paso.</p>
        {cart.problems.length > 0 && (
          <ul role="alert" className="space-y-1 border-l-2 border-status-error pl-3 text-sm">
            {cart.problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        {cart.problems.length === 0 ? (
          <Link href="/checkout" className={`${buttonClasses("primary")} w-full`}>Continuar con la compra</Link>
        ) : (
          <span className={`${buttonClasses("primary")} w-full opacity-50`} aria-disabled>Continuar con la compra</span>
        )}
        <Link href="/#categorias" className="block text-center text-sm text-brown underline-offset-4 hover:underline">Seguir comprando</Link>
      </aside>
    </div>
  );
}
