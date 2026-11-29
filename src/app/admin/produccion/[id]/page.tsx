import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatDay, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { centsToInput } from "@/modules/admin/utils";
import { ApproveProductionForm, ProductionCostForm, ProductionStatusForm, ProductionUpdateForm } from "@/modules/admin/production/forms";
import { PRODUCTION_STATUS, PRODUCTION_STEPS, type ProductionStatus } from "@/modules/admin/production/labels";
import { AdminShell } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Orden de producción", robots: { index: false } };

async function Detail({ params }: { params: PageProps<"/admin/produccion/[id]">["params"] }) {
  const { id } = await params;
  const me = await requirePermission("production.view", `/admin/produccion/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("production_orders")
    .select("id, number, title, quantity, status, due_date, notes, created_at, received_qty, received_at, custom_request_id, assigned_to, variant:product_variants(sku, title, product_id, product:products(name)), location:inventory_locations(name), request:custom_requests(number, product_kind), updates:production_updates(id, body, image_path, shared_with_customer, created_at)")
    .eq("id", id).maybeSingle();
  if (!data) notFound();
  const o = data as unknown as {
    id: string; number: string; title: string; quantity: number; status: ProductionStatus; due_date: string | null; notes: string | null; created_at: string;
    received_qty: number | null; received_at: string | null; custom_request_id: string | null; assigned_to: string | null;
    variant: { sku: string; title: string | null; product_id: string; product: { name: string } | null } | null;
    location: { name: string } | null; request: { number: string; product_kind: string } | null;
    updates: { id: string; body: string | null; image_path: string | null; shared_with_customer: boolean; created_at: string }[];
  };
  const updates = [...o.updates].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const paths = updates.flatMap((u) => (u.image_path ? [u.image_path] : []));
  const canFinance = me.permissions.includes("finance.view");
  const [signed, team, cost] = await Promise.all([
    paths.length ? supabase.storage.from("production").createSignedUrls(paths, 3600) : Promise.resolve({ data: [] }),
    o.assigned_to ? supabase.rpc("team_names") : Promise.resolve({ data: [] }),
    canFinance ? supabase.from("production_costs").select("cost_cents").eq("production_id", id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const url = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  const artisan = ((team.data ?? []) as { employee_id: string; full_name: string }[]).find((t) => t.employee_id === o.assigned_to)?.full_name;
  const step = PRODUCTION_STEPS.indexOf(o.status);
  const canManage = me.permissions.includes("production.manage");
  const folder = o.custom_request_id ? `requests/${o.custom_request_id}/${o.id}/` : `orders/${o.id}/`;
  const costCents = (cost.data as { cost_cents: number } | null)?.cost_cents;

  return (
    <AdminShell me={me}>
      <Link href="/admin/produccion" className="text-sm text-brown hover:underline">← Producción</Link>
      <div className="mt-6 mb-8">
        <p className="eyebrow">{o.number}</p>
        <h1 className="mt-1 font-display text-4xl font-medium">{o.title}</h1>
        <p className="mt-2 text-ink-muted">
          {o.quantity} pieza{o.quantity === 1 ? "" : "s"}
          {o.variant && <> · reposición de <Link href={`/admin/productos/${o.variant.product_id}`} className="text-brown hover:underline">{o.variant.product?.name} ({o.variant.sku})</Link> hacia {o.location?.name}</>}
          {o.request && <> · pedido personalizado <Link href={`/admin/personalizados/${o.custom_request_id}`} className="text-brown hover:underline">{o.request.number}</Link></>}
          {artisan ? ` · a cargo de ${artisan}` : ""}{o.due_date ? ` · para el ${formatDay(o.due_date)}` : ""}
        </p>
        {o.notes && <p className="mt-3 max-w-3xl text-sm">{o.notes}</p>}
      </div>

      {o.status === "cancelled" ? (
        <p className="mb-10 border-l-2 border-status-error bg-cream px-4 py-3 text-sm">Orden cancelada.</p>
      ) : (
        <ol className="mb-12 grid grid-cols-4 gap-2 text-xs sm:text-sm" aria-label="Avance">
          {PRODUCTION_STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined}>
              <span className={`block h-1 rounded-full transition-colors duration-700 ${i <= step ? "bg-brown" : "bg-beige"}`} />
              <span className={`mt-2 block ${i === step ? "font-medium" : "text-ink-muted"}`}>{PRODUCTION_STATUS[s]}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
        <section>
          <h2 className="mb-4 font-display text-2xl">Avances</h2>
          {canManage && o.status !== "done" && o.status !== "cancelled" && (
            <div className="mb-8"><ProductionUpdateForm id={o.id} folder={folder} canShare={!!o.custom_request_id} /></div>
          )}
          {updates.length === 0 && <p className="text-sm text-ink-muted">Aún no hay avances.</p>}
          <ol className="space-y-6 border-l border-beige pl-6">
            {updates.map((u) => (
              <li key={u.id} className="reveal relative">
                <span className="absolute top-1.5 -left-[1.7rem] h-2.5 w-2.5 rounded-full bg-wood" aria-hidden />
                <p className="text-xs text-ink-muted">{formatDate(u.created_at)}{u.shared_with_customer ? " · visible para el cliente" : ""}</p>
                {u.body && <p className="mt-1 text-sm">{u.body}</p>}
                {u.image_path && url.get(u.image_path) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url.get(u.image_path) ?? undefined} alt={u.body ?? "Foto del avance"} className="mt-3 max-h-80 rounded-xs border border-beige object-cover" />
                )}
              </li>
            ))}
          </ol>
        </section>
        <aside className="space-y-10">
          {canManage && <section><h2 className="mb-4 font-display text-xl">Estado</h2><ProductionStatusForm id={o.id} status={o.status} /></section>}
          {o.status === "quality_check" && me.permissions.includes("production.approve") && (
            <section className="border border-wood bg-cream p-5">
              <h2 className="mb-4 font-display text-xl">Aprobar</h2>
              <ApproveProductionForm id={o.id} quantity={o.quantity} stock={!!o.variant} />
            </section>
          )}
          {o.status === "done" && (
            <p className="text-sm">Terminada {o.received_at ? formatDate(o.received_at) : ""}: {o.received_qty} pieza{o.received_qty === 1 ? "" : "s"} aprobada{o.received_qty === 1 ? "" : "s"}{o.variant ? ` e ingresadas a ${o.location?.name}` : ""}.</p>
          )}
          {canFinance && (
            <section>
              <h2 className="mb-2 font-display text-xl">Costo</h2>
              {costCents != null && <p className="mb-3 text-sm text-ink-muted">{formatMoney(Number(costCents))}{o.received_qty ? ` · ${formatMoney(Math.round(Number(costCents) / o.received_qty))} por pieza` : ""}</p>}
              {me.permissions.includes("finance.manage") && <ProductionCostForm id={o.id} cost={costCents != null ? centsToInput(costCents) : ""} />}
            </section>
          )}
        </aside>
      </div>
    </AdminShell>
  );
}

export default function DetailPage(props: PageProps<"/admin/produccion/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Detail params={props.params} /></Suspense>;
}
