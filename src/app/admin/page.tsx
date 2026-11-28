import type { Metadata } from "next";
import { Suspense } from "react";
import { PanelShell, PendingModule } from "@/components/layout/panel-shell";
import { requireOwner } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Panel del dueño", robots: { index: false } };

const modules: [string, string][] = [
  ["Dashboard de ventas", "Fase 5"], ["Personalizaciones y cotizaciones", "Fase 5"], ["Productos, categorías y atributos", "Fase 5"],
  ["Pedidos", "Fase 5"], ["Clientes", "Fase 5"], ["Finanzas", "Fase 5"], ["Trabajadores y permisos", "Fase 5"],
  ["Configuración", "Fase 5"], ["Inventario avanzado y producción", "Fase 7"], ["POS", "Fase 7"],
  ["Editor de fotos IA", "Fase 8"], ["Pagos y envíos", "Fase 9"], ["CMS y automatizaciones", "Fase 10"],
];

async function Admin() {
  const me = await requireOwner("/admin");
  return (
    <PanelShell area="Panel del dueño" userName={me.fullName ?? me.email ?? ""}
      nav={[{ href: "/trabajo", label: "Panel de trabajo" }, { href: "/cuenta", label: "Mi cuenta" }]}>
      <h1 className="font-display text-4xl font-medium">Panel del dueño</h1>
      <p className="mt-2 text-ink-muted">Acceso completo: {me.permissions.length} permisos activos.</p>
      <ul className="mt-10 max-w-3xl">
        {modules.map(([t, f]) => <PendingModule key={t} title={t} phase={f} />)}
      </ul>
    </PanelShell>
  );
}

export default function AdminPage() {
  return <Suspense fallback={<div className="flex-1" />}><Admin /></Suspense>;
}
