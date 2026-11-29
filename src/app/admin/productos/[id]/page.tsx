import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { catalogImageUrl } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { setProductStatus, updateImage } from "@/modules/admin/products/actions";
import { type AttributeDef, AttributesForm, ImageUploader, StockForm, VariantForm } from "@/modules/admin/products/editors";
import { ProductForm } from "@/modules/admin/products/product-form";
import { getCategoryOptions, getLocations } from "@/modules/admin/products/queries";
import { AdminShell } from "@/modules/admin/shell";
import { integrations } from "@/lib/env";
import { clearSpin } from "@/modules/admin/photos/actions";
import { type AiJob, AiJobsPanel, type OriginalPhoto, OriginalsPanel, OriginalUploader, SpinUploader } from "@/modules/admin/photos/studio";

export const metadata: Metadata = { title: "Editar producto", robots: { index: false } };

const STATUS = { draft: "Borrador", in_review: "En revisión", published: "Publicado", archived: "Archivado" } as const;
const MOVE = {
  purchase: "Ingreso", production_in: "Producción", sale_online: "Venta online", sale_pos: "Venta tienda", return: "Devolución",
  adjustment: "Ajuste", transfer_out: "Transferencia (salida)", transfer_in: "Transferencia (entrada)", count_correction: "Conteo",
} as const;

