"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

export async function updateCustomer(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    id: z.uuid(),
    fullName: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(40).optional(),
    country: z.union([z.string().trim().length(2), z.literal("")]).optional(),
    segment: z.string().trim().max(60).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos (país en 2 letras, por ejemplo PE)" };
  await requirePermission("customers.manage", "/admin/clientes");
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update({
    full_name: parsed.data.fullName || null, phone: parsed.data.phone || null,
    country: parsed.data.country ? parsed.data.country.toUpperCase() : null, segment: parsed.data.segment || null,
  }).eq("id", parsed.data.id).select("id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message) };
  revalidatePath(`/admin/clientes/${parsed.data.id}`);
  revalidatePath("/admin/clientes");
  return { status: "ok", message: "Cliente actualizado" };
}
