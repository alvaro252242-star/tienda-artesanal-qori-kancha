import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelShell } from "@/components/layout/panel-shell";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Panel de trabajo", robots: { index: false } };

async function Work() {
  const me = await requireStaff("/trabajo");
  const supabase = await createClient();
  const { data: perms } = await supabase
    .from("permissions")
    .select("key, description, module")
    .in("key", me.permissions)
    .order("module");
  return (
    <PanelShell area="Panel de trabajo" userName={me.fullName ?? me.email ?? ""}
      nav={me.isOwner ? [{ href: "/admin", label: "Panel del dueño" }] : []}>
      <h1 className="font-display text-4xl font-medium">Panel de trabajo</h1>
      <p className="mt-2 text-ink-muted">Las herramientas de trabajo llegan en la Fase 6. Estos son tus permisos actuales:</p>
      <ul className="mt-8 max-w-3xl">
        {(perms ?? []).map((p) => (
          <li key={p.key} className="flex justify-between gap-4 border-b border-beige py-3 text-sm">
            <span>{p.description}</span>
            <code className="text-ink-muted">{p.key}</code>
          </li>
        ))}
      </ul>
    </PanelShell>
  );
}

export default function WorkPage() {
  return <Suspense fallback={<div className="flex-1" />}><Work /></Suspense>;
}
