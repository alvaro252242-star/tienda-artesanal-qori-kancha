import { NextResponse, type NextRequest } from "next/server";
import { getAccess } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { GROUPS, reportParams, type ReportRow } from "@/modules/admin/reports/params";

/** Evita que Excel interprete una celda como fórmula y escapa comillas. */
function cell(v: string | number) {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: NextRequest) {
  const me = await getAccess();
  if (!me?.permissions.includes("reports.view")) return new NextResponse("No autorizado", { status: 403 });
  const { from, to, group } = reportParams(request.nextUrl.searchParams);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sales_report", { p_from: from, p_to: to, p_group: group });
  if (error) return new NextResponse("No se pudo generar el reporte", { status: 400 });
  const rows = (data ?? []) as ReportRow[];
  const lines = [
    [GROUPS[group], "Pedidos", "Unidades", "Ventas", "Moneda"].join(","),
    ...rows.map((r) => [cell(r.label), r.orders, r.units, (Number(r.revenue_cents) / 100).toFixed(2), r.currency].join(",")),
  ];
  // BOM para que Excel lea bien las tildes.
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ventas-${group}-${from}-a-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
