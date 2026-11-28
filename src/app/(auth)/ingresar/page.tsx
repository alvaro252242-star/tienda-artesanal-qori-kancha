import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { safeNext } from "@/modules/auth/schemas";
import { SignInForm } from "@/modules/auth/forms";

export const metadata: Metadata = { title: "Ingresar", robots: { index: false } };

async function Form({ searchParams }: { searchParams: PageProps<"/ingresar">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.siguiente === "string" ? sp.siguiente : null);
  return (
    <>
      {sp.error === "enlace" && (
        <p role="alert" className="mb-5 border-l-2 border-status-warn bg-cream px-4 py-3 text-sm">
          El enlace no es válido o ya venció. Ingresa o pide uno nuevo.
        </p>
      )}
      <SignInForm next={next} />
    </>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/ingresar">) {
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Ingresar</h1>
      <p className="mt-2 text-ink-muted">Accede a tu cuenta para ver tus pedidos y solicitudes.</p>
      <div className="mt-8">
        <Suspense fallback={<div className="h-64" />}>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
      <p className="mt-10 border-t border-beige pt-6 text-sm text-ink-muted">
        ¿No tienes cuenta? <Link href="/registro" className="text-brown underline underline-offset-4">Crear una cuenta</Link>
      </p>
    </>
  );
}
