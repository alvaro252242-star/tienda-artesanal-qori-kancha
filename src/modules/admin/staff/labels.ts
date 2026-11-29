/** Nombres de los módulos de permisos, en el orden en que se muestran. */
export const PERMISSION_MODULES: { key: string; label: string; upcoming?: string }[] = [
  { key: "catalog", label: "Catálogo" },
  { key: "inventory", label: "Inventario" },
  { key: "orders", label: "Pedidos y devoluciones" },
  { key: "payments", label: "Pagos" },
  { key: "custom", label: "Personalizados" },
  { key: "customers", label: "Clientes" },
  { key: "shipping", label: "Envíos", upcoming: "Fase 9" },
  { key: "production", label: "Producción", upcoming: "Fase 7" },
  { key: "pos", label: "Punto de venta", upcoming: "Fase 7" },
  { key: "ai_images", label: "Editor de fotos IA", upcoming: "Fase 8" },
  { key: "cms", label: "Contenido de la web", upcoming: "Fase 10" },
  { key: "finance", label: "Finanzas" },
  { key: "reports", label: "Reportes", upcoming: "Fase 11" },
  { key: "users", label: "Equipo" },
  { key: "settings", label: "Configuración" },
];

/** Permisos que llegan a cualquier trabajador activo sin marcarlos. */
export const BASE_PERMISSIONS = ["catalog.view", "inventory.view", "orders.view"];

export type Permission = { key: string; module: string; description: string; sensitive: boolean };

export type StaffRow = {
  employee_id: string; profile_id: string; full_name: string | null; email: string; job_title: string | null; code: string | null;
  active: boolean; hired_at: string | null; is_owner: boolean; permissions: string[]; created_at: string;
};
