import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { VerifyPaymentForm } from "@/modules/admin/orders/forms";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Pagos por verificar", robots: { index: false } };

async function Payments() {
  const me = await requirePermission("payments.verify", "/admin/pagos");
  const supabase = await createClient();
  const { data } = await supabase
    .from("payments")
    .select("id, method, amount_cents, currency, operation_code, created_at, kind, is_test, order:orders(number, contact)")
    .eq("status", "pending_verification")
    .order("created_at");
  return (
    <AdminShell me={me}>
      <AdminTitle title="Pagos por verificar" subtitle="Confirma en tu app de Yape, Plin o banco que el dinero llegó antes de aprobar." />
      {data?.length === 0 && <p className="text-ink-muted">No hay pagos pendientes. 🎉</p>}
      <ul className="grid gap-4 lg:grid-cols-2">
        {(data ?? []).map((p) => {
          const order = (Array.isArray(p.order) ? p.order[0] : p.order) as { number: string; contact: { full_name?: string } | null } | null;
          return (
            <li key={p.id} className="reveal border border-wood bg-cream p-5">
              <p className="flex justify-between gap-2">
                <span className="font-display text-2xl">{formatMoney(Number(p.amount_cents), p.currency)}</span>
                <span className="text-sm uppercase">{p.method}{p.is_test ? " · prueba" : ""}</span>
              </p>
              <p className="mt-1 text-sm">N.º de operación: <strong>{p.operation_code ?? "—"}</strong></p>
              <p className="text-sm text-ink-muted">
                {order && <Link href={`/admin/pedidos/${order.number}`} className="text-brown underline underline-offset-4">{order.number}</Link>}
                {" · "}{order?.contact?.full_name ?? ""} · {formatDate(p.created_at)}
              </p>
              {order && <VerifyPaymentForm paymentId={p.id} number={order.number} />}
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Payments /></Suspense>;
}
