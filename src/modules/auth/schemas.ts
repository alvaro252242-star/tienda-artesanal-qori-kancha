import { z } from "zod";

export const signInSchema = z.object({
  email: z.email("Escribe un correo válido").max(254),
  password: z.string().min(1, "Escribe tu contraseña").max(128),
});

export const passwordSchema = z
  .string()
  .min(10, "Usa al menos 10 caracteres")
  .max(128, "Máximo 128 caracteres")
  .regex(/[A-Za-zÁÉÍÓÚáéíóúñÑ]/, "Incluye al menos una letra")
  .regex(/\d/, "Incluye al menos un número");

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Escribe tu nombre").max(160),
  email: z.email("Escribe un correo válido").max(254),
  password: passwordSchema,
});

export const resetSchema = z.object({ email: z.email("Escribe un correo válido").max(254) });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Las contraseñas no coinciden", path: ["confirm"] });

/** Solo permite volver a rutas internas (evita redirecciones abiertas). */
export function safeNext(value: FormDataEntryValue | string | null | undefined, fallback = "/cuenta") {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : fallback;
}
