/**
 * "Nicho" iluminado, inspirado en los estantes con luz cálida de la tienda.
 * Marco para una ilustración o, más adelante, una fotografía real.
 */
export function Niche({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`niche relative flex items-center justify-center overflow-hidden bg-cream shadow-[inset_0_1px_0_var(--color-beige)] ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-[radial-gradient(ellipse_at_top,rgb(201_168_106/0.22),transparent_70%)]"
      />
      <div aria-hidden className="absolute inset-x-6 top-0 h-px bg-glow/60" />
      {children}
    </div>
  );
}
