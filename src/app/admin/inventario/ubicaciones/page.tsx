import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { LocationForm } from "@/modules/admin/inventory/forms";
import { InventoryTabs } from "@/modules/admin/inventory/tabs";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Ubicaciones", robots: { index: false } };

async function Locations() {
  const me = await requirePermission("settings.manage", "/admin/inventario/ubicaciones");
  const supabase = await createClient();
  const { data } = await supabase.from("inventory_locations").select("id, code, name, kind, sells_online, sells_pos, is_active").order("created_at");
  return (
    <AdminShell me={me}>
      <AdminTitle title="Inventario" subtitle="Tiendas, almacenes y talleres donde guardas mercadería" />
      <InventoryTabs me={me} current="/admin/inventario/ubicaciones" />
      <ul className="space-y-4">
        {(data ?? []).map((l) => (
          <li key={l.id} className={`border p-5 ${l.is_active ? "border-beige" : "border-beige opacity-60"}`}><LocationForm l={l} /></li>
        ))}
      </ul>
      <section className="mt-10 border border-wood bg-cream p-5">
        <h2 className="mb-4 font-display text-2xl">Nueva ubicación</h2>
        <LocationForm />
      </section>
    </AdminShell>
  );
}

export default function LocationsPage() {
  return <Suspense fallback={<div className="flex-1" />}><Locations /></Suspense>;
}
