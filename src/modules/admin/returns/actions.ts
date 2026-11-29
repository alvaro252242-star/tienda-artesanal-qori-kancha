"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

export async function resolveReturn(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    id: z.uuid(), status: z.enum(["approved", "rejected", "received", "refunded"]), note: z.string().trim().max(1000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("returns.manage", "/admin/devoluciones");
  const restock = formData.get("restock") === "on";
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_return", {
    p_return: parsed.data.id, p_status: parsed.data.status, p_note: parsed.data.note || null, p_restock: restock,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  if (restock) updateTag("products");
  revalidatePath("/admin/devoluciones");
  return { status: "ok", message: "Devolución actualizada" };
}
