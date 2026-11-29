import { CUSTOM_STATUS, type CustomStatus } from "@/modules/custom/labels";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountShell } from "@/modules/account/shell";
import { requireUser } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { type OrderStatus, STATUS_LABEL } from "@/modules/orders/orders";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

async function Account() {
  const me = await requireUser("/cuenta");
  const name = me.fullName ?? me.email ?? "Cliente";
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("id").eq("profile_id", me.userId).maybeSingle();
  const [{ data: orders }, { data: requests }] = customer
    ? await Promise.all([
        supabase.from("orders").select("number, status, total_cents, currency, created_at, is_test")
          .eq("customer_id", customer.id).neq("channel", "custom").order("created_at", { ascending: false }).limit(20),
        supabase.from("custom_requests").select("id, number, product_kind, status, created_at")
          .eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(20),
      ])
    : [{ data: [] }, { data: [] }];
  return (
    <AccountShell me={me}>
      <h1 className="font-display text-4xl font-medium">Hola, {name.split(" ")[0]}</h1>
      <p className="mt-2 text-ink-muted">{me.email}</p>
      <section className="mt-10 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="eyebrow">Mis pedidos</h2>
          {orders?.length ? (
            <ul className="mt-4 divide-y divide-beige border-y border-beige">
              {orders.map((o) => (
                <li key={o.number}>
                  <Link href={`/pedido/${o.number}`} className="flex justify-between gap-4 py-4 hover:text-brown">
                    <span>
                      <span className="font-medium">{o.number}</span>
                      <span className="block text-sm text-ink-muted">{formatDate(o.created_at)}{o.is_test ? " · prueba" : ""}</span>
                    </span>
                    <span className="text-right text-sm">
                      {formatMoney(Number(o.total_cents), o.currency)}
                      <span className="block text-ink-muted">{STATUS_LABEL[o.status as OrderStatus]}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-ink-muted">Aún no tienes pedidos.</p>
          )}
        </div>
        <div>
          <h2 className="eyebrow">Mis solicitudes personalizadas</h2>
          {requests?.length ? (
            <ul className="mt-4 divide-y divide-beige border-y border-beige">
              {requests.map((r) => (
                <li key={r.number}>
                  <Link href={`/cuenta/personalizados/${r.id}`} className="flex justify-between gap-4 py-4 hover:text-brown">
                    <span>
                      <span className="font-medium">{r.number}</span>
                      <span className="block text-sm text-ink-muted">{r.product_kind}</span>
                    </span>
                    <span className="text-right text-sm text-ink-muted">{CUSTOM_STATUS[r.status as CustomStatus] ?? r.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-ink-muted">
              Aún no tienes solicitudes. <Link href="/crea-tu-artesania#solicitud" className="text-brown underline underline-offset-4">Crea tu artesanía</Link>
            </p>
          )}
        </div>
        <div>
          <h2 className="eyebrow">Seguridad</h2>
          <ul className="mt-4">
            <li className="border-b border-beige py-4">
              <Link href="/cuenta/nueva-contrasena" className="text-brown underline-offset-4 hover:underline">Cambiar contraseña</Link>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="eyebrow">Tu cuenta</h2>
          <ul className="mt-4">
            {[["/cuenta/perfil", "Perfil y direcciones"], ["/cuenta/favoritos", "Favoritos"], ["/cuenta/resenas", "Reseñas"], ["/cuenta/devoluciones", "Devoluciones"]].map(([href, label]) => (
              <li key={href} className="border-b border-beige py-4">
                <Link href={href} className="text-brown underline-offset-4 hover:underline">{label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </AccountShell>
  );
}



export default function AccountPage() {
  return <Suspense fallback={<div className="flex-1" />}><Account /></Suspense>;
}
