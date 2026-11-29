import { PanelShell } from "@/components/layout/panel-shell";
import type { Access } from "@/lib/auth/session";

export function AccountShell({ me, children }: { me: Access; children: React.ReactNode }) {
  const nav = [
    { href: "/cuenta", label: "Resumen" },
    { href: "/cuenta/perfil", label: "Perfil y direcciones" },
    { href: "/cuenta/favoritos", label: "Favoritos" },
    { href: "/cuenta/resenas", label: "Reseñas" },
    { href: "/cuenta/devoluciones", label: "Devoluciones" },
    { href: "/cuenta/avisos", label: "Avisos" },
    ...(me.isStaff ? [{ href: "/trabajo", label: "Panel de trabajo" }] : []),
    ...(me.isOwner ? [{ href: "/admin", label: "Panel del dueño" }] : []),
  ];
  return <PanelShell area="Mi cuenta" userName={me.fullName ?? me.email ?? ""} nav={nav}>{children}</PanelShell>;
}
