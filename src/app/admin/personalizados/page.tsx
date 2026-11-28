import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatDay } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";
import { CUSTOM_STATUS_ADMIN, type CustomStatus } from "@/modules/custom/labels";

export const metadata: Metadata = { title: "Personalizados", robots: { index: false } };

const GROUPS: Record<string, { label: string; statuses: CustomStatus[] }> = {
  pendientes: { label: "Por atender", statuses: ["received", "in_review"] },
  cliente: { label: "Esperando al cliente", statuses: ["needs_info", "quote_sent", "awaiting_approval", "awaiting_deposit"] },
  taller: { label: "En taller", statuses: ["approved", "in_production", "quality_check", "finished", "preparing_shipment", "shipped"] },
  cerradas: { label: "Cerradas", statuses: ["delivered", "cancelled"] },
};

async function Requests({ searchParams }: { searchParams: PageProps<"/admin/personalizados">["searchParams"] }) {
  const me = await requirePermission("custom.view", "/admin/personalizados");
  const sp = await searchParams;
  const grupo = typeof sp.grupo === "string" && sp.grupo in GROUPS ? sp.grupo : "pendientes";
  const supabase = await createClient();
  const [{ data: requests }, { data: counts }] = await Promise.all([
    supabase.from("custom_requests")
      .select("id, number, product_kind, quantity, status, desired_date, created_at, customer:customers(full_name, email), attachments:custom_request_attachments(count)")
      .in("status", GROUPS[grupo].statuses).order("created_at", { ascending: grupo === "pendientes" }).limit(100),
    supabase.from("custom_requests").select("status").not("status", "in", "(delivered,cancelled)"),
  ]);
  const countOf = (g: string) => (counts ?? []).filter((r) => GROUPS[g].statuses.includes(r.status as CustomStatus)).length;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Personalizados" subtitle="Solicitudes de “Crea tu artesanía”: revisa, cotiza, propone el diseño y produce" />
      <nav className="mb-8 flex flex-wrap gap-2" aria-label="Grupos">
        {Object.entries(GROUPS).map(([key, g]) => (
          <Link key={key} href={`/admin/personalizados?grupo=${key}`} aria-current={key === grupo ? "page" : undefined}
            className={key === grupo ? buttonClasses("primary") : buttonClasses("ghost")}>
            {g.label}{key !== "cerradas" && countOf(key) > 0 ? ` · ${countOf(key)}` : ""}
          </Link>
        ))}
      </nav>
      {requests?.length === 0 && <p className="text-ink-muted">No hay solicitudes en este grupo.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {(requests ?? []).map((r) => {
          const customer = r.customer as unknown as { full_name: string | null; email: string } | null;
          const files = (r.attachments as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
          return (
            <li key={r.id}>
              <Link href={`/admin/personalizados/${r.id}`} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-4 transition-colors hover:bg-cream">
                <span>
                  <span className="font-medium">{r.number}</span> · {r.product_kind}{r.quantity > 1 ? ` × ${r.quantity}` : ""}
                  <span className="block text-sm text-ink-muted">
                    {customer?.full_name ?? customer?.email ?? "—"} · {formatDate(r.created_at)}{files ? ` · ${files} archivo${files > 1 ? "s" : ""}` : ""}
                    {r.desired_date ? ` · para el ${formatDay(r.desired_date)}` : ""}
                  </span>
                </span>
                <span className={`self-center text-right text-sm ${r.status === "received" ? "font-medium text-status-warn" : "text-ink-muted"}`}>
                  {CUSTOM_STATUS_ADMIN[r.status as CustomStatus]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/personalizados">) {
  return <Suspense fallback={<div className="flex-1" />}><Requests searchParams={props.searchParams} /></Suspense>;
}
