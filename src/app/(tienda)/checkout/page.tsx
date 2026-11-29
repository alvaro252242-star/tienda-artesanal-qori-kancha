import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { getAccess } from "@/lib/auth/session";
import { getCart, getShippingQuotes } from "@/modules/cart/cart";
import { CheckoutForm, type SavedAddress } from "@/modules/checkout/checkout-form";
import { createClient } from "@/lib/supabase/server";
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
  const [cart, options, access, quotes] = await Promise.all([getCart(), getCheckoutOptions(), getAccess(), getShippingQuotes()]);
  // El precio de cada entrega depende del peso del carrito: se toma de la cotización de la base.
  const shipping = options.shipping.flatMap((s) => {
    const q = quotes.find((x) => x.key === s.key);
    return q ? [{ ...s, priceCents: q.priceCents, available: q.available }] : [];
  });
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
  if (options.payments.length === 0 || shipping.length === 0) {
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
  // Direcciones guardadas del cliente con sesión (RLS: solo las suyas).
  let saved: SavedAddress[] = [];
  let phone: string | undefined;
  if (access) {
    const supabase = await createClient();
    const { data: c } = await supabase.from("customers")
      .select("phone, addresses(id, label, recipient, line1, line2, city, region, postal_code, country, is_default)")
      .eq("profile_id", access.userId).maybeSingle();
    phone = c?.phone ?? undefined;
    saved = ((c?.addresses ?? []) as SavedAddress[]).sort((a, b) => Number(b.is_default) - Number(a.is_default));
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
        shipping={shipping}
        payments={options.payments}
        subtotalCents={cart.subtotalCents}
        currency={cart.currency}
        defaults={{ email: access?.email ?? undefined, fullName: access?.fullName ?? undefined, phone }}
        savedAddresses={saved}
        countryNames={COUNTRY_NAMES}
      />
    </div>
  );
}
