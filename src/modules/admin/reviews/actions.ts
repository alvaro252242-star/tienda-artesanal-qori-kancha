"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

export async function moderateReview(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), status: z.enum(["approved", "hidden"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("catalog.manage", "/admin/resenas");
  const supabase = await createClient();
  const { data, error } = await supabase.from("reviews").update({ status: parsed.data.status }).eq("id", parsed.data.id).select("product_id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message) };
  updateTag(`reviews-${data[0].product_id}`);
  revalidatePath("/admin/resenas");
  return { status: "ok", message: parsed.data.status === "approved" ? "Publicada" : "Oculta" };
}
