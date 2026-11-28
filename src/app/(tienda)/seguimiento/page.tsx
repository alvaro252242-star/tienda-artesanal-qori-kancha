import type { Metadata } from "next";
import Link from "next/link";
import { TrackForm } from "@/modules/orders/track-form";

export const metadata: Metadata = { title: "Seguimiento de pedido" };

export default function TrackPage() {
  return (
    <div className="mx-auto max-w-xl px-5 py-12 sm:px-8 lg:py-20">
      <h1 className="font-display text-5xl font-medium">Sigue tu pedido</h1>
      <p className="mt-4 text-ink-muted">
        Usa el número y el código de seguimiento que te mostramos al comprar.
        Si compraste con tu cuenta, también lo ves en <Link href="/cuenta" className="text-brown underline underline-offset-4">Mi cuenta</Link>.
      </p>
      <div className="mt-10"><TrackForm /></div>
    </div>
  );
}
