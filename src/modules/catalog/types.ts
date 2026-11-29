import type { CraftIcon } from "./initial-categories";

export type Category = {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string | null;
  icon: CraftIcon;
  acceptsCustomRequests: boolean;
  children: Category[];
};

export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  productType: "stock" | "unique" | "made_to_order" | "custom_special";
  categorySlug: string;
  categoryName: string;
  priceCents: number;
  compareAtCents: number | null;
  currency: string;
  hasPriceRange: boolean;
  imageUrl: string | null;
  imageAlt: string;
  available: number | null;
  productionDays: number | null;
  featured: boolean;
  isNew: boolean;
};

export type FilterOption = { value: string; count: number };
export type CategoryFilter = { key: string; label: string; type: string; unit: string | null; options: FilterOption[] };

export type SortKey = "relevance" | "price_asc" | "price_desc" | "newest";

export type ProductVariant = {
  id: string;
  sku: string;
  title: string | null;
  optionValues: Record<string, string>;
  priceCents: number;
  compareAtCents: number | null;
  currency: string;
  isDefault: boolean;
};

export type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  productType: ProductCard["productType"];
  minOrderQty: number;
  materials: string[];
  careInstructions: string | null;
  origin: string | null;
  productionDays: number | null;
  isCustomizable: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  category: { slug: string; name: string; acceptsCustomRequests: boolean };
  artisan: { name: string; community: string | null; story: string | null } | null;
  variants: ProductVariant[];
  images: { url: string; alt: string; isAiGenerated: boolean }[];
  /** Fotos reales de la vista 360, en orden de giro (vacío si no hay). */
  spin: string[];
  attributes: { key: string; label: string; value: string }[];
};
