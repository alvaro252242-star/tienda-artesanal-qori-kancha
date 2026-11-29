import type { Metadata } from "next";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { MOVEMENT_LABEL } from "@/modules/admin/inventory/labels";
import { InventoryTabs } from "@/modules/admin/inventory/tabs";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Movimientos de inventario", robots: { index: false } };

async function Moves({ searchParams }: { searchParams: PageProps<"/admin/inventario/movimientos">["searchParams"] }) {
  const me = await requirePermission("inventory.view", "/admin/inventario/movimientos");
  const sp = await searchParams;
  const type = typeof sp.tipo === "string" && sp.tipo in MOVEMENT_LABEL ? sp.tipo : "";
  const supabase = await createClient();
  let query = supabase.from("inventory_movements")
    .select("id, quantity, type, reason, created_at, variant:product_variants(sku, title, product:products(name)), location:inventory_locations(name)")
    .order("created_at", { ascending: false }).limit(200);
  if (type) query = query.eq("type", type as never);
  const { data, error } = await query;
  if (error) console.error("[admin] movimientos:", error.message);
  type Move = { id: number; quantity: number; type: string; reason: string | null; created_at: string;
    variant: { sku: string; title: string | null; product: { name: string } | null } | null; location: { name: string } | null };
  const rows = (data ?? []) as unknown as Move[];
  const full = me.permissions.includes("inventory.history");

  return (
    <AdminShell me={me}>
      <AdminTitle title="Inventario" subtitle={full ? "Todos los movimientos, del más reciente al más antiguo" : "Los movimientos que registraste tú"} />
      <InventoryTabs me={me} current="/admin/inventario/movimientos" />
      <form method="get" className="mb-6 flex flex-wrap gap-3">
        <select name="tipo" defaultValue={type} className="h-11 rounded-xs border border-beige bg-warm-white px-3 text-sm">
          <option value="">Todos los tipos</option>
          {Object.entries(MOVEMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className={buttonClasses("secondary")}>Filtrar</button>
      </form>
      {rows.length === 0 && <p className="text-ink-muted">No hay movimientos{type ? " de ese tipo" : ""}.</p>}
      <ul className="divide-y divide-beige border-y border-beige text-sm">
        {rows.map((m) => (
          <li key={m.id} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-3">
            <span className="min-w-0">
              <span className="font-medium">{m.variant?.product?.name ?? "Producto"}</span>
              <span className="text-ink-muted"> · {m.variant?.sku}</span>
              <span className="block text-ink-muted">
                {formatDate(m.created_at)} · {MOVEMENT_LABEL[m.type] ?? m.type} · {m.location?.name}{m.reason ? ` · ${m.reason}` : ""}
              </span>
            </span>
            <span className={`self-center font-semibold tabular-nums ${m.quantity > 0 ? "text-status-ok" : "text-status-error"}`}>
              {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
            </span>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

export default function MovesPage(props: PageProps<"/admin/inventario/movimientos">) {
  return <Suspense fallback={<div className="flex-1" />}><Moves searchParams={props.searchParams} /></Suspense>;
}
