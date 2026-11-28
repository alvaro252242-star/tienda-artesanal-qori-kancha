"use server";

import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { newPasswordSchema, resetSchema, safeNext, signInSchema, signUpSchema } from "./schemas";

export type FormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const notConfigured: FormState = {
  status: "error",
  message: "El inicio de sesión todavía no está conectado (falta configurar Supabase en el servidor).",
};

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Confirma tu correo antes de ingresar. Revisa tu bandeja de entrada.";
  if (m.includes("rate limit") || m.includes("too many")) return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
  if (m.includes("weak") || m.includes("pwned")) return "Esa contraseña no es segura. Elige otra.";
  if (m.includes("fetch failed") || m.includes("network")) return "No pudimos conectar con el servidor. Inténtalo en unos minutos.";
  if (m.includes("same") && m.includes("password")) return "La nueva contraseña debe ser distinta de la anterior.";
  return "No pudimos completar la operación. Inténtalo de nuevo.";
}

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return notConfigured;
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { status: "error", message: translateAuthError(error.message) };
  redirect(safeNext(formData.get("siguiente")));
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return notConfigured;
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${siteUrl()}/auth/confirm?siguiente=/cuenta`,
    },
  });
  if (error) return { status: "error", message: translateAuthError(error.message) };
  // Mismo mensaje exista o no la cuenta, para no revelar qué correos están registrados.
  return { status: "success", message: "Te enviamos un correo para confirmar tu cuenta. Ábrelo para terminar el registro." };
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return notConfigured;
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?siguiente=/cuenta/nueva-contrasena`,
  });
  return { status: "success", message: "Si el correo está registrado, recibirás un enlace para crear una nueva contraseña." };
}

export async function updatePassword(_: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return notConfigured;
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: "error", message: translateAuthError(error.message) };
  return { status: "success", message: "Tu contraseña se actualizó." };
}

export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
