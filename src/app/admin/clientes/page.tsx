import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Clientes", robots: { index: false } };
const PAGE = 50;

type Row = {
  id: string; full_name: string | null; email: string; phone: string | null; country: string | null; is_registered: boolean;
  created_at: string; orders_count: number; paid_orders: number; spent_cents: number; last_order_at: string | null; custom_requests: number;
};

async function Customers({ searchParams }: { searchParams: PageProps<"/admin/clientes">["searchParams"] }) {
  const me = await requirePermission("customers.view", "/admin/clientes");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const page = Math.max(1, Number.parseInt(typeof sp.pagina === "string" ? sp.pagina : "1") || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("customer_overview", { p_search: q || null, p_limit: PAGE + 1, p_offset: (page - 1) * PAGE });
  if (error) console.error("[admin] clientes:", error.message);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE);
  const hasMore = (data ?? []).length > PAGE;
  const link = (p: number) => `/admin/clientes?${new URLSearchParams({ ...(q ? { q } : {}), pagina: String(p) })}`;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Clientes" subtitle="Quienes compraron o pidieron una pieza, con cuenta o como invitados" />
      <form method="get" className="mb-8 flex flex-wrap gap-3">
        <input name="q" defaultValue={q} placeholder="Nombre, correo o teléfono" className="h-11 min-w-0 flex-1 rounded-xs border border-beige bg-warm-white px-4 sm:max-w-sm" />
        <button className={buttonClasses("secondary")}>Buscar</button>
      </form>
      {error && <p className="text-status-error">No se pudo cargar la lista. Si acabas de actualizar, falta aplicar la migración de clientes y finanzas.</p>}
      {!error && rows.length === 0 && <p className="text-ink-muted">{q ? "Nadie coincide con esa búsqueda." : "Aún no hay clientes."}</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/admin/clientes/${c.id}`} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-4 transition-colors hover:bg-cream">
              <span className="min-w-0">
                <span className="font-medium">{c.full_name || c.email}</span>
                {!c.is_registered && <span className="ml-2 text-xs text-ink-muted uppercase">invitado</span>}
                <span className="block truncate text-sm text-ink-muted">
                  {c.email}{c.phone ? ` · ${c.phone}` : ""}{c.last_order_at ? ` · último pedido ${formatDate(c.last_order_at)}` : ""}
                </span>
              </span>
              <span className="text-right text-sm">
                {formatMoney(Number(c.spent_cents), "PEN")}
                <span className="block text-ink-muted">
                  {c.paid_orders} compra{c.paid_orders === 1 ? "" : "s"}{c.custom_requests ? ` · ${c.custom_requests} personalizado${c.custom_requests === 1 ? "" : "s"}` : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {(page > 1 || hasMore) && (
        <nav className="mt-6 flex justify-between" aria-label="Páginas">
          {page > 1 ? <Link href={link(page - 1)} className="text-brown">← Anteriores</Link> : <span />}
          {hasMore && <Link href={link(page + 1)} className="text-brown">Siguientes →</Link>}
        </nav>
      )}
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/clientes">) {
  return <Suspense fallback={<div className="flex-1" />}><Customers searchParams={props.searchParams} /></Suspense>;
}
