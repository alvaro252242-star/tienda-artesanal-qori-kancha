import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { catalogImageUrl, createPublicClient } from "@/lib/supabase/public";
import { type CraftIcon, initialCategories } from "./initial-categories";
import type { Category, CategoryFilter, ProductCard, ProductDetail, SortKey } from "./types";

const ICONS: CraftIcon[] = ["ceramic", "handbag", "backpack", "textile", "souvenir", "decor", "accessory", "custom"];
const toIcon = (v: string | null): CraftIcon => (ICONS.includes(v as CraftIcon) ? (v as CraftIcon) : "custom");

/** Árbol de categorías visibles. Sin base de datos configurada se usan las categorías iniciales. */
export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("categories");
  const supabase = createPublicClient();
  if (!supabase) return fallbackCategories();
  const { data, error } = await supabase
    .from("categories")
    .select("id, parent_id, slug, name, description, icon, accepts_custom_requests, position")
    .order("position")
    .order("name");
  if (error || !data) {
    console.error("[catálogo] categorías:", error?.message);
    return fallbackCategories();
  }
  const byId = new Map<string, Category>();
  for (const c of data) {
    byId.set(c.id, {
      id: c.id,
      parentId: c.parent_id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      icon: toIcon(c.icon),
      acceptsCustomRequests: c.accepts_custom_requests,
      children: [],
    });
  }
  const roots: Category[] = [];
  for (const c of byId.values()) {
    const parent = c.parentId ? byId.get(c.parentId) : undefined;
    if (parent) parent.children.push(c);
    else if (!c.parentId) roots.push(c);
  }
  return roots;
}

function fallbackCategories(): Category[] {
  return initialCategories.map((c) => ({
    id: c.slug,
    parentId: null,
    slug: c.slug,
    name: c.name,
    description: c.description,
    icon: c.icon,
    acceptsCustomRequests: c.acceptsCustomRequests,
    children: [],
  }));
}

/** Busca una categoría (o subcategoría) y devuelve también su ruta desde la raíz. */
export async function findCategory(slug: string) {
  const roots = await getCategories();
  const walk = (list: Category[], trail: Category[]): { category: Category; trail: Category[] } | null => {
    for (const c of list) {
      if (c.slug === slug) return { category: c, trail };
      const found = walk(c.children, [...trail, c]);
      if (found) return found;
    }
    return null;
  };
  return walk(roots, []);
}

export type SearchParams = {
  query?: string;
  category?: string;
  filters?: Record<string, string[]>;
  sort?: SortKey;
  page?: number;
};

export const PAGE_SIZE = 24;

export async function searchProducts(params: SearchParams): Promise<{ products: ProductCard[]; total: number }> {
  "use cache";
  cacheLife("minutes");
  cacheTag("products");
  const supabase = createPublicClient();
  if (!supabase) return { products: [], total: 0 };
  const page = Math.max(1, params.page ?? 1);
  const { data, error } = await supabase.rpc("search_products", {
    p_query: params.query || null,
    p_category: params.category || null,
    p_filters: params.filters ?? {},
    p_sort: params.sort ?? "relevance",
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error || !data) {
    console.error("[catálogo] búsqueda:", error?.message);
    return { products: [], total: 0 };
  }
  type Row = {
    id: string; slug: string; name: string; product_type: ProductCard["productType"];
    category_slug: string; category_name: string; price_cents: number; compare_at_cents: number | null;
    currency: string; has_price_range: boolean; image_path: string | null; image_alt: string;
    available: number | null; production_days: number | null; featured: boolean; is_new: boolean; total_count: number;
  };
  const rows = data as Row[];
  return {
    total: rows[0]?.total_count ?? 0,
    products: rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      productType: r.product_type,
      categorySlug: r.category_slug,
      categoryName: r.category_name,
      priceCents: Number(r.price_cents),
      compareAtCents: r.compare_at_cents == null ? null : Number(r.compare_at_cents),
      currency: r.currency,
      hasPriceRange: r.has_price_range,
      imageUrl: catalogImageUrl(r.image_path),
      imageAlt: r.image_alt,
      available: r.available,
      productionDays: r.production_days,
      featured: r.featured,
      isNew: r.is_new,
    })),
  };
}

