import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { archiveCategory } from "@/modules/admin/categories/actions";
import { type CategoryRow, CategoryForm } from "@/modules/admin/categories/form";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Categorías", robots: { index: false } };

async function Categories() {
  const me = await requirePermission("catalog.manage", "/admin/categorias");
  const supabase = await createClient();
  const { data } = await supabase.from("categories")
    .select("id, name, slug, parent_id, description, icon, position, is_visible, accepts_custom_requests, hs_code, archived_at, products(count)")
    .order("position").order("name");
  const rows = data ?? [];
  const toRow = (c: (typeof rows)[number]): CategoryRow => ({
    id: c.id, name: c.name, slug: c.slug, parentId: c.parent_id, description: c.description, icon: c.icon,
    position: c.position, isVisible: c.is_visible, acceptsCustom: c.accepts_custom_requests, hsCode: c.hs_code,
  });
  const active = rows.filter((r) => !r.archived_at);
  const parents: { id: string; label: string }[] = [];
  const walk = (pid: string | null, prefix: string) => {
    for (const c of active.filter((r) => r.parent_id === pid)) { parents.push({ id: c.id, label: prefix + c.name }); walk(c.id, `${prefix}${c.name} › `); }
  };
  walk(null, "");
  const count = (c: (typeof rows)[number]) => (c.products as unknown as { count: number }[])?.[0]?.count ?? 0;

  const Node = ({ c, depth }: { c: (typeof rows)[number]; depth: number }) => (
    <li className={depth ? "ml-4 border-l border-beige pl-4 sm:ml-8" : ""}>
      <details className="group py-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
          <span>
            <span className={depth ? "" : "font-display text-2xl"}>{c.name}</span>
            {!c.is_visible && <span className="ml-2 text-xs text-ink-muted uppercase">oculta</span>}
            <span className="ml-2 text-xs text-ink-muted">{count(c)} productos</span>
          </span>
          <span className="text-sm text-brown group-open:hidden">Editar</span>
        </summary>
        <div className="mt-4 space-y-4 bg-cream p-4">
          <CategoryForm c={toRow(c)} parents={parents} />
          <form action={archiveCategory}>
            <input type="hidden" name="id" value={c.id} />
            <button className="text-sm text-status-error" disabled={count(c) > 0}
              title={count(c) > 0 ? "Mueve o archiva sus productos primero" : undefined}>Archivar categoría</button>
          </form>
        </div>
      </details>
      <ul>{active.filter((r) => r.parent_id === c.id).map((s) => <Node key={s.id} c={s} depth={depth + 1} />)}</ul>
    </li>
  );

  return (
    <AdminShell me={me}>
      <AdminTitle title="Categorías" subtitle="Ilimitadas, con subcategorías. Los cambios se ven en la tienda en pocos minutos." />
      <details className="mb-10 border border-wood p-5">
        <summary className="cursor-pointer font-medium text-brown">+ Nueva categoría o subcategoría</summary>
        <div className="mt-4"><CategoryForm parents={parents} /></div>
      </details>
      <ul className="divide-y divide-beige border-y border-beige">
        {active.filter((r) => !r.parent_id).map((c) => <Node key={c.id} c={c} depth={0} />)}
      </ul>
      {rows.some((r) => r.archived_at) && (
        <section className="mt-12">
          <h2 className="eyebrow">Archivadas</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {rows.filter((r) => r.archived_at).map((c) => (
              <li key={c.id} className="flex items-center gap-4">{c.name}
                <form action={archiveCategory}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="restore" value="1" />
                  <button className="text-brown">Restaurar</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Categories /></Suspense>;
}
