import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PendingModule } from "@/components/layout/panel-shell";
import { requireStaff } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Panel del dueño", robots: { index: false } };

const later: [string, string][] = [
  ["Pasarela de pago con tarjeta (cuando tengas cuenta)", "Fase 9"], ["Correos automáticos (cuando se conecte Resend)", "Fase 10"],
];

function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

async function Dashboard() {
  const me = await requireStaff("/admin");
  // Los trabajadores tienen su propio inicio con las herramientas que el dueño les habilitó.
  if (!me.isOwner) redirect("/trabajo");
  const supabase = await createClient();
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const today = hoursAgo(24);
  const [published, drafts, pendingPayments, toPrepare, newRequests, paidToday, methods, unread] = await Promise.all([
    count(supabase.from("products").select("id", { count: "exact", head: true }).eq("status", "published")),
    count(supabase.from("products").select("id", { count: "exact", head: true }).eq("status", "draft")),
    count(supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "pending_verification")),
    count(supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "paid")),
    count(supabase.from("custom_requests").select("id", { count: "exact", head: true }).eq("status", "received")),
    supabase.from("orders").select("total_cents").in("status", ["paid", "preparing", "shipped", "in_transit", "delivered"])
      .eq("is_test", false).gte("created_at", today),
    supabase.from("payment_methods_config").select("key").eq("enabled", true).eq("available_online", true),
    count(supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", me.userId).is("read_at", null)),
  ]);
  const salesToday = (paidToday.data ?? []).reduce((s, o) => s + Number(o.total_cents), 0);
  const cards = [
    { label: "Pagos por verificar", value: pendingPayments, href: "/admin/pagos", alert: pendingPayments > 0 },
    { label: "Pedidos pagados por preparar", value: toPrepare, href: "/admin/pedidos?estado=paid", alert: toPrepare > 0 },
    { label: "Solicitudes personalizadas nuevas", value: newRequests, href: "/admin/personalizados", alert: newRequests > 0 },
    { label: "Avisos sin leer", value: unread, href: "/admin/avisos", alert: unread > 0 },
    { label: "Ventas últimas 24 h", value: formatMoney(salesToday), href: "/admin/pedidos" },
    { label: "Productos publicados", value: published, href: "/admin/productos?estado=published" },
    { label: "Borradores", value: drafts, href: "/admin/productos?estado=draft" },
  ];
  return (
    <AdminShell me={me}>
      <AdminTitle title={`Hola, ${(me.fullName ?? "").split(" ")[0] || "dueño"}`} subtitle="Resumen de la tienda" />
      {(methods.data?.length ?? 0) === 0 && (
        <p className="mb-8 border-l-2 border-status-warn bg-cream px-4 py-3 text-sm">
          La tienda aún no puede cobrar: activa al menos un método de pago en{" "}
          <Link href="/admin/configuracion" className="text-brown underline underline-offset-4">Pagos y entregas</Link>.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className={`reveal block border p-6 transition-colors hover:border-wood ${c.alert ? "border-wood bg-cream" : "border-beige"}`}>
              <span className="block text-sm text-ink-muted">{c.label}</span>
              <span className="mt-2 block font-display text-4xl">{c.value}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-10 flex flex-wrap gap-4">
        <Link href="/admin/productos/nuevo" className="inline-flex h-11 items-center bg-brown px-6 text-xs font-semibold tracking-[0.16em] text-warm-white uppercase hover:bg-ink">
          Nuevo producto
        </Link>
      </div>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        <strong className="font-medium text-ink">Editor de fotos IA:</strong> está dentro de cada producto, en{" "}
        <Link href="/admin/productos" className="text-brown underline underline-offset-4">Productos</Link>. Crea o abre un producto y baja a “Originales y editor IA”.
      </p>
      <h2 className="eyebrow mt-16">Próximos módulos</h2>
      <ul className="mt-4 max-w-3xl">
        {later.map(([t, f]) => <PendingModule key={t} title={t} phase={f} />)}
      </ul>
    </AdminShell>
  );
}

export default function AdminPage() {
  return <Suspense fallback={<div className="flex-1" />}><Dashboard /></Suspense>;
}
