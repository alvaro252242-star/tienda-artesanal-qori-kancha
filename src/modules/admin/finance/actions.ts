"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney } from "../utils";
import { EXPENSE_CATEGORIES } from "./categories";


export async function addExpense(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    spentOn: z.iso.date(),
    category: z.enum(Object.keys(EXPENSE_CATEGORIES) as [keyof typeof EXPENSE_CATEGORIES]),
    description: z.string().trim().min(2).max(300),
    currency: z.enum(["PEN", "USD"]),
  }).safeParse(Object.fromEntries(formData));
  const amount = parseMoney(formData.get("amount"));
  if (!parsed.success || !amount) return { status: "error", message: "Completa fecha, categoría, descripción y monto" };
  await requirePermission("finance.manage", "/admin/finanzas");
  const supabase = await createClient();
  const { error } = await supabase.from("expenses").insert({
    spent_on: parsed.data.spentOn, category: parsed.data.category, description: parsed.data.description,
    amount_cents: amount, currency: parsed.data.currency,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath("/admin/finanzas");
  return { status: "ok", message: "Gasto registrado" };
}

export async function deleteExpense(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("finance.manage", "/admin/finanzas");
  const supabase = await createClient();
  const { data, error } = await supabase.from("expenses").delete().eq("id", parsed.data.id).select("id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message, "No se pudo borrar") };
  revalidatePath("/admin/finanzas");
  return { status: "ok", message: "Gasto borrado" };
}
