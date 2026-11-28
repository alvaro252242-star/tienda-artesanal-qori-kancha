import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CustomerForm } from "@/modules/admin/customers/form";
import { AdminShell } from "@/modules/admin/shell";
import { CUSTOM_STATUS_ADMIN, type CustomStatus } from "@/modules/custom/labels";
import { type OrderStatus, STATUS_LABEL } from "@/modules/orders/orders";

export const metadata: Metadata = { title: "Cliente", robots: { index: false } };

async function Detail({ params }: { params: PageProps<"/admin/clientes/[id]">["params"] }) {
  const { id } = await params;
  const me = await requirePermission("customers.view", `/admin/clientes/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers")
    .select("id, profile_id, email, full_name, phone, country, segment, accepts_marketing, created_at, addresses(id, label, recipient, line1, line2, city, region, country, phone)")
    .eq("id", id).maybeSingle();
  if (!c) notFound();
  const canOrders = me.permissions.includes("orders.view");
  const canCustom = me.permissions.includes("custom.view");
  const [{ data: orders }, { data: requests }] = await Promise.all([
    canOrders
      ? supabase.from("orders").select("number, status, channel, total_cents, currency, created_at, is_test").eq("customer_id", id).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as never[] }),
    canCustom
      ? supabase.from("custom_requests").select("id, number, product_kind, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const real = (orders ?? []).filter((o) => !o.is_test && ["paid", "preparing", "shipped", "in_transit", "delivered"].includes(o.status));
  const spent = real.reduce((s, o) => s + Number(o.total_cents), 0);
  const whatsapp = c.phone?.replace(/[^\d]/g, "");
  const addresses = (c.addresses ?? []) as { id: string; label: string | null; recipient: string; line1: string; line2: string | null; city: string; region: string | null; country: string }[];

  return (
    <AdminShell me={me}>
      <Link href="/admin/clientes" className="text-sm text-brown">← Clientes</Link>
      <div className="mt-4 mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{c.profile_id ? "Con cuenta" : "Invitado"}{c.segment ? ` · ${c.segment}` : ""}</p>
          <h1 className="mt-2 font-display text-4xl font-medium">{c.full_name || c.email}</h1>
          <p className="text-sm text-ink-muted">Cliente desde {formatDate(c.created_at)}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl">{formatMoney(spent, "PEN")}</p>
          <p className="text-sm text-ink-muted">{real.length} compra{real.length === 1 ? "" : "s"} pagada{real.length === 1 ? "" : "s"}</p>
        </div>
      </div>

      <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-12">
          {canOrders && (
            <section>
              <h2 className="eyebrow">Pedidos</h2>
              {!orders?.length && <p className="mt-3 text-ink-muted">Sin pedidos.</p>}
              <ul className="mt-3 divide-y divide-beige border-y border-beige">
                {(orders ?? []).map((o) => (
                  <li key={o.number}>
                    <Link href={`/admin/pedidos/${o.number}`} className="flex justify-between gap-4 px-2 py-3 hover:bg-cream">
                      <span>{o.number}{o.is_test ? <span className="ml-2 text-xs text-status-warn uppercase">prueba</span> : null}
                        <span className="block text-sm text-ink-muted">{formatDate(o.created_at)}{o.channel === "custom" ? " · personalizado" : ""}</span></span>
                      <span className="text-right text-sm">{formatMoney(Number(o.total_cents), o.currency)}
                        <span className="block text-ink-muted">{STATUS_LABEL[o.status as OrderStatus]}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canCustom && (
            <section>
              <h2 className="eyebrow">Solicitudes personalizadas</h2>
              {!requests?.length && <p className="mt-3 text-ink-muted">Sin solicitudes.</p>}
              <ul className="mt-3 divide-y divide-beige border-y border-beige">
                {(requests ?? []).map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/personalizados/${r.id}`} className="flex justify-between gap-4 px-2 py-3 hover:bg-cream">
                      <span>{r.number} · {r.product_kind}<span className="block text-sm text-ink-muted">{formatDate(r.created_at)}</span></span>
                      <span className="text-sm text-ink-muted">{CUSTOM_STATUS_ADMIN[r.status as CustomStatus]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {addresses.length > 0 && (
            <section>
              <h2 className="eyebrow">Direcciones</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {addresses.map((a) => (
                  <li key={a.id}>{a.label ? <strong>{a.label}: </strong> : null}{[a.recipient, a.line1, a.line2, a.city, a.region, a.country].filter(Boolean).join(", ")}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="space-y-10">
          <section>
            <h2 className="eyebrow">Contacto</h2>
            <a href={`mailto:${c.email}`} className="mt-3 block text-brown">{c.email}</a>
            {c.phone && <p className="text-sm">{c.phone}</p>}
            {whatsapp && whatsapp.length >= 9 && (
              <a href={`https://wa.me/${whatsapp.length === 9 ? `51${whatsapp}` : whatsapp}`} target="_blank" rel="noopener noreferrer"
                className="mt-1 inline-block text-sm text-brown underline underline-offset-4">Escribir por WhatsApp ↗</a>
            )}
            <p className="mt-2 text-xs text-ink-muted">{c.accepts_marketing ? "Acepta recibir novedades" : "No aceptó recibir novedades"}</p>
          </section>
          {me.permissions.includes("customers.manage") && (
            <section>
              <h2 className="eyebrow">Editar ficha</h2>
              <div className="mt-3"><CustomerForm c={c} /></div>
            </section>
          )}
        </aside>
      </div>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/clientes/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Detail params={props.params} /></Suspense>;
}
