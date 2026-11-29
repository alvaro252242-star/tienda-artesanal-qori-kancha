import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDay } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell } from "@/modules/admin/shell";
import { ActiveToggle, PermissionsForm, StaffInfoForm } from "@/modules/admin/staff/forms";
import type { Permission, StaffRow } from "@/modules/admin/staff/labels";

export const metadata: Metadata = { title: "Trabajador", robots: { index: false } };

async function Member({ params, searchParams }: { params: PageProps<"/admin/equipo/[id]">["params"]; searchParams: PageProps<"/admin/equipo/[id]">["searchParams"] }) {
  const { id } = await params;
  const sp = await searchParams;
  const me = await requirePermission("users.manage", `/admin/equipo/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: staff }, { data: perms }] = await Promise.all([
    supabase.rpc("staff_directory"),
    supabase.from("permissions").select("key, module, description, sensitive").order("id"),
  ]);
  const e = ((staff ?? []) as StaffRow[]).find((r) => r.employee_id === id);
  if (!e) notFound();
  const self = e.profile_id === me.userId;
  const locked = e.is_owner
    ? "El dueño tiene todos los permisos siempre; no hace falta marcarlos."
    : self && !me.isOwner ? "No puedes cambiar tus propios permisos. Pídeselo al dueño." : undefined;

  return (
    <AdminShell me={me}>
      <Link href="/admin/equipo" className="text-sm text-brown hover:underline">← Equipo</Link>
      {sp.nuevo === "1" && (
        <p role="status" className="reveal mt-6 border-l-2 border-status-ok bg-cream px-4 py-3 text-sm">
          Listo, ya es parte del equipo. Marca abajo lo que podrá hacer y guarda.
        </p>
      )}
      <div className="mt-6 mb-10">
        <h1 className="font-display text-4xl font-medium">{e.full_name || e.email}</h1>
        <p className="mt-2 text-ink-muted">
          {[e.job_title, e.email, e.hired_at ? `desde ${formatDay(e.hired_at)}` : null].filter(Boolean).join(" · ")}
          {!e.active && <span className="ml-2 text-xs tracking-[0.14em] uppercase">· sin acceso</span>}
        </p>
      </div>
      <div className="grid gap-12 lg:grid-cols-[1fr_18rem]">
        <section>
          <h2 className="mb-1 font-display text-2xl">Permisos</h2>
          <p className="mb-6 text-sm text-ink-muted">
            Ver productos, existencias y pedidos viene incluido. Lo marcado como sensible (finanzas, equipo, configuración, reportes) solo lo puede dar el dueño.
          </p>
          <PermissionsForm employeeId={e.employee_id} permissions={(perms ?? []) as Permission[]} granted={e.permissions}
            canSensitive={me.isOwner} locked={locked} />
        </section>
        {!e.is_owner && !(self && !me.isOwner) && (
          <aside className="space-y-10">
            <section>
              <h2 className="mb-4 font-display text-xl">Datos</h2>
              <StaffInfoForm e={e} />
            </section>
            <section>
              <h2 className="mb-4 font-display text-xl">Acceso</h2>
              <ActiveToggle employeeId={e.employee_id} active={e.active} />
            </section>
          </aside>
        )}
      </div>
    </AdminShell>
  );
}

export default function MemberPage(props: PageProps<"/admin/equipo/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Member {...props} /></Suspense>;
}
