import Link from "next/link";

export function NotFoundView() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col justify-center px-5 py-24">
      <p className="eyebrow">Error 404</p>
      <h1 className="mt-3 font-display text-4xl font-medium">No encontramos esta página</h1>
      <p className="mt-4 text-ink-muted">Puede que el producto ya no esté disponible o que el enlace tenga un error.</p>
      <div className="mt-8 flex flex-wrap gap-6">
        <Link href="/" className="text-brown underline underline-offset-4">Volver al inicio</Link>
        <Link href="/buscar" className="text-brown underline underline-offset-4">Buscar en la tienda</Link>
      </div>
    </main>
  );
}
