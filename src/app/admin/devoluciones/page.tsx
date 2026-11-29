import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { RETURN_STATUS_ADMIN } from "@/modules/account/labels";
import { ResolveReturn } from "@/modules/admin/returns/forms";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Devoluciones", robots: { index: false } };
const TABS = { abiertas: ["requested", "approved", "received"], cerradas: ["refunded", "rejected"] } as const;

async function Returns({ searchParams }: { searchParams: PageProps<"/admin/devoluciones">["searchParams"] }) {
  const me = await requirePermission("returns.manage", "/admin/devoluciones");
  const sp = await searchParams;
  const tab = sp.grupo === "cerradas" ? "cerradas" : "abiertas";
  const supabase = await createClient();
  const { data } = await supabase.from("returns")
    .select(`id, status, reason, resolution_note, created_at, order:orders(number, currency, contact, customer:customers(full_name, email, phone)),
      items:return_items(quantity, restock, item:order_items(product_name, unit_price_cents))`)
    .in("status", [...TABS[tab]]).order("created_at", { ascending: tab === "abiertas" }).limit(100);
  return (
    <AdminShell me={me}>
      <AdminTitle title="Devoluciones" subtitle="Aprueba, recibe la pieza (y si está bien, vuelve al stock) y registra el reembolso" />
      <nav className="mb-8 flex gap-2">
        <Link href="/admin/devoluciones" aria-current={tab === "abiertas" ? "page" : undefined} className={buttonClasses(tab === "abiertas" ? "primary" : "ghost")}>Abiertas</Link>
        <Link href="/admin/devoluciones?grupo=cerradas" aria-current={tab === "cerradas" ? "page" : undefined} className={buttonClasses(tab === "cerradas" ? "primary" : "ghost")}>Cerradas</Link>
      </nav>
      {!data?.length && <p className="text-ink-muted">No hay devoluciones aquí.</p>}
      <ul className="space-y-4">
        {(data ?? []).map((r) => {
          const o = r.order as unknown as { number: string; currency: string; customer: { full_name: string | null; email: string; phone: string | null } | null } | null;
          const items = (r.items ?? []) as unknown as { quantity: number; restock: boolean; item: { product_name: string; unit_price_cents: number } | null }[];
          const value = items.reduce((s, i) => s + i.quantity * Number(i.item?.unit_price_cents ?? 0), 0);
          return (
            <li key={r.id} className={`border p-5 ${r.status === "requested" ? "border-wood bg-cream" : "border-beige"}`}>
              <p className="flex flex-wrap justify-between gap-3">
                <span>{o && <Link href={`/admin/pedidos/${o.number}`} className="font-medium hover:text-brown">Pedido {o.number}</Link>} · {o?.customer?.full_name ?? o?.customer?.email}</span>
                <span className="text-sm">{RETURN_STATUS_ADMIN[r.status as keyof typeof RETURN_STATUS_ADMIN]}</span>
              </p>
              <ul className="mt-2 text-sm">
                {items.map((i, k) => <li key={k}>{i.quantity} × {i.item?.product_name}{i.restock ? " · volvió al stock" : ""}</li>)}
              </ul>
              <p className="mt-1 text-sm text-ink-muted">Valor de las piezas: {formatMoney(value, o?.currency ?? "PEN")} · {formatDate(r.created_at)}</p>
              <p className="mt-2 border-l-2 border-beige pl-3">“{r.reason}”</p>
              {r.resolution_note && <p className="mt-2 text-sm">Respuesta: {r.resolution_note}</p>}
              {tab === "abiertas" && <ResolveReturn id={r.id} status={r.status} />}
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/devoluciones">) {
  return <Suspense fallback={<div className="flex-1" />}><Returns searchParams={props.searchParams} /></Suspense>;
}
