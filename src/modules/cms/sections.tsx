import Image from "next/image";
import Link from "next/link";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { cmsImageUrl } from "@/lib/supabase/public";
import type { Announcement, Custom, Hero } from "./blocks";

/* Secciones de la portada armadas con el contenido editable. Las usa la tienda y la vista previa del panel. */

const heroPieces = ["ceramic", "handbag", "backpack", "textile", "decor", "souvenir"] as const;

export function AnnouncementBar({ a }: { a: Announcement }) {
  if (!a.enabled || !a.text) return null;
  return (
    <div className="bg-ink px-5 py-2 text-center text-xs tracking-[0.08em] text-warm-white">
      {a.text}
      {a.link?.label && (
        <Link href={a.link.href} className="ml-2 underline underline-offset-4 hover:text-beige">{a.link.label}</Link>
      )}
    </div>
  );
}

export function HeroSection({ h }: { h: Hero }) {
  const image = cmsImageUrl(h.imagePath);
  return (
    <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:py-24">
      <div className="reveal lg:col-span-5">
        {h.eyebrow && <p className="eyebrow">{h.eyebrow}</p>}
        <h1 className="mt-6 font-display font-medium uppercase leading-[0.95] text-ink">
          {h.titleSmall && <span className="block text-base tracking-[0.42em] text-ink-muted">{h.titleSmall}</span>}
          <span className="mt-3 block text-6xl tracking-[0.08em] sm:text-7xl">{h.title}</span>
        </h1>
        {h.tagline && <p className="mt-6 font-display text-3xl italic leading-snug text-brown">{h.tagline}</p>}
        {h.intro && <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-muted">{h.intro}</p>}
        <div className="mt-10 flex flex-wrap gap-4">
          {h.primary.label && <Link href={h.primary.href} className={buttonClasses("primary")}>{h.primary.label}</Link>}
          {h.secondary?.label && <Link href={h.secondary.href} className={buttonClasses("secondary")}>{h.secondary.label}</Link>}
        </div>
      </div>
      {image ? (
        <div className="reveal lg:col-span-7">
          <Niche className="aspect-[4/3]">
            <Image src={image} alt={h.imageAlt} fill priority sizes="(min-width: 1024px) 58vw, 100vw" className="object-cover" />
          </Niche>
        </div>
      ) : (
        <div className="reveal grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-7" aria-hidden>
          {heroPieces.map((icon, i) => (
            <Niche key={icon} className={`aspect-[3/4] ${i % 3 === 1 ? "translate-y-6" : ""}`}>
              <CraftIcon name={icon} className="float-slow w-1/2 text-brown" />
            </Niche>
          ))}
        </div>
      )}
    </section>
  );
}

export function CustomSection({ c }: { c: Custom }) {
  return (
    <section className="bg-brown text-warm-white">
      <div className="wood-slats h-3" aria-hidden />
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-5">
          {c.eyebrow && <p className="text-xs tracking-[0.24em] text-beige uppercase">{c.eyebrow}</p>}
          <h2 className="mt-4 font-display text-4xl font-medium leading-tight sm:text-5xl">{c.title}</h2>
          {c.text && <p className="mt-6 max-w-md text-lg leading-relaxed text-beige">{c.text}</p>}
          {c.cta.label && (
            <Link href={c.cta.href}
              className="mt-10 inline-flex h-11 items-center justify-center rounded-xs bg-warm-white px-6 text-xs font-semibold tracking-[0.16em] text-brown uppercase transition-colors hover:bg-beige">
              {c.cta.label}
            </Link>
          )}
        </div>
        <ol className="grid gap-8 sm:grid-cols-2 lg:col-span-7">
          {c.steps.map((s, i) => (
            <li key={i} className="border-t border-warm-white/25 pt-6">
              <span className="font-display text-3xl text-glow">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-2 font-display text-2xl">{s.title}</h3>
              <p className="mt-2 text-beige">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
