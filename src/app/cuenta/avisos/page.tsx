import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { AccountShell } from "@/modules/account/shell";
import { NotificationList } from "@/modules/notifications/list";

export const metadata: Metadata = { title: "Mis avisos", robots: { index: false } };

async function Notices() {
  const me = await requireUser("/cuenta/avisos");
  return (
    <AccountShell me={me}>
      <h1 className="mb-8 font-display text-4xl font-medium">Mis avisos</h1>
      <NotificationList back="/cuenta/avisos" />
    </AccountShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Notices /></Suspense>;
}
