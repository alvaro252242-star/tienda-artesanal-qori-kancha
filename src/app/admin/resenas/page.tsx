import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ModerateReview } from "@/modules/admin/reviews/forms";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Reseñas", robots: { index: false } };
const TABS = { pending: "Por revisar", approved: "Publicadas", hidden: "Ocultas" } as const;

async function Reviews({ searchParams }: { searchParams: PageProps<"/admin/resenas">["searchParams"] }) {
  const me = await requirePermission("catalog.manage", "/admin/resenas");
  const sp = await searchParams;
  const tab = typeof sp.estado === "string" && sp.estado in TABS ? (sp.estado as keyof typeof TABS) : "pending";
  const supabase = await createClient();
  const { data } = await supabase.from("reviews")
    .select("id, rating, title, body, status, created_at, product:products(id, name, slug), customer:customers(full_name, email)")
    .eq("status", tab).order("created_at", { ascending: tab === "pending" }).limit(100);
  return (
    <AdminShell me={me}>
      <AdminTitle title="Reseñas" subtitle="Solo pueden reseñar clientes con un pedido entregado. Nada se publica sin tu visto bueno." />
      <nav className="mb-8 flex flex-wrap gap-2">
        {Object.entries(TABS).map(([k, v]) => (
          <Link key={k} href={`/admin/resenas?estado=${k}`} aria-current={k === tab ? "page" : undefined}
            className={k === tab ? buttonClasses("primary") : buttonClasses("ghost")}>{v}</Link>
        ))}
      </nav>
      {!data?.length && <p className="text-ink-muted">No hay reseñas aquí.</p>}
      <ul className="space-y-4">
        {(data ?? []).map((r) => {
          const p = r.product as unknown as { id: string; name: string; slug: string } | null;
          const c = r.customer as unknown as { full_name: string | null; email: string } | null;
          return (
            <li key={r.id} className="border border-beige p-5">
              <p className="flex flex-wrap justify-between gap-3">
                <span>{p ? <Link href={`/admin/productos/${p.id}`} className="font-medium hover:text-brown">{p.name}</Link> : "Producto"}</span>
                <span className="text-wood" aria-label={`${r.rating} de 5`}>{"★".repeat(r.rating)}<span className="text-beige">{"★".repeat(5 - r.rating)}</span></span>
              </p>
              {r.title && <p className="mt-2 font-medium">{r.title}</p>}
              {r.body && <p className="mt-1 whitespace-pre-line">{r.body}</p>}
              <p className="mt-2 text-xs text-ink-muted">{c?.full_name ?? c?.email ?? "Cliente"} · {formatDate(r.created_at)}</p>
              <ModerateReview id={r.id} status={r.status} />
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/resenas">) {
  return <Suspense fallback={<div className="flex-1" />}><Reviews searchParams={props.searchParams} /></Suspense>;
}
