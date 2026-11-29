import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BLOCKS, type BlockKey, parseBlock } from "@/modules/cms/blocks";
import { AnnouncementBar, CustomSection, HeroSection } from "@/modules/cms/sections";

export const metadata: Metadata = { title: "Vista previa", robots: { index: false } };

async function Preview({ params }: PageProps<"/admin/contenido/vista-previa/[id]">) {
  const { id } = await params;
  const me = await requireStaff("/admin/contenido");
  if (!me.permissions.includes("cms.edit") && !me.permissions.includes("cms.publish")) forbidden();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: v } = await supabase.from("cms_versions").select("block_key, content").eq("id", id).maybeSingle();
  if (!v || !(v.block_key in BLOCKS)) notFound();
  const key = v.block_key as BlockKey;
  return (
    <div className="flex-1">
      <div className="flex items-center justify-between gap-4 bg-wood px-5 py-2 text-sm text-warm-white">
        <span>Vista previa: {BLOCKS[key].label} (aún no publicada)</span>
        <Link href={`/admin/contenido/${key}?version=${id}`} className="underline underline-offset-4">Volver al editor</Link>
      </div>
      {key === "announcement" && <AnnouncementBar a={{ ...parseBlock("announcement", v.content), enabled: true }} />}
      {key === "home_hero" && <HeroSection h={parseBlock("home_hero", v.content)} />}
      {key === "home_custom" && <CustomSection c={parseBlock("home_custom", v.content)} />}
      {key === "home_sections" && (() => {
        const s = parseBlock("home_sections", v.content);
        return (
          <div className="mx-auto max-w-7xl space-y-16 px-5 py-16 sm:px-8">
            <div><p className="eyebrow">{s.categoriesEyebrow}</p><h2 className="mt-3 font-display text-5xl font-medium">{s.categoriesTitle}</h2></div>
            <div><p className="eyebrow">{s.latestEyebrow}</p><h2 className="mt-3 font-display text-5xl font-medium">{s.latestTitle}</h2></div>
          </div>
        );
      })()}
    </div>
  );
}

export default function Page(props: PageProps<"/admin/contenido/vista-previa/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Preview {...props} /></Suspense>;
}
