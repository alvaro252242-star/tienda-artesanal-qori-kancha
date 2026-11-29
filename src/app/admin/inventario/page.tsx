import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { StockSearch, TransferForm } from "@/modules/admin/inventory/forms";
import type { StockRow } from "@/modules/admin/inventory/labels";
import { InventoryTabs } from "@/modules/admin/inventory/tabs";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Inventario", robots: { index: false } };

async function Stock({ searchParams }: { searchParams: PageProps<"/admin/inventario">["searchParams"] }) {
  const me = await requirePermission("inventory.view", "/admin/inventario");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const loc = typeof sp.ubicacion === "string" && /^[0-9a-f-]{36}$/i.test(sp.ubicacion) ? sp.ubicacion : "";
  const alerts = sp.alertas === "1";
  const supabase = await createClient();
  const [{ data, error }, { data: locations }] = await Promise.all([
    supabase.rpc("inventory_stock", { p_location: loc || null, p_search: q || null, p_alerts_only: alerts, p_limit: 600 }),
    supabase.from("inventory_locations").select("id, name, code").eq("is_active", true).order("created_at"),
  ]);
  if (error) console.error("[admin] inventario:", error.message);
  const rows = (data ?? []) as StockRow[];
  const locs = (locations ?? []).filter((l) => !loc || l.id === loc);

  // Una fila por producto/variante con una columna por ubicación.
  const byVariant = new Map<string, { first: StockRow; cells: Map<string, StockRow> }>();
  for (const r of rows) {
    const e = byVariant.get(r.variant_id) ?? { first: r, cells: new Map() };
    e.cells.set(r.location_id, r);
    byVariant.set(r.variant_id, e);
  }
  const variants = [...byVariant.values()];
  const low = variants.filter((v) => v.first.total_available <= v.first.min_stock).length;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Inventario" subtitle="Un solo stock para la web y la tienda física, por ubicación" />
      <InventoryTabs me={me} current="/admin/inventario" />
      <StockSearch q={q} location={loc} alerts={alerts} locations={locations ?? []} />
      {error && <p className="text-status-error">No se pudo cargar el inventario. Si acabas de actualizar, falta aplicar la migración de inventario.</p>}
      {!error && variants.length === 0 && <p className="text-ink-muted">{q || alerts ? "Nada coincide con esa búsqueda." : "Aún no hay productos con stock controlado."}</p>}
      {low > 0 && !alerts && (
        <p className="mb-4 text-sm"><Link href="/admin/inventario?alertas=1" className="text-status-warn underline underline-offset-4">{low} con stock bajo o agotado</Link></p>
      )}
      {variants.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-left text-ink-muted">
              <tr>
                <th className="py-2 pr-4 font-normal">Producto</th>
                {locs.map((l) => <th key={l.id} className="py-2 pr-4 font-normal">{l.name}</th>)}
                <th className="py-2 font-normal">Disponible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige border-y border-beige">
              {variants.map(({ first: v, cells }) => {
                const lowStock = v.total_available <= v.min_stock;
                return (
                  <tr key={v.variant_id} className="transition-colors hover:bg-cream">
                    <td className="py-3 pr-4">
                      <Link href={`/admin/productos/${v.product_id}`} className="font-medium hover:text-brown">{v.product_name}</Link>
                      <span className="block text-xs text-ink-muted">{[v.variant_title, v.sku, v.barcode].filter(Boolean).join(" · ")}</span>
                    </td>
                    {locs.map((l) => {
                      const c = cells.get(l.id);
                      return (
                        <td key={l.id} className="py-3 pr-4 tabular-nums">
                          {c?.on_hand ?? 0}
                          {c && c.reserved > 0 && <span className="block text-xs text-ink-muted">{c.reserved} reservadas</span>}
                        </td>
                      );
                    })}
                    <td className={`py-3 tabular-nums ${lowStock ? "font-semibold text-status-warn" : ""}`}>
                      {v.total_available}
                      {lowStock && <span className="block text-xs font-normal">{v.total_available <= 0 ? "agotado" : `mínimo ${v.min_stock}`}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-xs text-ink-muted">Para registrar ingresos o ajustes, abre el producto. Cada cambio queda en Movimientos.</p>
      {me.permissions.includes("inventory.transfer") && (locations?.length ?? 0) > 1 && (
        <section className="mt-12 border-t border-beige pt-8">
          <h2 className="mb-4 font-display text-2xl">Transferir entre ubicaciones</h2>
          <TransferForm locations={locations ?? []} />
        </section>
      )}
    </AdminShell>
  );
}

export default function InventoryPage(props: PageProps<"/admin/inventario">) {
  return <Suspense fallback={<div className="flex-1" />}><Stock searchParams={props.searchParams} /></Suspense>;
}
