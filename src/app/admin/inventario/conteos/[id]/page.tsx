import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CloseCountForm, CountSheet } from "@/modules/admin/inventory/forms";
import { COUNT_STATUS, type StockRow } from "@/modules/admin/inventory/labels";
import { AdminShell } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Conteo físico", robots: { index: false } };

async function Count({ params }: { params: PageProps<"/admin/inventario/conteos/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireUser(`/admin/inventario/conteos/${id}`);
  if (!me.permissions.some((p) => p === "inventory.count" || p === "inventory.adjust")) forbidden();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("inventory_counts")
    .select("id, number, status, note, created_at, closed_at, location_id, location:inventory_locations(name), lines:inventory_count_lines(variant_id, counted, expected, difference)")
    .eq("id", id).maybeSingle();
  if (!c) notFound();
  const count = c as unknown as { id: string; number: number; status: string; note: string | null; created_at: string; closed_at: string | null;
    location_id: string; location: { name: string } | null; lines: { variant_id: string; counted: number; expected: number; difference: number | null }[] };
  const open = count.status === "open";
  const { data: stock } = await supabase.rpc("inventory_stock", { p_location: count.location_id, p_limit: 1000 });
  const lines = new Map(count.lines.map((l) => [l.variant_id, l]));
  const items = ((stock ?? []) as StockRow[]).map((s) => ({
    variant_id: s.variant_id, sku: s.sku, barcode: s.barcode,
    label: s.variant_title ? `${s.product_name} · ${s.variant_title}` : s.product_name,
    expected: s.on_hand, counted: lines.get(s.variant_id)?.counted ?? null,
  }));
  const changed = count.lines.filter((l) => (l.difference ?? 0) !== 0);

  return (
    <AdminShell me={me}>
      <Link href="/admin/inventario/conteos" className="text-sm text-brown hover:underline">← Conteos</Link>
      <div className="mt-6 mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-medium">Conteo #{count.number} · {count.location?.name}</h1>
          <p className="mt-2 text-ink-muted">{COUNT_STATUS[count.status]} · empezado {formatDate(count.created_at)}{count.note ? ` · ${count.note}` : ""}</p>
        </div>
      </div>
      {open ? (
        <div className="space-y-10">
          <p className="max-w-3xl text-sm text-ink-muted">
            Escribe lo que hay en la ubicación. Deja en blanco lo que no contaste: no se toca. Puedes guardar y seguir después.
            Al aplicar, cada producto contado queda con esa cantidad y la diferencia se registra en Movimientos.
          </p>
          <CountSheet countId={count.id} items={items} />
          <section className="border-t border-beige pt-6"><CloseCountForm countId={count.id} canApply={me.permissions.includes("inventory.adjust")} /></section>
        </div>
      ) : (
        <section>
          <h2 className="mb-4 font-display text-2xl">{count.status === "applied" ? `${changed.length} producto${changed.length === 1 ? "" : "s"} corregido${changed.length === 1 ? "" : "s"}` : "Conteo cancelado"}</h2>
          <ul className="divide-y divide-beige border-y border-beige text-sm">
            {count.lines.map((l) => {
              const it = items.find((i) => i.variant_id === l.variant_id);
              return (
                <li key={l.variant_id} className="flex justify-between gap-4 px-2 py-3">
                  <span>{it?.label ?? "Producto"}<span className="block text-xs text-ink-muted">{it?.sku}</span></span>
                  <span className="text-right tabular-nums">
                    Contado {l.counted}
                    {l.difference != null && l.difference !== 0 && (
                      <span className={`block text-xs ${l.difference < 0 ? "text-status-error" : "text-status-ok"}`}>{l.difference > 0 ? `+${l.difference}` : l.difference}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </AdminShell>
  );
}

export default function CountPage(props: PageProps<"/admin/inventario/conteos/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Count params={props.params} /></Suspense>;
}
