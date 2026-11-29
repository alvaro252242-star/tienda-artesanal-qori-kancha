"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Solo enlaces internos: un aviso nunca lleva fuera de la tienda. */
function safeLink(link: string | null | undefined, fallback: string) {
  return link && /^\/[^/\\]/.test(link) ? link : fallback;
}

/** Marca un aviso como leído y abre su enlace. */
export async function openNotification(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const back = safeLink(String(formData.get("back") ?? ""), "/cuenta");
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("link").eq("id", id).maybeSingle();
  if (data) await supabase.rpc("mark_notification_read", { p_id: id });
  revalidatePath(back);
  redirect(safeLink(data?.link, back));
}

export async function markAllRead(formData: FormData) {
  const back = safeLink(String(formData.get("back") ?? ""), "/cuenta");
  const supabase = await createClient();
  await supabase.rpc("mark_all_notifications_read");
  revalidatePath(back);
  redirect(back);
}
