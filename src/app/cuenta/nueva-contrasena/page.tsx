import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PanelShell } from "@/components/layout/panel-shell";
import { requireUser } from "@/lib/auth/session";
import { NewPasswordForm } from "@/modules/auth/forms";

export const metadata: Metadata = { title: "Nueva contraseña", robots: { index: false } };

async function Content() {
  const me = await requireUser("/cuenta/nueva-contrasena");
  return (
    <PanelShell area="Mi cuenta" userName={me.fullName ?? me.email ?? ""}>
      <div className="max-w-md">
        <Link href="/cuenta" className="text-sm text-brown">← Mi cuenta</Link>
        <h1 className="mt-4 font-display text-4xl font-medium">Nueva contraseña</h1>
        <div className="mt-8"><NewPasswordForm /></div>
      </div>
    </PanelShell>
  );
}

export default function NewPasswordPage() {
  return <Suspense fallback={<div className="flex-1" />}><Content /></Suspense>;
}
