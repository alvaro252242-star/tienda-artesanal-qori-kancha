import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { StartCountForm } from "@/modules/admin/inventory/forms";
import { COUNT_STATUS } from "@/modules/admin/inventory/labels";
import { InventoryTabs } from "@/modules/admin/inventory/tabs";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Conteos físicos", robots: { index: false } };

async function Counts() {
  const me = await requireUser("/admin/inventario/conteos");
  if (!me.permissions.some((p) => p === "inventory.count" || p === "inventory.adjust")) forbidden();
  const supabase = await createClient();
  const [{ data, error }, { data: locations }] = await Promise.all([
    supabase.from("inventory_counts").select("id, number, status, note, created_at, closed_at, location:inventory_locations(name), lines:inventory_count_lines(count)")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("inventory_locations").select("id, name").eq("is_active", true).order("created_at"),
  ]);
  if (error) console.error("[admin] conteos:", error.message);
  type Row = { id: string; number: number; status: string; note: string | null; created_at: string; closed_at: string | null;
    location: { name: string } | null; lines: { count: number }[] };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <AdminShell me={me}>
      <AdminTitle title="Inventario" subtitle="Cuenta lo que hay físicamente y corrige el sistema en un paso" />
      <InventoryTabs me={me} current="/admin/inventario/conteos" />
      {me.permissions.includes("inventory.count") && (
        <section className="reveal mb-10 border border-beige bg-cream p-6">
          <h2 className="mb-4 font-display text-2xl">Nuevo conteo</h2>
          <StartCountForm locations={locations ?? []} />
        </section>
      )}
      {error && <p className="text-status-error">No se pudieron cargar los conteos. Si acabas de actualizar, falta aplicar la migración de inventario.</p>}
      {!error && rows.length === 0 && <p className="text-ink-muted">Aún no hay conteos.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/admin/inventario/conteos/${c.id}`} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-4 transition-colors hover:bg-cream">
              <span>
                <span className="font-medium">Conteo #{c.number} · {c.location?.name}</span>
                <span className="block text-sm text-ink-muted">
                  {formatDate(c.created_at)} · {c.lines[0]?.count ?? 0} productos contados{c.note ? ` · ${c.note}` : ""}
                </span>
              </span>
              <span className={`self-center text-xs tracking-[0.14em] uppercase ${c.status === "open" ? "text-brown" : "text-ink-muted"}`}>{COUNT_STATUS[c.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

export default function CountsPage() {
  return <Suspense fallback={<div className="flex-1" />}><Counts /></Suspense>;
}
