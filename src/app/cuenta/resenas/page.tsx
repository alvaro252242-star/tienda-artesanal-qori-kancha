import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ReviewForm } from "@/modules/account/forms";
import { AccountShell } from "@/modules/account/shell";

export const metadata: Metadata = { title: "Reseñas", robots: { index: false } };

const REVIEW_STATUS = { pending: "En revisión", approved: "Publicada", hidden: "No publicada" } as const;

async function Reviews() {
  const me = await requireUser("/cuenta/resenas");
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("id").eq("profile_id", me.userId).maybeSingle();
  const [{ data: orders }, { data: reviews }] = c
    ? await Promise.all([
        supabase.from("orders").select("number, updated_at, items:order_items(id, product_id, product_name)")
          .eq("customer_id", c.id).eq("status", "delivered").order("updated_at", { ascending: false }).limit(50),
        supabase.from("reviews").select("order_item_id, rating, title, body, status, created_at, product:products(slug, name)")
          .eq("customer_id", c.id).order("created_at", { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }];
  const reviewed = new Set((reviews ?? []).map((r) => r.order_item_id));
  const pending = (orders ?? []).flatMap((o) =>
    ((o.items ?? []) as { id: string; product_id: string | null; product_name: string }[])
      .filter((i) => i.product_id && !reviewed.has(i.id)).map((i) => ({ ...i, order: o.number })));

  return (
    <AccountShell me={me}>
      <h1 className="font-display text-4xl font-medium">Reseñas</h1>
      <p className="mt-2 text-ink-muted">Puedes reseñar las piezas de tus pedidos entregados. Revisamos cada reseña antes de publicarla.</p>
      <div className="mt-10 grid gap-14 lg:grid-cols-2">
        <section>
          <h2 className="eyebrow">Por reseñar</h2>
          {pending.length === 0 && <p className="mt-4 text-ink-muted">No tienes piezas pendientes de reseña.</p>}
          <ul className="mt-4 space-y-6">
            {pending.map((i) => (
              <li key={i.id} className="border border-beige p-5">
                <p className="font-medium">{i.product_name}</p>
                <p className="text-xs text-ink-muted">Pedido {i.order}</p>
                <ReviewForm orderItemId={i.id} productId={i.product_id!} />
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="eyebrow">Tus reseñas</h2>
          {!reviews?.length && <p className="mt-4 text-ink-muted">Aún no escribiste reseñas.</p>}
          <ul className="mt-4 divide-y divide-beige border-y border-beige">
            {(reviews ?? []).map((r) => {
              const p = r.product as unknown as { slug: string; name: string } | null;
              return (
                <li key={r.order_item_id} className="py-4">
                  <p className="flex justify-between gap-3">
                    <span className="font-medium">{p ? <Link href={`/productos/${p.slug}`} className="hover:text-brown">{p.name}</Link> : "Producto"}</span>
                    <span className="text-xs text-ink-muted">{REVIEW_STATUS[r.status as keyof typeof REVIEW_STATUS]}</span>
                  </p>
                  <p className="text-wood" aria-label={`${r.rating} de 5 estrellas`}>{"★".repeat(r.rating)}<span className="text-beige">{"★".repeat(5 - r.rating)}</span></p>
                  {r.title && <p className="font-medium">{r.title}</p>}
                  {r.body && <p className="text-sm">{r.body}</p>}
                  <p className="mt-1 text-xs text-ink-muted">{formatDate(r.created_at)}</p>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </AccountShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Reviews /></Suspense>;
}