export async function getCategoryFilters(slug: string): Promise<CategoryFilter[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("products");
  const supabase = createPublicClient();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("category_filters", { p_category: slug });
  if (error || !data) {
    console.error("[catálogo] filtros:", error?.message);
    return [];
  }
  return (data as { key: string; label: string; type: string; unit: string | null; options: CategoryFilter["options"] }[]).map(
    (f) => ({ key: f.key, label: f.label, type: f.type, unit: f.unit, options: f.options }),
  );
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("products", `product:${slug}`);
  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data: p, error } = await supabase
    .from("products")
    .select(
      `id, slug, name, description, product_type, min_order_qty, materials, care_instructions, origin, production_days,
       is_customizable, seo_title, seo_description,
       category:categories!inner(slug, name, accepts_custom_requests),
       artisan:artisans(name, community, story),
       variants:product_variants(id, sku, title, option_values, price_cents, compare_at_cents, currency, is_default, is_active),
       images:product_images(storage_path, alt, kind, position, is_ai_generated, approved_at),
       attributes:product_attribute_values(value_text, value_number, value_bool, value_json,
         definition:attribute_definitions(key, label, type, unit))`,
    )
    .eq("slug", slug)
    .eq("status", "published")
    .eq("is_listed", true)
    .neq("product_type", "custom_special")
    .maybeSingle();
  if (error) console.error("[catálogo] producto:", error.message);
  if (!p) return null;

  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const category = one(p.category as unknown as { slug: string; name: string; accepts_custom_requests: boolean });
  const artisan = one(p.artisan as unknown as { name: string; community: string | null; story: string | null } | null);
  type Attr = {
    value_text: string | null; value_number: number | null; value_bool: boolean | null; value_json: unknown;
    definition: { key: string; label: string; type: string; unit: string | null } | null;
  };

  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    productType: p.product_type,
    minOrderQty: p.min_order_qty,
    materials: p.materials ?? [],
    careInstructions: p.care_instructions,
    origin: p.origin,
    productionDays: p.production_days,
    isCustomizable: p.is_customizable,
    seoTitle: p.seo_title,
    seoDescription: p.seo_description,
    category: {
      slug: category?.slug ?? "",
      name: category?.name ?? "",
      acceptsCustomRequests: category?.accepts_custom_requests ?? false,
    },
    artisan,
    variants: (p.variants ?? [])
      .filter((v) => v.is_active)
      .map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        optionValues: (v.option_values ?? {}) as Record<string, string>,
        priceCents: Number(v.price_cents),
        compareAtCents: v.compare_at_cents == null ? null : Number(v.compare_at_cents),
        currency: v.currency,
        isDefault: v.is_default,
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.priceCents - b.priceCents),
    images: (p.images ?? [])
      .filter((i) => i.approved_at && (i.kind === "catalog" || i.kind === "angle_360"))
      .sort((a, b) => a.position - b.position)
      .flatMap((i) => {
        const url = catalogImageUrl(i.storage_path);
        return url && i.kind === "catalog" ? [{ url, alt: i.alt ?? p.name, isAiGenerated: i.is_ai_generated }] : [];
      }),
    spin: (p.images ?? [])
      .filter((i) => i.approved_at && i.kind === "angle_360")
      .sort((a, b) => a.position - b.position)
      .flatMap((i) => catalogImageUrl(i.storage_path) ?? []),
    attributes: ((p.attributes ?? []) as unknown as Attr[])
      .filter((a) => a.definition)
      .map((a) => ({
        key: a.definition!.key,
        label: a.definition!.label,
        value: formatAttribute(a, a.definition!.unit),
      }))
      .filter((a) => a.value !== ""),
  };
}

function formatAttribute(
  a: { value_text: string | null; value_number: number | null; value_bool: boolean | null; value_json: unknown },
  unit: string | null,
) {
  if (a.value_text) return a.value_text;
  if (a.value_number != null) return `${a.value_number}${unit ? ` ${unit}` : ""}`;
  if (a.value_bool != null) return a.value_bool ? "Sí" : "No";
  if (Array.isArray(a.value_json)) return a.value_json.join(", ");
  return "";
}
