import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDay, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { EXPENSE_CATEGORIES } from "@/modules/admin/finance/categories";
import { DeleteExpense, ExpenseForm } from "@/modules/admin/finance/forms";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Finanzas", robots: { index: false } };

const PERIODS = { "7d": "7 días", "30d": "30 días", mes: "Este mes", "mes-anterior": "Mes anterior", anio: "Este año" } as const;
type Period = keyof typeof PERIODS;

/** Fecha de hoy en Lima como "AAAA-MM-DD". */
function limaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}
function shift(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function range(period: Period, today: string): [string, string] {
  const y = today.slice(0, 4);
  if (period === "7d") return [shift(today, -6), today];
  if (period === "30d") return [shift(today, -29), today];
  if (period === "mes") return [`${today.slice(0, 7)}-01`, today];
  if (period === "anio") return [`${y}-01-01`, today];
  const first = `${today.slice(0, 7)}-01`;
  const prevLast = shift(first, -1);
  return [`${prevLast.slice(0, 7)}-01`, prevLast];
}

type Summary = {
  currency: string; revenue_cents: number; payments_count: number; orders_count: number; sales_cents: number;
  cogs_cents: number; items_without_cost: number; expenses_cents: number;
};

async function Finance({ searchParams }: { searchParams: PageProps<"/admin/finanzas">["searchParams"] }) {
  const me = await requirePermission("finance.view", "/admin/finanzas");
  const sp = await searchParams;
  const period: Period = typeof sp.periodo === "string" && sp.periodo in PERIODS ? (sp.periodo as Period) : "30d";
  const today = limaToday();
  const [from, to] = range(period, today);
  const supabase = await createClient();
  const [summary, daily, top, expenses] = await Promise.all([
    supabase.rpc("finance_summary", { p_from: from, p_to: to }),
    supabase.rpc("finance_daily", { p_from: from, p_to: to }),
    supabase.rpc("finance_top_products", { p_from: from, p_to: to, p_limit: 8 }),
    supabase.from("expenses").select("id, spent_on, category, description, amount_cents, currency")
      .gte("spent_on", from).lte("spent_on", to).order("spent_on", { ascending: false }).limit(100),
  ]);
  const failed = summary.error ?? daily.error;
  if (failed) console.error("[admin] finanzas:", failed.message);
  const rows = (summary.data ?? []) as Summary[];
  const main = rows.find((r) => r.currency === "PEN") ?? rows[0] ?? null;
  const currency = main?.currency ?? "PEN";
  const others = rows.filter((r) => r !== main);
  const n = (v: number | undefined) => Number(v ?? 0);
  const ticket = main && n(main.orders_count) > 0 ? Math.round(n(main.sales_cents) / n(main.orders_count)) : 0;
  const result = main ? n(main.revenue_cents) - n(main.cogs_cents) - n(main.expenses_cents) : 0;

  // Serie diaria completa (los días sin cobros valen 0) para que el eje de tiempo no mienta.
  const byDay = new Map(((daily.data ?? []) as { day: string; currency: string; revenue_cents: number }[])
    .filter((d) => d.currency === currency).map((d) => [d.day, n(d.revenue_cents)]));
  const days: { day: string; value: number }[] = [];
  for (let d = from; d <= to && days.length < 400; d = shift(d, 1)) days.push({ day: d, value: byDay.get(d) ?? 0 });
  const max = Math.max(...days.map((d) => d.value), 0);

  return (
    <AdminShell me={me}>
      <AdminTitle title="Finanzas" subtitle="Con datos reales: pagos verificados, pedidos pagados y los gastos que registres. El modo prueba no cuenta." />
      <nav className="mb-10 flex flex-wrap gap-2" aria-label="Periodo">
        {Object.entries(PERIODS).map(([k, v]) => (
          <Link key={k} href={`/admin/finanzas?periodo=${k}`} aria-current={k === period ? "page" : undefined}
            className={k === period ? buttonClasses("primary") : buttonClasses("ghost")}>{v}</Link>
        ))}
      </nav>
      <p className="-mt-6 mb-8 text-sm text-ink-muted">Del {formatDay(from)} al {formatDay(to)}</p>

      {failed && <p className="mb-8 text-status-error">No se pudieron cargar las finanzas. Si acabas de actualizar, falta aplicar la migración de clientes y finanzas.</p>}

      <dl className="grid gap-px overflow-hidden border border-beige bg-beige sm:grid-cols-2 lg:grid-cols-3">
        <Tile label="Cobrado (pagos verificados)" value={formatMoney(n(main?.revenue_cents), currency)} note={`${n(main?.payments_count)} pagos`} strong />
        <Tile label="Pedidos pagados" value={String(n(main?.orders_count))} note={`Ventas por ${formatMoney(n(main?.sales_cents), currency)}`} />
        <Tile label="Ticket promedio" value={formatMoney(ticket, currency)} note="Total de ventas ÷ pedidos pagados" />
        <Tile label="Costo de productos" value={formatMoney(n(main?.cogs_cents), currency)}
          note={n(main?.items_without_cost) > 0 ? `${n(main?.items_without_cost)} líneas sin costo registrado` : "Según el costo de cada variante"} warn={n(main?.items_without_cost) > 0} />
        <Tile label="Gastos" value={formatMoney(n(main?.expenses_cents), currency)} note="Registrados abajo" />
        <Tile label="Resultado" value={formatMoney(result, currency)} note="Cobrado − costo − gastos" strong />
      </dl>
      {others.length > 0 && (
        <p className="mt-3 text-sm text-ink-muted">
          También en otras monedas: {others.map((o) => `${formatMoney(n(o.revenue_cents), o.currency)} cobrados`).join(" · ")}
        </p>
      )}

      <section className="mt-14">
        <h2 className="eyebrow">Cobrado por día · {currency}</h2>
        {max === 0 ? (
          <p className="mt-4 text-ink-muted">No hay pagos verificados en este periodo.</p>
        ) : (
          <figure className="mt-4">
            <div className="relative h-48 border-b border-taupe">
              <span className="absolute top-0 left-0 -translate-y-1/2 bg-warm-white pr-2 text-xs text-ink-muted">{formatMoney(max, currency)}</span>
              <span className="absolute inset-x-0 top-0 border-t border-dashed border-beige" aria-hidden />
              <ol className="absolute inset-0 flex items-end gap-[2px] pt-4">
                {days.map((d) => (
                  <li key={d.day} className="group relative flex h-full flex-1 items-end">
                    <span className="block w-full rounded-t-[4px] bg-wood transition-colors group-hover:bg-brown"
                      style={{ height: d.value ? `${Math.max((d.value / max) * 100, 2)}%` : 0 }} />
                    <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap bg-ink px-2 py-1 text-xs text-warm-white group-hover:block">
                      {formatDay(d.day)}: {formatMoney(d.value, currency)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <figcaption className="mt-2 flex justify-between text-xs text-ink-muted"><span>{formatDay(from)}</span><span>{formatDay(to)}</span></figcaption>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-brown">Ver como tabla</summary>
              <table className="mt-2 w-full max-w-sm text-left">
                <tbody>
                  {days.filter((d) => d.value > 0).map((d) => (
                    <tr key={d.day} className="border-b border-beige"><td className="py-1">{formatDay(d.day)}</td><td className="py-1 text-right">{formatMoney(d.value, currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          </figure>
        )}
      </section>

      <div className="mt-14 grid gap-12 lg:grid-cols-2">
        <section>
          <h2 className="eyebrow">Lo más vendido</h2>
          {!(top.data ?? []).length && <p className="mt-4 text-ink-muted">Sin ventas pagadas en este periodo.</p>}
          <ol className="mt-4 divide-y divide-beige border-y border-beige">
            {((top.data ?? []) as { product_id: string | null; product_name: string; units: number; sales_cents: number; currency: string }[]).map((p, i) => (
              <li key={`${p.product_id}-${p.currency}`} className="flex justify-between gap-4 py-3 text-sm">
                <span><span className="mr-3 text-ink-muted">{i + 1}</span>
                  {p.product_id ? <Link href={`/admin/productos/${p.product_id}`} className="hover:text-brown">{p.product_name}</Link> : p.product_name}</span>
                <span className="text-right">{formatMoney(n(p.sales_cents), p.currency)}<span className="block text-ink-muted">{n(p.units)} u.</span></span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="eyebrow">Gastos del periodo</h2>
          {me.permissions.includes("finance.manage") && <div className="mt-4 border border-beige p-4"><ExpenseForm today={today} /></div>}
          {!(expenses.data ?? []).length && <p className="mt-4 text-ink-muted">Sin gastos registrados en este periodo.</p>}
          <ul className="mt-4 divide-y divide-beige border-y border-beige">
            {(expenses.data ?? []).map((e) => (
              <li key={e.id} className="flex justify-between gap-4 py-3 text-sm">
                <span>{e.description}<span className="block text-ink-muted">{formatDay(e.spent_on)} · {EXPENSE_CATEGORIES[e.category as keyof typeof EXPENSE_CATEGORIES] ?? e.category}</span></span>
                <span className="text-right">{formatMoney(n(e.amount_cents), e.currency)}
                  {me.permissions.includes("finance.manage") && <span className="block"><DeleteExpense id={e.id} /></span>}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdminShell>
  );
}

function Tile({ label, value, note, strong, warn }: { label: string; value: string; note?: string; strong?: boolean; warn?: boolean }) {
  return (
    <div className="bg-warm-white p-6">
      <dt className="eyebrow">{label}</dt>
      <dd className={`mt-3 font-display ${strong ? "text-4xl" : "text-3xl"}`}>{value}</dd>
      {note && <dd className={`mt-1 text-xs ${warn ? "text-status-warn" : "text-ink-muted"}`}>{note}</dd>}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/finanzas">) {
  return <Suspense fallback={<div className="flex-1" />}><Finance searchParams={props.searchParams} /></Suspense>;
}
