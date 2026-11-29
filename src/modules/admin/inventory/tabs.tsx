import Link from "next/link";
import type { Access } from "@/lib/auth/session";

const TABS = [
  { href: "/admin/inventario", label: "Existencias", perm: "inventory.view" },
  { href: "/admin/inventario/movimientos", label: "Movimientos", perm: "inventory.view" },
  { href: "/admin/inventario/conteos", label: "Conteos físicos", perm: ["inventory.count", "inventory.adjust"] },
  { href: "/admin/inventario/ubicaciones", label: "Ubicaciones", perm: "settings.manage" },
];

/** Pestañas del inventario, solo las que la persona puede abrir. */
export function InventoryTabs({ me, current }: { me: Access; current: string }) {
  const can = (p: string | string[]) => (Array.isArray(p) ? p : [p]).some((x) => me.permissions.includes(x));
  return (
    <nav aria-label="Inventario" className="mb-10 flex gap-1 overflow-x-auto border-b border-beige text-sm">
      {TABS.filter((t) => can(t.perm)).map((t) => (
        <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 transition-colors ${current === t.href ? "border-brown text-ink" : "border-transparent text-ink-muted hover:text-brown"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
