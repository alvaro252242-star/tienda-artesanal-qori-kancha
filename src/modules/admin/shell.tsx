import { PanelShell } from "@/components/layout/panel-shell";
import type { Access } from "@/lib/auth/session";

export const ADMIN_NAV = [
  { href: "/admin", label: "Resumen" },
  { href: "/admin/productos", label: "Productos" },
  { href: "/admin/pedidos", label: "Pedidos" },
  { href: "/admin/pagos", label: "Pagos por verificar" },
  { href: "/admin/personalizados", label: "Personalizados" },
  { href: "/admin/clientes", label: "Clientes" },
  { href: "/admin/resenas", label: "Reseñas" },
  { href: "/admin/devoluciones", label: "Devoluciones" },
  { href: "/admin/finanzas", label: "Finanzas" },
  { href: "/admin/categorias", label: "Categorías" },
  { href: "/admin/configuracion", label: "Pagos y entregas" },
  { href: "/", label: "Ver tienda" },
];

export function AdminShell({ me, children }: { me: Access; children: React.ReactNode }) {
  return (
    <PanelShell area="Panel del dueño" userName={me.fullName ?? me.email ?? ""} nav={ADMIN_NAV}>
      {children}
    </PanelShell>
  );
}

export function AdminTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl font-medium">{title}</h1>
        {subtitle && <p className="mt-2 text-ink-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
