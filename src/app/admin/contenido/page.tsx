import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";
import { BLOCK_KEYS, BLOCKS } from "@/modules/cms/blocks";

export const metadata: Metadata = { title: "Contenido de la web", robots: { index: false } };

async function ContentList() {
  const me = await requireStaff("/admin/contenido");
  if (!me.permissions.includes("cms.edit") && !me.permissions.includes("cms.publish")) forbidden();
  const supabase = await createClient();
  const { data } = await supabase.from("cms_versions").select("id, block_key, status, publish_at, created_at")
    .order("created_at", { ascending: false }).limit(500);
  const rows = data ?? [];
  const now = new Date().toISOString();
  return (
    <AdminShell me={me}>
      <AdminTitle title="Contenido de la web" subtitle="Textos e imagen de la portada y la barra de anuncios. Cada cambio queda como versión: nada se pierde." />
      <ul className="grid gap-4 md:grid-cols-2">
        {BLOCK_KEYS.map((k) => {
          const mine = rows.filter((r) => r.block_key === k);
          const live = mine.filter((r) => r.status === "published" && r.publish_at && r.publish_at <= now)
            .sort((a, b) => (b.publish_at ?? "").localeCompare(a.publish_at ?? ""))[0];
          const scheduled = mine.filter((r) => r.status === "published" && r.publish_at && r.publish_at > now);
          const drafts = mine.filter((r) => r.status === "draft").length;
          return (
            <li key={k}>
              <Link href={`/admin/contenido/${k}`} className="reveal block border border-beige p-6 transition-colors hover:border-wood">
                <h2 className="font-display text-2xl">{BLOCKS[k].label}</h2>
                <p className="mt-1 text-sm text-ink-muted">{BLOCKS[k].hint}</p>
                <p className="mt-4 text-sm">
                  {live ? `En la web desde ${formatDate(live.publish_at!)}` : "Texto original (sin cambios publicados)"}
                  {scheduled.length > 0 && <span className="block text-brown">{scheduled.length} publicación(es) programada(s)</span>}
                  {drafts > 0 && <span className="block text-ink-muted">{drafts} borrador(es)</span>}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><ContentList /></Suspense>;
}
