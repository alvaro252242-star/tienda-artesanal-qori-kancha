import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDay } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";
import { AddStaffForm } from "@/modules/admin/staff/forms";
import type { StaffRow } from "@/modules/admin/staff/labels";

export const metadata: Metadata = { title: "Equipo", robots: { index: false } };

async function Team() {
  const me = await requirePermission("users.manage", "/admin/equipo");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_directory");
  if (error) console.error("[admin] equipo:", error.message);
  const rows = (data ?? []) as StaffRow[];
  const active = rows.filter((r) => r.active && !r.is_owner).length;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Equipo" subtitle={`${active} trabajador${active === 1 ? "" : "es"} con acceso. Cada uno ve solo las herramientas que le marques.`} />
      <section className="reveal mb-12 border border-beige bg-cream p-6">
        <h2 className="font-display text-2xl">Agregar a alguien</h2>
        <p className="mt-1 mb-5 text-sm text-ink-muted">
          Primero la persona crea su cuenta en la tienda con su correo. Luego la agregas aquí y eliges sus permisos.
        </p>
        <AddStaffForm />
      </section>
      {error && <p className="text-status-error">No se pudo cargar el equipo. Si acabas de actualizar, falta aplicar la migración de trabajadores.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {rows.map((r) => (
          <li key={r.employee_id}>
            <Link href={`/admin/equipo/${r.employee_id}`}
              className={`grid grid-cols-[1fr_auto] items-center gap-4 px-2 py-4 transition-colors hover:bg-cream ${r.active ? "" : "opacity-60"}`}>
              <span className="min-w-0">
                <span className="font-medium">{r.full_name || r.email}</span>
                {r.is_owner && <span className="ml-2 text-xs tracking-[0.14em] text-brown uppercase">Dueño</span>}
                {!r.active && <span className="ml-2 text-xs tracking-[0.14em] text-ink-muted uppercase">Sin acceso</span>}
                <span className="block truncate text-sm text-ink-muted">
                  {[r.job_title, r.email, r.hired_at ? `desde ${formatDay(r.hired_at)}` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="text-right text-sm text-ink-muted">
                {r.is_owner ? "Todos los permisos" : `${r.permissions.length} permiso${r.permissions.length === 1 ? "" : "s"} propio${r.permissions.length === 1 ? "" : "s"}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

export default function TeamPage() {
  return <Suspense fallback={<div className="flex-1" />}><Team /></Suspense>;
}
