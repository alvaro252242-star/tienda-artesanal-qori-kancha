import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "@/modules/auth/forms";

export const metadata: Metadata = { title: "Crear cuenta", robots: { index: false } };

export default function SignUpPage() {
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Crear cuenta</h1>
      <p className="mt-2 text-ink-muted">Guarda tus direcciones, sigue tus pedidos y solicita artesanías personalizadas.</p>
      <div className="mt-8"><SignUpForm /></div>
      <p className="mt-10 border-t border-beige pt-6 text-sm text-ink-muted">
        ¿Ya tienes cuenta? <Link href="/ingresar" className="text-brown underline underline-offset-4">Ingresar</Link>
      </p>
    </>
  );
}
