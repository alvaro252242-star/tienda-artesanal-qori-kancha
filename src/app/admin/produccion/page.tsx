import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDay } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { NewProductionForm } from "@/modules/admin/production/forms";
import { PRODUCTION_STATUS, type ProductionStatus } from "@/modules/admin/production/labels";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Producción", robots: { index: false } };

const FILTERS: { key: string; label: string; statuses: ProductionStatus[] }[] = [
  { key: "activas", label: "En curso", statuses: ["planned", "in_progress", "quality_check"] },
  { key: "terminadas", label: "Terminadas", statuses: ["done"] },
  { key: "canceladas", label: "Canceladas", statuses: ["cancelled"] },
];

async function Production({ searchParams }: { searchParams: PageProps<"/admin/produccion">["searchParams"] }) {
  const me = await requirePermission("production.view", "/admin/produccion");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.ver) ?? FILTERS[0];
  const supabase = await createClient();
  const canManage = me.permissions.includes("production.manage");
  const [{ data, error }, locations, requests, team] = await Promise.all([
    supabase.from("production_orders")
      .select("id, number, title, quantity, status, due_date, created_at, custom_request_id, variant:product_variants(sku), request:custom_requests(number)")
      .in("status", filter.statuses).order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(100),
    canManage ? supabase.from("inventory_locations").select("id, name").eq("is_active", true).order("created_at") : Promise.resolve({ data: [] }),
    canManage && me.permissions.includes("custom.view")
      ? supabase.from("custom_requests").select("id, number, product_kind, quantity").in("status", ["approved", "in_production", "quality_check"]).order("created_at")
      : Promise.resolve({ data: [] }),
    canManage ? supabase.rpc("team_names") : Promise.resolve({ data: [] }),
  ]);
  if (error) console.error("[admin] producción:", error.message);
  type Row = { id: string; number: string; title: string; quantity: number; status: ProductionStatus; due_date: string | null; created_at: string;
    custom_request_id: string | null; variant: { sku: string } | null; request: { number: string } | null };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <AdminShell me={me}>
      <AdminTitle title="Producción" subtitle="Lo que se está haciendo en el taller, con sus avances" />
      {canManage && (
        <details className="reveal mb-10 border border-beige bg-cream p-6" open={rows.length === 0 && filter.key === "activas"}>
          <summary className="cursor-pointer font-display text-2xl">Nueva orden de producción</summary>
          <div className="mt-6">
            <NewProductionForm
              locations={(locations.data ?? []).map((l) => ({ id: l.id, label: l.name }))}
              requests={((requests.data ?? []) as { id: string; number: string; product_kind: string; quantity: number }[])
                .map((r) => ({ id: r.id, label: `${r.number} · ${r.product_kind} (${r.quantity})` }))}
              team={((team.data ?? []) as { employee_id: string; full_name: string; job_title: string | null }[])
                .map((t) => ({ id: t.employee_id, label: t.job_title ? `${t.full_name} · ${t.job_title}` : t.full_name }))} />
          </div>
        </details>
      )}
      <nav aria-label="Filtro" className="mb-6 flex gap-2 text-sm">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/admin/produccion?ver=${f.key}`} aria-current={f.key === filter.key ? "page" : undefined}
            className={`rounded-xs border px-4 py-2 transition-colors ${f.key === filter.key ? "border-brown bg-cream" : "border-beige hover:border-wood"}`}>{f.label}</Link>
        ))}
      </nav>
      {error && <p className="text-status-error">No se pudo cargar la producción. Si acabas de actualizar, falta aplicar la migración de producción.</p>}
      {!error && rows.length === 0 && <p className="text-ink-muted">No hay órdenes {filter.label.toLowerCase()}.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {rows.map((o) => (
          <li key={o.id}>
            <Link href={`/admin/produccion/${o.id}`} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-4 transition-colors hover:bg-cream">
              <span className="min-w-0">
                <span className="font-medium">{o.number} · {o.title}</span>
                <span className="block text-sm text-ink-muted">
                  {o.quantity} pieza{o.quantity === 1 ? "" : "s"} · {o.request ? `personalizado ${o.request.number}` : o.variant ? `reposición ${o.variant.sku}` : ""}
                  {o.due_date ? ` · para el ${formatDay(o.due_date)}` : ""}
                </span>
              </span>
              <span className={`self-center text-xs tracking-[0.14em] uppercase ${o.status === "quality_check" ? "text-status-warn" : "text-brown"}`}>{PRODUCTION_STATUS[o.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

export default function ProductionPage(props: PageProps<"/admin/produccion">) {
  return <Suspense fallback={<div className="flex-1" />}><Production searchParams={props.searchParams} /></Suspense>;
}
