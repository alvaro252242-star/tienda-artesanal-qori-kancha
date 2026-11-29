import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { supabaseUrl } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { AdminShell } from "@/modules/admin/shell";
import { unschedule } from "@/modules/cms/actions";
import { BLOCKS, type BlockKey, DEFAULTS, parseBlock } from "@/modules/cms/blocks";
import { BlockEditor, PublishForm } from "@/modules/cms/editor";

export const metadata: Metadata = { title: "Editar contenido", robots: { index: false } };

type Version = { id: string; status: "draft" | "published"; publish_at: string | null; created_at: string; note: string | null; content: unknown };

async function Editor({ params, searchParams }: PageProps<"/admin/contenido/[bloque]">) {
  const { bloque } = await params;
  const sp = await searchParams;
  if (!(bloque in BLOCKS)) notFound();
  const key = bloque as BlockKey;
  const me = await requireStaff(`/admin/contenido/${key}`);
  const canEdit = me.permissions.includes("cms.edit");
  const canPublish = me.permissions.includes("cms.publish");
  if (!canEdit && !canPublish) forbidden();
  const supabase = await createClient();
  const { data } = await supabase.from("cms_versions").select("id, status, publish_at, created_at, note, content")
    .eq("block_key", key).order("created_at", { ascending: false }).limit(50);
  const versions = (data ?? []) as Version[];
  const now = new Date().toISOString();
  const live = versions.filter((v) => v.status === "published" && v.publish_at && v.publish_at <= now)
    .sort((a, b) => (b.publish_at ?? "").localeCompare(a.publish_at ?? ""))[0];
  const selectedId = typeof sp.version === "string" ? sp.version : null;
  const selected = versions.find((v) => v.id === selectedId) ?? null;
  const base = selected ?? versions[0] ?? null;
  const initial = base ? parseBlock(key, base.content) : DEFAULTS[key];
  const stateOf = (v: Version) =>
    v.status === "draft" ? "Borrador" : v.id === live?.id ? "En la web" : v.publish_at! > now ? `Programada: ${formatDate(v.publish_at!)}` : "Publicada antes";

  return (
    <AdminShell me={me}>
      <Link href="/admin/contenido" className="text-sm text-brown">← Contenido</Link>
      <h1 className="mt-4 font-display text-4xl font-medium">{BLOCKS[key].label}</h1>
      <p className="mt-2 text-ink-muted">{BLOCKS[key].hint}</p>
      {sp.guardado === "1" && <p className="mt-6 border-l-2 border-status-ok bg-cream px-4 py-3 text-sm">Borrador guardado. Revísalo en la vista previa y publícalo cuando quieras.</p>}

      <div className="mt-10 grid gap-12 xl:grid-cols-[1fr_22rem]">
        <section>
          {canEdit ? (
            <BlockEditor key={base?.id ?? "nuevo"} blockKey={key} initial={initial as Record<string, unknown>} cmsBase={`${supabaseUrl}/storage/v1/object/public/cms`} />
          ) : <p className="text-sm text-ink-muted">Puedes publicar borradores, pero no editarlos.</p>}
        </section>

        <aside className="space-y-10">
          {selected?.status === "draft" && (
            <section>
              <h2 className="eyebrow">Este borrador</h2>
              <Link href={`/admin/contenido/vista-previa/${selected.id}`} target="_blank" className="mt-3 inline-block text-sm text-brown underline underline-offset-4">Ver vista previa ↗</Link>
              <div className="mt-4"><PublishForm id={selected.id} blockKey={key} canPublish={canPublish} /></div>
            </section>
          )}
          <section>
            <h2 className="eyebrow">Historial</h2>
            {versions.length === 0 && <p className="mt-3 text-sm text-ink-muted">Aún no hay versiones: la web muestra el texto original.</p>}
            <ul className="mt-3 divide-y divide-beige border-y border-beige text-sm">
              {versions.map((v) => (
                <li key={v.id} className={`py-3 ${v.id === selected?.id ? "font-medium" : ""}`}>
                  <Link href={`/admin/contenido/${key}?version=${v.id}`} className="hover:text-brown">
                    {formatDate(v.created_at)}{v.note ? ` · ${v.note}` : ""}
                  </Link>
                  <span className={`block text-xs ${v.id === live?.id ? "text-status-ok" : "text-ink-muted"}`}>{stateOf(v)}</span>
                  {v.status === "published" && v.publish_at! > now && canPublish && (
                    <form action={unschedule}>
                      <input type="hidden" name="id" value={v.id} />
                      <input type="hidden" name="key" value={key} />
                      <button className="text-xs text-status-error">Cancelar programación</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-muted">Para volver a una versión anterior, ábrela, guárdala como borrador y publícala.</p>
          </section>
        </aside>
      </div>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/contenido/[bloque]">) {
  return <Suspense fallback={<div className="flex-1" />}><Editor {...props} /></Suspense>;
}
