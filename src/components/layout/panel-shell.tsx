import Link from "next/link";
import { Wordmark } from "@/components/layout/wordmark";
import { signOut } from "@/modules/auth/actions";

/** Marco común de las áreas privadas (cliente, dueño, trabajadores). */
export function PanelShell({
  area,
  userName,
  nav,
  children,
}: {
  area: string;
  userName: string;
  nav?: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-beige bg-cream">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-6">
            <Wordmark />
            <span className="eyebrow hidden sm:inline">{area}</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-ink-muted">{userName}</span>
            <form action={signOut}>
              <button type="submit" className="text-brown underline-offset-4 hover:underline">Cerrar sesión</button>
            </form>
          </div>
        </div>
        {nav && nav.length > 0 && (
          <nav aria-label={area} className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-5 pb-3 text-sm sm:px-8">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="whitespace-nowrap hover:text-brown">{n.label}</Link>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-10 sm:px-8">{children}</main>
    </div>
  );
}

export function PendingModule({ title, phase }: { title: string; phase: string }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-beige py-4">
      <span>{title}</span>
      <span className="text-xs tracking-[0.14em] text-ink-muted uppercase">En construcción · {phase}</span>
    </li>
  );
}
