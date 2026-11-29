import type { Metadata } from "next";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { GROUPS, reportParams, type ReportRow } from "@/modules/admin/reports/params";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Reportes", robots: { index: false } };
const input = "mt-1 h-10 rounded-xs border border-beige bg-warm-white px-3 text-sm";

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/reportes">["searchParams"] }) {
  const me = await requirePermission("reports.view", "/admin/reportes");
  const { from, to, group } = reportParams(await searchParams);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sales_report", { p_from: from, p_to: to, p_group: group });
  const rows = (data ?? []) as ReportRow[];
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const totals = currencies.map((c) => {
    const rs = rows.filter((r) => r.currency === c);
    return { c, units: rs.reduce((s, r) => s + Number(r.units), 0), cents: rs.reduce((s, r) => s + Number(r.revenue_cents), 0) };
  });
  const max = Math.max(1, ...rows.map((r) => Number(r.revenue_cents)));
  const qs = new URLSearchParams({ desde: from, hasta: to, por: group }).toString();

  return (
    <AdminShell me={me}>
      <AdminTitle title="Reportes de ventas" subtitle="Solo ventas cobradas (pagadas, en preparación, enviadas o entregadas). No incluye pedidos de prueba." />
      <form className="mb-8 flex flex-wrap items-end gap-4" method="get">
        <label className="text-xs">Desde<input type="date" name="desde" defaultValue={from} required className={`${input} block`} /></label>
        <label className="text-xs">Hasta<input type="date" name="hasta" defaultValue={to} required className={`${input} block`} /></label>
        <label className="text-xs">Agrupar por
          <select name="por" defaultValue={group} className={`${input} block`}>
            {Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClasses("primary")}>Ver</button>
        {rows.length > 0 && <a href={`/admin/reportes/csv?${qs}`} className={buttonClasses("ghost")} download>Descargar CSV (Excel)</a>}
      </form>

      {error && <p role="alert" className="text-status-error">{error.message.includes("Rango") ? error.message : "No se pudo generar el reporte."}</p>}
      {!error && rows.length === 0 && <p className="text-ink-muted">No hay ventas cobradas en ese rango.</p>}
      {rows.length > 0 && (
        <>
          <ul className="mb-8 flex flex-wrap gap-4">
            {totals.map((t) => (
              <li key={t.c} className="reveal border border-beige px-6 py-4">
                <span className="block text-sm text-ink-muted">Ventas en {t.c}</span>
                <span className="font-display text-3xl">{formatMoney(t.cents, t.c)}</span>
                <span className="block text-sm text-ink-muted">{t.units} unidades</span>
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-ink text-xs">
                  <th className="py-2 pr-3 font-medium">{GROUPS[group]}</th>
                  <th className="py-2 pr-3 text-right font-medium">Pedidos</th>
                  <th className="py-2 pr-3 text-right font-medium">Unidades</th>
                  <th className="py-2 text-right font-medium">Ventas</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.label}-${r.currency}`} className="border-b border-beige">
                    <td className="py-2 pr-3">
                      {r.label}
                      <span aria-hidden className="mt-1 block h-1 bg-wood/60 transition-all duration-500" style={{ width: `${(Number(r.revenue_cents) / max) * 100}%` }} />
                    </td>
                    <td className="py-2 pr-3 text-right">{r.orders}</td>
                    <td className="py-2 pr-3 text-right">{r.units}</td>
                    <td className="py-2 text-right">{formatMoney(Number(r.revenue_cents), r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/reportes">) {
  return <Suspense fallback={<div className="flex-1" />}><Reports searchParams={props.searchParams} /></Suspense>;
}
