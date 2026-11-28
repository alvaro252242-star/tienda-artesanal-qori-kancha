import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col justify-center px-5 py-24">
      <p className="eyebrow">Acceso restringido</p>
      <h1 className="mt-3 font-display text-4xl font-medium">No tienes permiso para ver esta sección</h1>
      <p className="mt-4 text-ink-muted">Si crees que deberías tenerlo, pídele al dueño de la tienda que te lo asigne.</p>
      <Link href="/" className="mt-8 text-brown underline underline-offset-4">Volver al inicio</Link>
    </main>
  );
}
