import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, navFor } from "@/modules/admin/shell";
import { PERMISSION_MODULES } from "@/modules/admin/staff/labels";

export const metadata: Metadata = { title: "Panel de trabajo", robots: { index: false } };

async function Work() {
  const me = await requireStaff("/trabajo");
  const supabase = await createClient();
  const { data: perms } = await supabase
    .from("permissions")
    .select("key, description, module")
    .in("key", me.permissions.length ? me.permissions : ["-"])
    .order("id");
  const tools = navFor(me).filter((n) => n.hint);
  const first = (me.fullName ?? "").split(" ")[0];
  const moduleLabel = (m: string) => PERMISSION_MODULES.find((x) => x.key === m)?.label ?? m;

  return (
    <AdminShell me={me}>
      <h1 className="font-display text-4xl font-medium">{first ? `Hola, ${first}` : "Panel de trabajo"}</h1>
      <p className="mt-2 text-ink-muted">Estas son las herramientas que tienes habilitadas.</p>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t, i) => (
          <li key={t.href} className="reveal" style={{ animationDelay: `${i * 60}ms` }}>
            <Link href={t.href} className="group block h-full border border-beige p-6 transition-all duration-300 hover:-translate-y-0.5 hover:border-wood hover:bg-cream">
              <span className="flex items-center justify-between font-display text-2xl">
                {t.label}
                <span aria-hidden className="text-base text-brown transition-transform duration-300 group-hover:translate-x-1">→</span>
              </span>
              <span className="mt-2 block text-sm text-ink-muted">{t.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
      {tools.length === 0 && <p className="mt-6 text-ink-muted">Aún no tienes herramientas habilitadas. Pídele al dueño que te asigne permisos.</p>}
      <details className="mt-14 max-w-3xl border-t border-beige pt-6">
        <summary className="cursor-pointer text-sm text-brown">Ver mis permisos ({(perms ?? []).length})</summary>
        <ul className="mt-4">
          {(perms ?? []).map((p) => (
            <li key={p.key} className="flex justify-between gap-4 border-b border-beige py-3 text-sm">
              <span>{p.description}</span>
              <span className="text-ink-muted">{moduleLabel(p.module)}</span>
            </li>
          ))}
        </ul>
      </details>
    </AdminShell>
  );
}

export default function WorkPage() {
  return <Suspense fallback={<div className="flex-1" />}><Work /></Suspense>;
}
