"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { type CartActionState, addToCart } from "@/modules/cart/actions";

type Variant = { id: string; label: string; priceCents: number; compareAtCents: number | null; currency: string };

export function AddToCart({
  variants,
  availability,
  tracked,
  minQty,
}: {
  variants: Variant[];
  availability: Record<string, number>;
  tracked: boolean; // stock o pieza única: se limita a lo disponible
  minQty: number;
}) {
  const [state, action, pending] = useActionState<CartActionState, FormData>(addToCart, { status: "idle" });
  const [variantId, setVariantId] = useState(
    () => variants.find((v) => !tracked || (availability[v.id] ?? 0) > 0)?.id ?? variants[0]?.id,
  );
  const variant = variants.find((v) => v.id === variantId);
  const available = tracked ? (availability[variantId ?? ""] ?? 0) : null;
  const soldOut = tracked && (available ?? 0) < minQty;
  const maxQty = tracked ? Math.max(available ?? 0, 0) : 999;

  return (
    <form action={action} className="space-y-6">
      {variants.length > 1 && (
        <fieldset>
          <legend className="eyebrow">Opción</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {variants.map((v) => {
              const out = tracked && (availability[v.id] ?? 0) <= 0;
              return (
                <label
                  key={v.id}
                  className={`cursor-pointer border px-4 py-2 text-sm transition-colors has-checked:border-brown has-checked:bg-cream ${out ? "text-ink-muted line-through" : "border-beige"}`}
                >
                  <input
                    type="radio"
                    name="variantOption"
                    value={v.id}
                    checked={v.id === variantId}
                    onChange={() => setVariantId(v.id)}
                    className="sr-only"
                  />
                  {v.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <input type="hidden" name="variantId" value={variantId ?? ""} />

      {variant && (
        <p className="flex items-baseline gap-3">
          <span className="font-display text-4xl">{formatMoney(variant.priceCents, variant.currency)}</span>
          {variant.compareAtCents != null && variant.compareAtCents > variant.priceCents && (
            <span className="text-ink-muted line-through">{formatMoney(variant.compareAtCents, variant.currency)}</span>
          )}
        </p>
      )}

      <p className={`text-sm ${soldOut ? "text-status-error" : "text-ink-muted"}`}>
        {tracked
          ? soldOut
            ? "Agotado por ahora"
            : available === 1
              ? "Queda 1 unidad"
              : `${available} disponibles`
          : "Se elabora a pedido después de tu compra"}
        {minQty > 1 ? ` · Mínimo ${minQty} unidades` : ""}
      </p>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="quantity" className="block text-sm font-medium">Cantidad</label>
          <input
            id="quantity"
            name="quantity"
            type="number"
            inputMode="numeric"
            min={minQty}
            max={maxQty || minQty}
            defaultValue={minQty}
            disabled={soldOut}
            className="mt-2 h-11 w-24 rounded-xs border border-beige bg-warm-white px-3"
          />
        </div>
        <Button type="submit" disabled={pending || soldOut || !variantId} className="flex-1 sm:flex-none">
          {pending ? "Agregando…" : "Agregar al carrito"}
        </Button>
      </div>

      <div aria-live="polite" className="min-h-6 text-sm">
        {state.status === "ok" && (
          <p className="text-status-ok">
            {state.message}. <Link href="/carrito" className="text-brown underline underline-offset-4">Ver carrito</Link>
          </p>
        )}
        {state.status === "error" && <p className="text-status-error">{state.message}</p>}
      </div>
    </form>
  );
}
