import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { catalogImageUrl } from "@/lib/supabase/public";
import { FavoriteButton } from "@/modules/account/forms";
import { AccountShell } from "@/modules/account/shell";

export const metadata: Metadata = { title: "Favoritos", robots: { index: false } };

type Fav = {
  product_id: string;
  product: {
    slug: string; name: string; status: string;
    variants: { price_cents: number; currency: string; is_default: boolean; is_active: boolean }[];
    images: { storage_path: string; alt: string | null; kind: string; position: number; approved_at: string | null }[];
  } | null;
};

async function Favorites() {
  const me = await requireUser("/cuenta/favoritos");
  const supabase = await createClient();
  const { data } = await supabase.from("favorites")
    .select("product_id, created_at, product:products(slug, name, status, variants:product_variants(price_cents, currency, is_default, is_active), images:product_images(storage_path, alt, kind, position, approved_at))")
    .order("created_at", { ascending: false });
  const favs = ((data ?? []) as unknown as Fav[]).filter((f) => f.product);
  return (
    <AccountShell me={me}>
      <h1 className="font-display text-4xl font-medium">Favoritos</h1>
      {favs.length === 0 ? (
        <p className="mt-6 text-ink-muted">Aún no guardas piezas. Toca el corazón en un producto para encontrarlo aquí. <Link href="/buscar" className="text-brown underline underline-offset-4">Ver el catálogo</Link></p>
      ) : (
        <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
          {favs.map((f) => {
            const p = f.product!;
            const v = p.variants.find((x) => x.is_default) ?? p.variants[0];
            const img = p.images.filter((i) => i.kind === "catalog" && i.approved_at).sort((a, b) => a.position - b.position)[0];
            const url = img ? catalogImageUrl(img.storage_path) : null;
            return (
              <li key={f.product_id}>
                <Link href={`/productos/${p.slug}`} className="group block">
                  <div className="niche relative aspect-[4/5] overflow-hidden bg-cream">
                    {url && <Image src={url} alt={img.alt ?? p.name} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />}
                  </div>
                  <p className="mt-3 font-medium group-hover:text-brown">{p.name}</p>
                  {p.status === "published" && v
                    ? <p className="text-sm text-ink-muted">{formatMoney(Number(v.price_cents), v.currency)}</p>
                    : <p className="text-sm text-ink-muted">Ya no está disponible</p>}
                </Link>
                <div className="mt-2"><FavoriteButton productId={f.product_id} slug={p.slug} initial compact /></div>
              </li>
            );
          })}
        </ul>
      )}
    </AccountShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Favorites /></Suspense>;
}
