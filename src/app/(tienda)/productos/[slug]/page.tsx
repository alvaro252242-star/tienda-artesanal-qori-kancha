import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCart } from "@/components/catalog/add-to-cart";
import { SpinViewer } from "@/components/catalog/spin-viewer";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { getAvailability } from "@/modules/catalog/availability";
import { findCategory, getProduct } from "@/modules/catalog/queries";
import { getProductReviews } from "@/modules/catalog/reviews";
import { FavoriteButton } from "@/modules/account/forms";
import { getAccess } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ProductDetail } from "@/modules/catalog/types";
import { SPIN_MIN_FRAMES } from "@/modules/admin/photos/labels";

export async function generateMetadata({ params }: PageProps<"/productos/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return {};
  return {
    title: p.seoTitle ?? p.name,
    description: p.seoDescription ?? p.description?.slice(0, 160),
    openGraph: p.images[0] ? { images: [p.images[0].url] } : undefined,
  };
}

const TYPE_LABEL: Record<ProductDetail["productType"], string> = {
  stock: "",
  unique: "Pieza única",
  made_to_order: "Hecho a pedido",
  custom_special: "",
};

export default function ProductPage(props: PageProps<"/productos/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-5 py-16 text-ink-muted sm:px-8">Cargando…</div>}>
      <ProductContent {...props} />
    </Suspense>
  );
}

