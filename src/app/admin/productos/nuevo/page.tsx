import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { ProductForm } from "@/modules/admin/products/product-form";
import { getCategoryOptions } from "@/modules/admin/products/queries";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Nuevo producto", robots: { index: false } };

async function NewProduct() {
  const me = await requirePermission("catalog.manage", "/admin/productos/nuevo");
  const categories = await getCategoryOptions();
  return (
    <AdminShell me={me}>
      <Link href="/admin/productos" className="text-sm text-brown">← Productos</Link>
      <AdminTitle title="Nuevo producto" subtitle="Se crea como borrador. Después agregas fotos, stock y lo publicas." />
      <div className="max-w-3xl"><ProductForm categories={categories} /></div>
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><NewProduct /></Suspense>;
}
