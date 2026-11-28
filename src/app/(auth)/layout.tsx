import { Wordmark } from "@/components/layout/wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-beige">
        <div className="mx-auto flex max-w-7xl px-5 py-5 sm:px-8"><Wordmark /></div>
      </header>
      <main className="flex flex-1 items-start justify-center px-5 py-12 sm:py-20">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <div className="wood-slats h-3" aria-hidden />
    </div>
  );
}
