import type { Metadata } from "next";
import { Wordmark } from "@/components/layout/wordmark";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Sistema de diseño",
  robots: { index: false, follow: false },
};

const palette = [
  ["warm-white", "#FBF8F3", "Fondo principal"],
  ["cream", "#F3EDE3", "Secciones y paneles"],
  ["beige", "#E4D9C8", "Bordes, fondo de foto"],
  ["taupe", "#B9AC9A", "Separadores, inactivo"],
  ["wood-light", "#D2B08A", "Hover, etiquetas"],
  ["wood", "#B4875A", "Acentos (no texto pequeño)"],
  ["glow", "#C9A86A", "Luz del rótulo, detalles"],
  ["brown", "#5E4532", "Botón principal"],
  ["ink-muted", "#6B625A", "Texto secundario"],
  ["ink", "#1F1B18", "Texto principal"],
] as const;

const statuses = [
  ["Pagado", "bg-status-ok"],
  ["Pendiente de pago", "bg-status-warn"],
  ["Cancelado", "bg-status-error"],
  ["En tránsito", "bg-status-info"],
] as const;

export default function DesignSystemPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-20">
      <p className="eyebrow">Uso interno · Fase 1</p>
      <h1 className="mt-4 font-display text-5xl font-medium">Sistema de diseño</h1>
      <p className="mt-4 max-w-2xl text-ink-muted">
        Muestra de los elementos base de la identidad, tomados de la tienda
        física. Los botones de esta página son solo muestras de estilo.
      </p>

      <section className="mt-16">
        <h2 className="eyebrow">Paleta</h2>
        <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
          {palette.map(([name, hex, use]) => (
            <li key={name}>
              <div
                className="aspect-square border border-beige"
                style={{ background: `var(--color-${name})` }}
              />
              <p className="mt-3 text-sm font-semibold">{name}</p>
              <p className="text-sm text-ink-muted">
                {hex} · {use}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16 grid gap-10 border-t border-beige pt-12 lg:grid-cols-2">
        <div>
          <h2 className="eyebrow">Títulos · Cormorant Garamond</h2>
          <p className="mt-6 font-display text-6xl leading-none">Hecho a mano</p>
          <p className="mt-4 font-display text-3xl italic text-ink-muted">
            Fibra de alpaca, tejida en los Andes
          </p>
        </div>
        <div>
          <h2 className="eyebrow">Texto e interfaz · Manrope (texto de ejemplo)</h2>
          <p className="mt-6 text-lg leading-relaxed">
            Chompa de alpaca baby, tejida a mano. Teñido natural. Talla única.
          </p>
          <p className="mt-2 text-sm text-ink-muted tabular-nums">
            SKU QK-CH-0142 · S/ 389.00 · USD 104.00
          </p>
        </div>
      </section>

      <section className="mt-16 border-t border-beige pt-12">
        <h2 className="eyebrow">Botones</h2>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button>Principal</Button>
          <Button variant="secondary">Secundario</Button>
          <Button variant="ghost">Discreto</Button>
          <Button size="lg">POS táctil</Button>
          <Button disabled>Integración pendiente</Button>
        </div>
      </section>

      <section className="mt-16 border-t border-beige pt-12">
        <h2 className="eyebrow">Estados de pedido</h2>
        <ul className="mt-6 flex flex-wrap gap-6">
          {statuses.map(([label, dot]) => (
            <li key={label} className="flex items-center gap-2 text-sm">
              <span className={`size-2 rounded-full ${dot}`} aria-hidden />
              {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16 border-t border-beige pt-12">
        <h2 className="eyebrow">Logotipo y madera</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <div className="flex h-40 items-center justify-center bg-cream">
            <Wordmark />
          </div>
          <div className="wood-slats flex h-40 items-center justify-center">
            <span className="font-display text-3xl tracking-[0.2em] text-warm-white uppercase drop-shadow-[0_0_12px_rgb(201_168_106/0.8)]">
              Qori Kancha
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
