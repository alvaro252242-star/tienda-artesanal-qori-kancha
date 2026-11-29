"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Vista 360 con fotos reales: se arrastra (mouse o dedo) o se usan las flechas del teclado.
 * Carga los cuadros en segundo plano y muestra el avance mientras tanto.
 */
export function SpinViewer({ frames, alt }: { frames: string[]; alt: string }) {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [playing, setPlaying] = useState(false);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = frames.length;
  const ready = loaded >= n;

  useEffect(() => {
    let alive = true;
    for (const src of frames) {
      const img = new window.Image();
      img.onload = img.onerror = () => alive && setLoaded((c) => c + 1);
      img.src = src;
    }
    return () => {
      alive = false;
    };
  }, [frames]);

  useEffect(() => {
    if (!playing || !ready) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % n), 110);
    return () => window.clearInterval(t);
  }, [playing, ready, n]);

  const step = (d: number) => setIndex((i) => (((i + d) % n) + n) % n);

  function onMove(e: React.PointerEvent) {
    if (!drag.current || !box.current) return;
    const perFrame = Math.max(4, box.current.clientWidth / n);
    const delta = Math.round((e.clientX - drag.current.x) / perFrame);
    setIndex((((drag.current.start - delta) % n) + n) % n);
  }

  return (
    <figure className="space-y-3">
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label={`Vista 360 de ${alt}`}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={index + 1}
        aria-valuetext={`Ángulo ${index + 1} de ${n}`}
        className="relative aspect-square cursor-grab touch-pan-y select-none overflow-hidden bg-cream outline-none focus-visible:ring-2 focus-visible:ring-brown active:cursor-grabbing"
        onPointerDown={(e) => {
          setPlaying(false);
          drag.current = { x: e.clientX, start: index };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); step(-1); }
          if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); step(1); }
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={frames[index]} alt={`${alt}, ángulo ${index + 1} de ${n}`} draggable={false} className="size-full object-contain" />
        {!ready && (
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-beige">
            <div className="h-full bg-brown transition-[width] duration-300" style={{ width: `${Math.round((loaded / n) * 100)}%` }} />
          </div>
        )}
      </div>
      <figcaption className="flex items-center justify-between gap-4 text-xs text-ink-muted">
        <span>{ready ? "Arrastra la foto para girar la pieza" : `Cargando vista 360… ${Math.round((loaded / n) * 100)}%`}</span>
        <button type="button" disabled={!ready} onClick={() => setPlaying((p) => !p)} className="text-brown underline underline-offset-4 disabled:opacity-40">
          {playing ? "Detener" : "Girar sola"}
        </button>
      </figcaption>
    </figure>
  );
}
