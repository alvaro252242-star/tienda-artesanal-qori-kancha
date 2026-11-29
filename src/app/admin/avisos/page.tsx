import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/session";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";
import { NotificationList } from "@/modules/notifications/list";

export const metadata: Metadata = { title: "Avisos", robots: { index: false } };

async function Notices() {
  const me = await requireStaff("/admin/avisos");
  return (
    <AdminShell me={me}>
      <AdminTitle title="Avisos" subtitle="Pedidos nuevos, pagos por revisar, solicitudes y tareas que te tocan. Toca un aviso para ir directo." />
      <NotificationList back="/admin/avisos" />
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Notices /></Suspense>;
}