async function Editor({ params, searchParams }: PageProps<"/admin/productos/[id]">) {
  const { id } = await params;
  const me = await requirePermission("catalog.manage", `/admin/productos/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("products")
    .select(`*, variants:product_variants(id, title, sku, price_cents, compare_at_cents, option_values, weight_g, min_stock, is_active, is_default, created_at,
      cost:product_variant_costs(cost_cents), inventory(location_id, on_hand, reserved)),
      images:product_images(id, storage_bucket, storage_path, alt, kind, position, approved_at, is_ai_generated, created_at),
      attributes:product_attribute_values(attribute_id, value_text, value_number, value_bool, value_json)`)
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();

  const [categories, locations, defsRes, movesRes, jobsRes] = await Promise.all([
    getCategoryOptions(),
    getLocations(),
    supabase.rpc("category_attribute_tree", { p_category: p.category_id }),
    supabase.from("inventory_movements").select("quantity, type, reason, created_at, variant_id")
      .in("variant_id", (p.variants ?? []).map((v: { id: string }) => v.id).concat("00000000-0000-0000-0000-000000000000"))
      .order("created_at", { ascending: false }).limit(15),
    supabase.from("ai_image_jobs").select("id, source_image_id, operation, instructions, status, error, result_path, created_at")
      .eq("product_id", id).order("created_at", { ascending: false }).limit(30),
  ]);

  type V = {
    id: string; title: string | null; sku: string; price_cents: number; compare_at_cents: number | null;
    option_values: Record<string, string>; weight_g: number | null; min_stock: number; is_active: boolean; is_default: boolean;
    created_at: string; cost: { cost_cents: number } | { cost_cents: number }[] | null;
    inventory: { location_id: string; on_hand: number; reserved: number }[];
  };
  const variants = ((p.variants ?? []) as V[]).sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.created_at.localeCompare(b.created_at));
  type Img = { id: string; storage_bucket: string; storage_path: string; alt: string | null; kind: string; position: number; approved_at: string | null; is_ai_generated: boolean; created_at: string };
  const allImages = (p.images ?? []) as Img[];
  const images = allImages.filter((i) => i.kind === "catalog").sort((a, b) => a.position - b.position);
  const spinCount = allImages.filter((i) => i.kind === "angle_360").length;
  const originalsRaw = allImages.filter((i) => i.kind === "original").sort((a, b) => b.created_at.localeCompare(a.created_at));
  const jobsRaw = jobsRes.data ?? [];
  // Originales y propuestas viven en buckets privados: se muestran con enlaces firmados de 1 hora.
  const signed = async (bucket: string, paths: string[]) => {
    if (paths.length === 0) return new Map<string, string>();
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    return new Map((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as const] : [])));
  };
  const [origUrls, resultUrls, origMeta] = await Promise.all([
    signed("originals", originalsRaw.map((o) => o.storage_path)),
    signed("processed", jobsRaw.filter((j) => j.status === "ready" && j.result_path).map((j) => j.result_path as string)),
    originalsRaw.length
      ? supabase.storage.from("originals").list(`products/${id}`, { limit: 200 }).then((r) => r.data ?? [])
      : Promise.resolve([]),
  ]);
  const sizeOf = (path: string) => {
    const f = origMeta.find((m) => `products/${id}/${m.name}` === path);
    const bytes = (f?.metadata as { size?: number } | null)?.size;
    return typeof bytes === "number" ? bytes / 1024 / 1024 : null;
  };
  const originals: OriginalPhoto[] = originalsRaw.map((o) => ({ id: o.id, url: origUrls.get(o.storage_path) ?? null, sizeMb: sizeOf(o.storage_path), createdAt: o.created_at }));
  const jobs: AiJob[] = jobsRaw.map((j) => {
    const src = originalsRaw.find((o) => o.id === j.source_image_id);
    return {
      id: j.id, sourceId: j.source_image_id, operation: j.operation, instructions: j.instructions, status: j.status, error: j.error,
      resultUrl: j.result_path ? resultUrls.get(j.result_path) ?? null : null, sourceUrl: src ? origUrls.get(src.storage_path) ?? null : null,
      createdAt: j.created_at,
    };
  });
  type Def = { attribute_id: string; key: string; label: string; type: string; unit: string | null; options: string[]; scope: string; is_required: boolean };
  const values = (p.attributes ?? []) as { attribute_id: string; value_text: string | null; value_number: number | null; value_bool: boolean | null; value_json: unknown }[];
  const attributes: AttributeDef[] = ((defsRes.data ?? []) as Def[]).filter((d) => d.scope === "product").map((d) => {
    const v = values.find((x) => x.attribute_id === d.attribute_id);
    return {
      key: d.key, label: d.label, type: d.type, unit: d.unit, options: d.options ?? [], isRequired: d.is_required,
      value: !v ? null : d.type === "multiselect" ? (v.value_json as string[]) : v.value_number != null ? String(v.value_number)
        : v.value_bool != null ? String(v.value_bool) : v.value_text,
    };
  });
  const tracked = p.product_type === "stock" || p.product_type === "unique";
  const label = (v: V) => v.title || Object.values(v.option_values ?? {}).join(" · ") || v.sku;
  const canPublish = variants.some((v) => v.is_active);
  const status = p.status as keyof typeof STATUS;

  return (
    <AdminShell me={me}>
      <Link href="/admin/productos" className="text-sm text-brown">← Productos</Link>
      <div className="mt-4 mb-10 flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className={`eyebrow ${status === "published" ? "text-status-ok" : ""}`}>{STATUS[status]}</p>
          <h1 className="mt-2 font-display text-4xl font-medium">{p.name}</h1>
          {status === "published" && (
            <Link href={`/productos/${p.slug}`} target="_blank" className="text-sm text-brown underline underline-offset-4">Ver en la tienda ↗</Link>
          )}
        </div>
        <form action={setProductStatus} className="flex flex-wrap gap-3">
          <input type="hidden" name="id" value={p.id} />
          {status !== "published" && (
            <button name="status" value="published" disabled={!canPublish} className={buttonClasses("primary")}>Publicar</button>
          )}
          {status === "published" && <button name="status" value="draft" className={buttonClasses("secondary")}>Despublicar</button>}
          {status !== "archived" && <button name="status" value="archived" className={buttonClasses("ghost")}>Archivar</button>}
          {status === "archived" && <button name="status" value="draft" className={buttonClasses("secondary")}>Restaurar</button>}
        </form>
      </div>
      {sp.creado === "1" && (
        <p className="mb-8 border-l-2 border-status-ok bg-cream px-4 py-3 text-sm">
          Borrador creado. Ahora sube fotos{tracked ? ", registra el stock" : ""} y pulsa “Publicar”.
        </p>
      )}
      {status !== "published" && images.length === 0 && (
        <p className="mb-8 border-l-2 border-status-warn bg-cream px-4 py-3 text-sm">Este producto aún no tiene fotos: puedes publicarlo, pero se verá con un ícono.</p>
      )}

      <div className="grid gap-16 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-16">
          <section>
            <h2 className="font-display text-3xl">Fotos</h2>
            <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {images.map((img, i) => (
                <li key={img.id} className="space-y-2">
                  <div className="relative aspect-square overflow-hidden bg-cream">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={catalogImageUrl(img.storage_path) ?? ""} alt={img.alt ?? ""} className="size-full object-cover" />
                    {i === 0 && <span className="absolute top-2 left-2 bg-warm-white/90 px-2 py-0.5 text-[0.65rem] uppercase">Portada</span>}
                    {img.is_ai_generated && <span className="absolute right-2 bottom-2 bg-warm-white/90 px-2 py-0.5 text-[0.65rem]">IA</span>}
                  </div>
                  <form action={updateImage} className="flex gap-2 text-xs">
                    <input type="hidden" name="id" value={img.id} />
                    <input type="hidden" name="productId" value={p.id} />
                    {i > 0 && <button name="op" value="up" className="text-brown" aria-label="Mover antes">←</button>}
                    {i < images.length - 1 && <button name="op" value="down" className="text-brown" aria-label="Mover después">→</button>}
                    <button name="op" value="delete" className="ml-auto text-status-error">Quitar</button>
                  </form>
                  <form action={updateImage} className="flex gap-1">
                    <input type="hidden" name="id" value={img.id} />
                    <input type="hidden" name="productId" value={p.id} />
                    <input name="alt" defaultValue={img.alt ?? ""} placeholder="Descripción" aria-label="Descripción de la foto" className="h-8 w-full border border-beige bg-warm-white px-2 text-xs" />
                    <button name="op" value="alt" className="text-xs text-brown">OK</button>
                  </form>
                </li>
              ))}
            </ul>
            <div className="mt-6"><ImageUploader productId={p.id} productName={p.name} /></div>
          </section>

          <section>
            <h2 className="font-display text-3xl">Originales y editor IA</h2>
            <p className="mt-2 text-sm text-ink-muted">
              Los originales nunca se tocan. Puedes pasarlos tal cual a la tienda o pedir a la IA una propuesta; ninguna propuesta se publica sin tu aprobación.
            </p>
            <div className="mt-6 space-y-8">
              <OriginalsPanel originals={originals} canManage={me.permissions.includes("catalog.manage")}
                canAi={me.permissions.includes("ai_images.use")} aiEnabled={integrations.aiImages} />
              <AiJobsPanel jobs={jobs} canManage={me.permissions.includes("catalog.manage")} productName={p.name} />
              {me.permissions.includes("catalog.upload") && <OriginalUploader productId={p.id} />}
            </div>
          </section>

          <section>
            <h2 className="font-display text-3xl">Vista 360</h2>
            <p className="mt-2 text-sm text-ink-muted">
              {spinCount > 0 ? `${spinCount} fotos cargadas. La ficha muestra el visor para girar la pieza.` : "Aún no hay vista 360 para este producto."}
            </p>
            <div className="mt-6 flex flex-wrap items-start gap-6">
              <SpinUploader productId={p.id} current={spinCount} />
              {spinCount > 0 && (
                <form action={clearSpin}>
                  <input type="hidden" name="productId" value={p.id} />
                  <button className="h-11 text-sm text-status-error">Quitar vista 360</button>
                </form>
              )}
            </div>
          </section>

          <section>
            <h2 className="font-display text-3xl">Opciones y precios</h2>
            <p className="mt-2 text-sm text-ink-muted">Cada opción (tamaño, color…) tiene su propio SKU, precio y stock. El costo solo lo ves tú.</p>
            <div className="mt-6 space-y-4">
              {variants.map((v) => {
                const cost = Array.isArray(v.cost) ? v.cost[0] : v.cost;
                return (
                  <VariantForm key={v.id} productId={p.id} variant={{
                    id: v.id, title: v.title, sku: v.sku, priceCents: Number(v.price_cents),
                    compareAtCents: v.compare_at_cents == null ? null : Number(v.compare_at_cents),
                    costCents: cost ? Number(cost.cost_cents) : null, options: v.option_values ?? {}, weightG: v.weight_g,
                    minStock: v.min_stock, isActive: v.is_active, isDefault: v.is_default,
                  }} />
                );
              })}
              <details>
                <summary className="cursor-pointer text-sm text-brown">+ Agregar otra opción</summary>
                <div className="mt-4"><VariantForm productId={p.id} /></div>
              </details>
            </div>
          </section>

          {tracked && (
            <section>
              <h2 className="font-display text-3xl">Stock</h2>
              <table className="mt-6 w-full text-sm">
                <thead className="text-left text-ink-muted">
                  <tr><th className="py-2 font-normal">Opción</th>{locations.map((l) => <th key={l.id} className="py-2 font-normal">{l.name}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-beige border-y border-beige">
                  {variants.filter((v) => v.is_active).map((v) => (
                    <tr key={v.id}>
                      <td className="py-2">{label(v)}</td>
                      {locations.map((l) => {
                        const inv = v.inventory?.find((x) => x.location_id === l.id);
                        return (
                          <td key={l.id} className="py-2">
                            {inv ? inv.on_hand : 0}
                            {inv && inv.reserved > 0 && <span className="text-ink-muted"> ({inv.reserved} reservadas)</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-6">
                <StockForm productId={p.id} locations={locations}
                  variants={variants.filter((v) => v.is_active).map((v) => ({ id: v.id, label: label(v) }))} />
              </div>
              {(movesRes.data?.length ?? 0) > 0 && (
                <details className="mt-6">
                  <summary className="cursor-pointer text-sm text-brown">Últimos movimientos</summary>
                  <ul className="mt-3 space-y-1 text-sm">
                    {movesRes.data!.map((m, i) => (
                      <li key={i}>
                        {formatDate(m.created_at)} · {MOVE[m.type as keyof typeof MOVE] ?? m.type} ·{" "}
                        <strong>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</strong> · {m.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          {attributes.length > 0 && (
            <section>
              <h2 className="font-display text-3xl">Características</h2>
              <p className="mt-2 text-sm text-ink-muted">Se muestran en la ficha y sirven como filtros en la tienda.</p>
              <div className="mt-6"><AttributesForm productId={p.id} attributes={attributes} /></div>
            </section>
          )}
        </div>

        <section>
          <h2 className="font-display text-3xl">Datos del producto</h2>
          <div className="mt-6">
            <ProductForm categories={categories} values={{
              id: p.id, name: p.name, slug: p.slug, categoryId: p.category_id, productType: p.product_type,
              description: p.description, materials: p.materials, origin: p.origin, careInstructions: p.care_instructions,
              productionDays: p.production_days, minOrderQty: p.min_order_qty, isCustomizable: p.is_customizable,
              featured: p.featured, isListed: p.is_listed, isNewUntil: p.is_new_until, seoTitle: p.seo_title, seoDescription: p.seo_description,
            }} />
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/productos/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Editor {...props} /></Suspense>;
}
