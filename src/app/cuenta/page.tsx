import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PanelShell, PendingModule } from "@/components/layout/panel-shell";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

async function Account() {
  const me = await requireUser("/cuenta");
  const name = me.fullName ?? me.email ?? "Cliente";
  return (
    <PanelShell area="Mi cuenta" userName={name}
      nav={[...(me.isStaff ? [{ href: "/trabajo", label: "Panel de trabajo" }] : []),
            ...(me.isOwner ? [{ href: "/admin", label: "Panel del dueño" }] : [])]}>
      <h1 className="font-display text-4xl font-medium">Hola, {name.split(" ")[0]}</h1>
      <p className="mt-2 text-ink-muted">{me.email}</p>
      <section className="mt-10 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="eyebrow">Seguridad</h2>
          <ul className="mt-4">
            <li className="border-b border-beige py-4">
              <Link href="/cuenta/nueva-contrasena" className="text-brown underline-offset-4 hover:underline">Cambiar contraseña</Link>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="eyebrow">Próximamente</h2>
          <ul className="mt-4">
            <PendingModule title="Mis pedidos" phase="Fase 4" />
            <PendingModule title="Mis pedidos personalizados" phase="Fase 4" />
            <PendingModule title="Direcciones" phase="Fase 4" />
            <PendingModule title="Favoritos" phase="Fase 4" />
          </ul>
        </div>
      </section>
    </PanelShell>
  );
}

export default function AccountPage() {
  return <Suspense fallback={<div className="flex-1" />}><Account /></Suspense>;
}
