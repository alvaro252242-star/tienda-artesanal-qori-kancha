"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../admin/utils";
import { BLOCKS, type BlockKey } from "./blocks";

const isKey = (k: string): k is BlockKey => k in BLOCKS;

export async function saveDraft(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("cms.edit", "/admin/contenido");
  const key = String(formData.get("key"));
  if (!isKey(key)) return { status: "error", message: "Bloque desconocido" };
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("content") ?? ""));
  } catch {
    return { status: "error", message: "Contenido no válido" };
  }
  const parsed = BLOCKS[key].schema.safeParse(raw);
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los campos" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cms_save_draft", {
    p_key: key, p_content: parsed.data, p_note: String(formData.get("note") ?? "").slice(0, 200) || null,
  });
  if (error || !data) return { status: "error", message: dbMessage(error?.message, "No se pudo guardar") };
  revalidatePath("/admin/contenido");
  redirect(`/admin/contenido/${key}?version=${data}&guardado=1`);
}

/** "2026-12-24T08:00" escrito en hora de Lima → instante UTC. */
function limaToIso(local: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const d = new Date(`${local}:00-05:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function publishVersion(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("cms.publish", "/admin/contenido");
  const parsed = z.object({ id: z.uuid(), key: z.string(), mode: z.enum(["now", "schedule"]), at: z.string().optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success || !isKey(parsed.data.key)) return { status: "error", message: "Datos no válidos" };
  const at = parsed.data.mode === "schedule" ? limaToIso(parsed.data.at ?? "") : null;
  if (parsed.data.mode === "schedule" && !at) return { status: "error", message: "Elige fecha y hora" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cms_publish", { p_version: parsed.data.id, p_at: at });
  if (error) return { status: "error", message: dbMessage(error.message) };
  updateTag("cms");
  revalidatePath(`/admin/contenido/${parsed.data.key}`);
  revalidatePath("/admin/contenido");
  return { status: "ok", message: at ? "Programado. Saldrá a la hora indicada (puede tardar unos minutos)." : "Publicado: ya se ve en la web" };
}

export async function unschedule(formData: FormData) {
  await requirePermission("cms.publish", "/admin/contenido");
  const id = String(formData.get("id"));
  const key = String(formData.get("key"));
  if (!z.uuid().safeParse(id).success || !isKey(key)) return;
  const supabase = await createClient();
  await supabase.rpc("cms_unschedule", { p_version: id });
  revalidatePath(`/admin/contenido/${key}`);
  revalidatePath("/admin/contenido");
}
