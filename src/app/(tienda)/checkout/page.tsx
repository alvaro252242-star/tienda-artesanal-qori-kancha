import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { getAccess } from "@/lib/auth/session";
import { getCart } from "@/modules/cart/cart";
import { CheckoutForm } from "@/modules/checkout/checkout-form";
import { COUNTRY_NAMES, getCheckoutOptions } from "@/modules/checkout/options";

export const metadata: Metadata = { title: "Finalizar compra", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <h1 className="font-display text-5xl font-medium">Finalizar compra</h1>
      <Suspense fallback={<p className="mt-8 text-ink-muted">Preparando tu compra…</p>}>
        <Checkout />
      </Suspense>
    </div>
  );
}

async function Checkout() {
  const [cart, options, access] = await Promise.all([getCart(), getCheckoutOptions(), getAccess()]);
  if (cart.lines.length === 0) {
    return (
      <div className="mt-10 bg-cream p-8">
        <p>Tu carrito está vacío.</p>
        <Link href="/#categorias" className={`${buttonClasses("primary")} mt-6`}>Explorar categorías</Link>
      </div>
    );
  }
  if (cart.problems.length > 0) {
    return (
      <div className="mt-10 bg-cream p-8">
        <ul className="space-y-1">{cart.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        <Link href="/carrito" className={`${buttonClasses("primary")} mt-6`}>Revisar carrito</Link>
      </div>
    );
  }
  if (options.payments.length === 0 || options.shipping.length === 0) {
    return (
      <div className="mt-10 max-w-2xl bg-cream p-8">
        <h2 className="font-display text-3xl">Las compras en línea se activan muy pronto</h2>
        <p className="mt-3 text-ink-muted">
          Todavía estamos configurando los métodos de pago de la tienda. Tu carrito queda guardado
          en este navegador.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-10">
      <ul className="mb-10 space-y-1 text-sm text-ink-muted">
        {cart.lines.map((l) => (
          <li key={l.itemId}>
            {l.quantity} × {l.productName}{l.variantTitle ? ` (${l.variantTitle})` : ""} · {formatMoney(l.unitPriceCents * l.quantity, l.currency)}
          </li>
        ))}
      </ul>
      {!access && (
        <p className="mb-10 text-sm">
          Puedes comprar como invitado. ¿Tienes cuenta?{" "}
          <Link href="/ingresar?siguiente=/checkout" className="text-brown underline underline-offset-4">Ingresa</Link>{" "}
          para ver tus pedidos en tu cuenta.
        </p>
      )}
      <CheckoutForm
        shipping={options.shipping}
        payments={options.payments}
        subtotalCents={cart.subtotalCents}
        currency={cart.currency}
        defaults={{ email: access?.email ?? undefined, fullName: access?.fullName ?? undefined }}
        countryNames={COUNTRY_NAMES}
      />
    </div>
  );
}
