import Link from "next/link";

/** Logotipo tipográfico basado en el rótulo de la tienda física. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Artesanías Qori Kancha, inicio"
      className={`inline-flex flex-col items-center leading-none text-ink ${className}`}
    >
      <span className="text-[0.6rem] tracking-[0.42em] uppercase text-ink-muted">
        Artesanías
      </span>
      <span className="mt-1 font-display text-2xl font-medium tracking-[0.2em] uppercase">
        Qori Kancha
      </span>
    </Link>
  );
}
