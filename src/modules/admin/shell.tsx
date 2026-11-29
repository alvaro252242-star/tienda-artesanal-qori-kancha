import { PanelShell } from "@/components/layout/panel-shell";
import type { Access } from "@/lib/auth/session";

/** Menú del panel. Cada entrada se muestra solo a quien tiene el permiso que la página exige. */
export const ADMIN_NAV: { href: string; label: string; perm: string | string[] | null; ownerOnly?: boolean; hint?: string }[] = [
  { href: "/admin", label: "Resumen", perm: null, ownerOnly: true },
  { href: "/admin/caja", label: "Caja", perm: "pos.sell", hint: "Vender en la tienda física con el mismo stock de la web" },
  { href: "/admin/productos", label: "Productos", perm: "catalog.view", hint: "Catálogo, fotos, precios y existencias" },
  { href: "/admin/inventario", label: "Inventario", perm: "inventory.view", hint: "Existencias por ubicación, transferencias y conteos" },
  { href: "/admin/produccion", label: "Producción", perm: "production.view", hint: "Órdenes del taller con fotos de avance" },
  { href: "/admin/pedidos", label: "Pedidos", perm: "orders.view", hint: "Estados, notas y entregas" },
  { href: "/admin/pagos", label: "Pagos por verificar", perm: "payments.verify", hint: "Revisar comprobantes de Yape, Plin y transferencias" },
  { href: "/admin/personalizados", label: "Personalizados", perm: "custom.view", hint: "Solicitudes, cotizaciones y propuestas de diseño" },
  { href: "/admin/clientes", label: "Clientes", perm: "customers.view", hint: "Historial de compras de cada cliente" },
  { href: "/admin/resenas", label: "Reseñas", perm: "catalog.manage", hint: "Aprobar o rechazar opiniones" },
  { href: "/admin/devoluciones", label: "Devoluciones", perm: "returns.manage", hint: "Aprobar, recibir y reingresar al stock" },
  { href: "/admin/contenido", label: "Contenido de la web", perm: ["cms.edit", "cms.publish"], hint: "Portada, barra de anuncios y textos, con borradores y programación" },
  { href: "/admin/reportes", label: "Reportes", perm: "reports.view", hint: "Ventas por producto, categoría, canal o fecha, exportables" },
  { href: "/admin/finanzas", label: "Finanzas", perm: "finance.view", hint: "Ingresos, costos, gastos y ganancia" },
  { href: "/admin/equipo", label: "Equipo", perm: "users.manage", hint: "Trabajadores y sus permisos" },
  { href: "/admin/categorias", label: "Categorías", perm: "catalog.manage", hint: "Ordenar y editar las categorías" },
  { href: "/admin/configuracion", label: "Pagos y entregas", perm: "settings.manage", hint: "Métodos de pago, zonas y costos de envío" },
  { href: "/admin/avisos", label: "Avisos", perm: null, hint: "Lo que necesita tu atención" },
];

/** Herramientas a las que llega esta persona, según sus permisos reales. */
export function navFor(me: Access) {
  return ADMIN_NAV.filter((n) => (n.ownerOnly ? me.isOwner : n.perm === null || [n.perm].flat().some((p) => me.permissions.includes(p))));
}

export function AdminShell({ me, children }: { me: Access; children: React.ReactNode }) {
  const nav = [
    ...(me.isOwner ? [] : [{ href: "/trabajo", label: "Inicio" }]),
    ...navFor(me),
    { href: "/", label: "Ver tienda" },
  ];
  return (
    <PanelShell area={me.isOwner ? "Panel del dueño" : "Panel de trabajo"} userName={me.fullName ?? me.email ?? ""} nav={nav}>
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
