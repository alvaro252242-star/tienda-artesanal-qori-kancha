"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

const uuid = z.uuid();

export async function addStaff(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    email: z.email().max(200),
    jobTitle: z.string().trim().max(80).optional(),
  }).safeParse({ email: String(formData.get("email") ?? "").trim(), jobTitle: formData.get("jobTitle") ?? undefined });
  if (!parsed.success) return { status: "error", message: "Escribe un correo válido" };
  await requirePermission("users.manage", "/admin/equipo");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_add", { p_email: parsed.data.email, p_position: parsed.data.jobTitle || null });
  if (error || !data) return { status: "error", message: dbMessage(error?.message, "No se pudo dar de alta") };
  revalidatePath("/admin/equipo");
  redirect(`/admin/equipo/${data}?nuevo=1`);
}

export async function saveStaffPermissions(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Trabajador no válido" };
  const keys = formData.getAll("perm").map(String).filter((k) => /^[a-z_]+\.[a-z_]+$/.test(k));
  await requirePermission("users.manage", "/admin/equipo");
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_set_permissions", { p_employee: id.data, p_keys: keys });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudieron guardar los permisos") };
  revalidatePath(`/admin/equipo/${id.data}`);
  revalidatePath("/admin/equipo");
  return { status: "ok", message: "Permisos guardados. Se aplican desde su siguiente página." };
}

export async function setStaffActive(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Trabajador no válido" };
  const active = formData.get("active") === "true";
  await requirePermission("users.manage", "/admin/equipo");
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_set_active", { p_employee: id.data, p_active: active });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/equipo/${id.data}`);
  revalidatePath("/admin/equipo");
  return { status: "ok", message: active ? "Acceso reactivado con sus permisos guardados" : "Acceso desactivado" };
}

export async function updateStaffInfo(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    id: z.uuid(),
    jobTitle: z.string().trim().max(80),
    code: z.string().trim().max(30),
    hiredAt: z.union([z.iso.date(), z.literal("")]),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos" };
  await requirePermission("users.manage", "/admin/equipo");
  const supabase = await createClient();
  const { data, error } = await supabase.from("employees").update({
    position: parsed.data.jobTitle || null, code: parsed.data.code || null, hired_at: parsed.data.hiredAt || null,
  }).eq("id", parsed.data.id).select("id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message) };
  revalidatePath(`/admin/equipo/${parsed.data.id}`);
  revalidatePath("/admin/equipo");
  return { status: "ok", message: "Datos guardados" };
}
