import Image from "next/image";
import Link from "next/link";
import { CraftIcon } from "@/components/icons/craft-icon";
import { Niche } from "@/components/ui/niche";
import type { CraftIcon as CraftIconName } from "@/modules/catalog/initial-categories";
import type { ProductCard as Product } from "@/modules/catalog/types";
import { Price, availabilityLabel } from "./price";

export function ProductCard({ product, icon = "custom" }: { product: Product; icon?: CraftIconName }) {
  const label = availabilityLabel(product);
  const soldOut = product.available != null && product.available <= 0;
  return (
    <Link href={`/productos/${product.slug}`} className="group block">
      <Niche className="aspect-[4/5]">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.imageAlt}
            fill
            sizes="(min-width: 1024px) 25vw, 50vw"
            className={`object-cover transition-transform duration-700 ease-[var(--ease-calm)] group-hover:scale-[1.03] ${soldOut ? "opacity-60" : ""}`}
          />
        ) : (
          <CraftIcon name={icon} className="w-1/3 text-taupe" />
        )}
        <div className="absolute top-3 left-3 flex flex-col items-start gap-1">
          {product.isNew && <span className="bg-warm-white/90 px-2 py-1 text-[0.65rem] tracking-[0.14em] uppercase">Nuevo</span>}
          {product.compareAtCents != null && product.compareAtCents > product.priceCents && (
            <span className="bg-brown px-2 py-1 text-[0.65rem] tracking-[0.14em] text-warm-white uppercase">Oferta</span>
          )}
        </div>
      </Niche>
      <div className="mt-4 space-y-1">
        <p className="text-[0.7rem] tracking-[0.14em] text-ink-muted uppercase">{product.categoryName}</p>
        <h3 className="font-display text-xl leading-snug group-hover:text-brown">{product.name}</h3>
        <Price cents={product.priceCents} compareAt={product.compareAtCents} currency={product.currency} from={product.hasPriceRange} />
        {label && <p className={`text-sm ${soldOut ? "text-status-error" : "text-ink-muted"}`}>{label}</p>}
      </div>
    </Link>
  );
}

export function ProductGrid({ products, icon }: { products: Product[]; icon?: CraftIconName }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} icon={icon} />
        </li>
      ))}
    </ul>
  );
}