async function ProductContent({ params }: PageProps<"/productos/[slug]">) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const found = await findCategory(product.category.slug);
  const icon = found?.trail[0]?.icon ?? found?.category.icon ?? "custom";
  const [main, ...rest] = product.images;

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
      <nav aria-label="Ruta" className="text-sm text-ink-muted">
        <Link href="/" className="hover:text-brown">Inicio</Link>
        {found && [...found.trail, found.category].map((c) => (
          <span key={c.slug}>
            <span className="mx-2">/</span>
            <Link href={`/categorias/${c.slug}`} className="hover:text-brown">{c.name}</Link>
          </span>
        ))}
      </nav>

      <div className="mt-8 grid gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Niche className="aspect-[4/5]">
            {main ? (
              <>
                <Image src={main.url} alt={main.alt} fill priority sizes="(min-width: 1024px) 58vw, 100vw" className="object-cover" />
                {main.isAiGenerated && (
                  <span className="absolute bottom-3 left-3 z-10 bg-warm-white/85 px-2 py-0.5 text-[0.65rem] text-ink-muted">Foto real retocada con IA</span>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-4 text-center">
                <CraftIcon name={icon} className="w-1/4 text-taupe" />
                <p className="text-sm text-ink-muted">Fotografía en preparación</p>
              </div>
            )}
          </Niche>
          {rest.length > 0 && (
            <ul className="grid grid-cols-3 gap-4">
              {rest.map((img) => (
                <li key={img.url}>
                  <Niche className="aspect-square">
                    <Image src={img.url} alt={img.alt} fill sizes="20vw" className="object-cover" />
                  </Niche>
                </li>
              ))}
            </ul>
          )}
          {product.spin.length >= SPIN_MIN_FRAMES && (
            <section aria-label="Vista 360" className="pt-4">
              <p className="eyebrow mb-3">Vista 360</p>
              <SpinViewer frames={product.spin} alt={product.name} />
            </section>
          )}
          {product.images.some((i) => i.isAiGenerated) && (
            <p className="text-xs text-ink-muted">Algunas imágenes fueron mejoradas digitalmente y aprobadas por la tienda.</p>
          )}
        </div>

        <div className="lg:col-span-5">
          {TYPE_LABEL[product.productType] && <p className="eyebrow">{TYPE_LABEL[product.productType]}</p>}
          <h1 className="mt-3 font-display text-5xl font-medium leading-tight">{product.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-6">
            <Suspense fallback={null}><RatingSummary productId={product.id} /></Suspense>
            <Suspense fallback={null}><Favorite productId={product.id} slug={product.slug} /></Suspense>
          </div>

          <div className="mt-8">
            <Suspense fallback={<p className="text-ink-muted">Consultando disponibilidad…</p>}>
              <Purchase product={product} />
            </Suspense>
          </div>

          {(product.isCustomizable || product.category.acceptsCustomRequests) && (
            <div className="mt-8 border-t border-beige pt-6">
              <p className="text-sm text-ink-muted">¿La quieres con otros colores, medidas o tu nombre?</p>
              <Link
                href={`/crea-tu-artesania?producto=${encodeURIComponent(product.slug)}`}
                className={`${buttonClasses("secondary")} mt-3`}
              >
                Personalizar esta pieza
              </Link>
            </div>
          )}

          {product.description && (
            <div className="mt-10 border-t border-beige pt-6">
              <h2 className="eyebrow">Descripción</h2>
              <p className="mt-3 leading-relaxed whitespace-pre-line text-ink">{product.description}</p>
            </div>
          )}

          <dl className="mt-8 divide-y divide-beige border-y border-beige text-sm">
            {product.materials.length > 0 && <Row label="Materiales" value={product.materials.join(", ")} />}
            {product.attributes.map((a) => <Row key={a.key} label={a.label} value={a.value} />)}
            {product.origin && <Row label="Origen" value={product.origin} />}
            {product.productType === "made_to_order" && product.productionDays != null && (
              <Row label="Tiempo de elaboración" value={`${product.productionDays} días`} />
            )}
            {product.careInstructions && <Row label="Cuidados" value={product.careInstructions} />}
          </dl>

          {product.artisan && (
            <div className="mt-8 bg-cream p-6">
              <p className="eyebrow">Hecho por</p>
              <p className="mt-2 font-display text-2xl">{product.artisan.name}</p>
              {product.artisan.community && <p className="text-sm text-ink-muted">{product.artisan.community}</p>}
              {product.artisan.story && <p className="mt-3 text-sm leading-relaxed">{product.artisan.story}</p>}
            </div>
          )}
        </div>
      </div>
      <Suspense fallback={null}><Reviews productId={product.id} /></Suspense>
    </div>
  );
}

function Stars({ value, size = "text-base" }: { value: number; size?: string }) {
  const full = Math.round(value);
  return (
    <span className={`${size} tracking-wider`} aria-label={`${value} de 5 estrellas`}>
      <span className="text-wood">{"★".repeat(full)}</span><span className="text-beige">{"★".repeat(5 - full)}</span>
    </span>
  );
}

async function RatingSummary({ productId }: { productId: string }) {
  const { average, total } = await getProductReviews(productId);
  if (!total || average == null) return null;
  return (
    <a href="#resenas" className="flex items-center gap-2 text-sm text-ink-muted hover:text-brown">
      <Stars value={average} /> {average.toFixed(1)} · {total} reseña{total === 1 ? "" : "s"}
    </a>
  );
}

async function Favorite({ productId, slug }: { productId: string; slug: string }) {
  const me = await getAccess();
  let initial = false;
  if (me) {
    const supabase = await createClient();
    const { data } = await supabase.from("favorites").select("product_id").eq("product_id", productId).maybeSingle();
    initial = !!data;
  }
  return <FavoriteButton productId={productId} slug={slug} initial={initial} />;
}

async function Reviews({ productId }: { productId: string }) {
  const { reviews, average, total } = await getProductReviews(productId);
  if (!total) return null;
  return (
    <section id="resenas" className="mt-20 border-t border-beige pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-3xl">Lo que dicen quienes la compraron</h2>
        {average != null && <p className="flex items-center gap-3"><Stars value={average} size="text-xl" /><span className="font-display text-2xl">{average.toFixed(1)}</span><span className="text-sm text-ink-muted">({total})</span></p>}
      </div>
      <ul className="mt-8 grid gap-8 md:grid-cols-2">
        {reviews.map((r) => (
          <li key={r.id} className="border-l-2 border-wood-light pl-5">
            <Stars value={r.rating} />
            {r.title && <p className="mt-2 font-medium">{r.title}</p>}
            {r.body && <p className="mt-1 leading-relaxed whitespace-pre-line">{r.body}</p>}
            <p className="mt-2 text-xs text-ink-muted">{r.author} · compra verificada</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-4 py-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

async function Purchase({ product }: { product: ProductDetail }) {
  if (product.variants.length === 0) return <p className="text-ink-muted">Este producto aún no tiene precio publicado.</p>;
  const availability = await getAvailability(product.variants.map((v) => v.id));
  return (
    <AddToCart
      tracked={product.productType === "stock" || product.productType === "unique"}
      minQty={product.minOrderQty}
      availability={availability}
      variants={product.variants.map((v) => ({
        id: v.id,
        label: v.title || Object.values(v.optionValues).join(" · ") || v.sku,
        priceCents: v.priceCents,
        compareAtCents: v.compareAtCents,
        currency: v.currency,
      }))}
    />
  );
}
