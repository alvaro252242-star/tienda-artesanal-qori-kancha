import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { catalogImageUrl } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Productos", robots: { index: false } };

const STATUS = { draft: "Borrador", in_review: "En revisión", published: "Publicado", archived: "Archivado" } as const;

async function Products({ searchParams }: { searchParams: PageProps<"/admin/productos">["searchParams"] }) {
  const me = await requirePermission("catalog.view", "/admin/productos");
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" && sp.estado in STATUS ? sp.estado : null;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select("id, name, slug, status, product_type, updated_at, category:categories(name), variants:product_variants(price_cents, is_active, inventory(on_hand, reserved)), images:product_images(storage_path, kind, position)")
    .order("updated_at", { ascending: false })
    .limit(100);
  query = estado ? query.eq("status", estado) : query.neq("status", "archived").neq("product_type", "custom_special");
  if (q) query = query.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  const { data: products, error } = await query;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Productos" subtitle="Crea, edita, carga stock y publica"
        action={<Link href="/admin/productos/nuevo" className={buttonClasses("primary")}>Nuevo producto</Link>} />
      <form method="get" className="mb-8 flex flex-wrap gap-3">
        <input name="q" defaultValue={q} placeholder="Buscar por nombre" className="h-11 rounded-xs border border-beige bg-warm-white px-4" />
        <select name="estado" defaultValue={estado ?? ""} className="h-11 rounded-xs border border-beige bg-warm-white px-3">
          <option value="">Activos</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className={buttonClasses("secondary")}>Filtrar</button>
      </form>
      {error && <p className="text-status-error">No se pudo cargar la lista.</p>}
      {products?.length === 0 && <p className="text-ink-muted">No hay productos todavía. Crea el primero con “Nuevo producto”.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {(products ?? []).map((p) => {
          const variants = (p.variants ?? []).filter((v) => v.is_active);
          const price = variants.length ? Math.min(...variants.map((v) => Number(v.price_cents))) : null;
          const stock = variants.reduce((s, v) => s + (v.inventory ?? []).reduce((t, i) => t + i.on_hand - i.reserved, 0), 0);
          const cover = (p.images ?? []).filter((i) => i.kind === "catalog").sort((a, b) => a.position - b.position)[0];
          const url = catalogImageUrl(cover?.storage_path);
          const category = Array.isArray(p.category) ? p.category[0] : p.category;
          return (
            <li key={p.id}>
              <Link href={`/admin/productos/${p.id}`} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-4 py-3 hover:bg-cream">
                <span className="relative block size-14 overflow-hidden bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {url && <img src={url} alt="" className="size-full object-cover" />}
                </span>
                <span>
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-sm text-ink-muted">
                    {category?.name} · {p.product_type === "made_to_order" ? "a pedido" : `stock ${stock}`}
                    {price != null ? ` · ${formatMoney(price)}` : " · sin precio"}
                  </span>
                </span>
                <span className={`text-xs tracking-[0.12em] uppercase ${p.status === "published" ? "text-status-ok" : "text-ink-muted"}`}>
                  {STATUS[p.status as keyof typeof STATUS]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/productos">) {
  return <Suspense fallback={<div className="flex-1" />}><Products searchParams={props.searchParams} /></Suspense>;
}
