import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/modules/auth/forms";

export const metadata: Metadata = { title: "Recuperar contraseña", robots: { index: false } };

export default function ResetPage() {
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Recuperar contraseña</h1>
      <p className="mt-2 text-ink-muted">Te enviaremos un enlace para crear una nueva.</p>
      <div className="mt-8"><ResetForm /></div>
      <p className="mt-10 border-t border-beige pt-6 text-sm">
        <Link href="/ingresar" className="text-brown underline underline-offset-4">Volver a ingresar</Link>
      </p>
    </>
  );
}
