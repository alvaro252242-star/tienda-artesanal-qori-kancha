"use server";

import { z } from "zod";
import { getAccess } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type CustomRequestState = {
  status: "idle" | "error" | "created";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  request?: { id: string; number: string };
};

const schema = z.object({
  categoryId: z.union([z.uuid(), z.literal("")]).optional(),
  productKind: z.string().trim().min(2, { error: "Cuéntanos qué pieza quieres" }).max(160),
  description: z.string().trim().min(10, { error: "Describe tu idea con al menos 10 caracteres" }).max(5000),
  colors: z.string().trim().max(500).optional(),
  dimensions: z.string().trim().max(500).optional(),
  materials: z.string().trim().max(500).optional(),
  quantity: z.coerce.number({ error: "Indica la cantidad" }).int().min(1, { error: "Mínimo 1" }).max(100000),
  personalizationText: z.string().trim().max(1000).optional(),
  desiredDate: z
    .union([z.iso.date({ error: "Fecha no válida" }), z.literal("")])
    .optional()
    .refine((d) => !d || new Date(d) >= new Date(new Date().toDateString()), { error: "La fecha debe ser futura" }),
  extraDetails: z.string().trim().max(5000).optional(),
});

/** Crea la solicitud (estado "recibida"). Los archivos se suben después, directo a Storage, a su carpeta privada. */
export async function createCustomRequest(_: CustomRequestState, formData: FormData): Promise<CustomRequestState> {
  const access = await getAccess();
  if (!access) return { status: "error", message: "Ingresa a tu cuenta para enviar la solicitud." };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: "Revisa los datos marcados.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const d = parsed.data;
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("id").eq("profile_id", access.userId).maybeSingle();
  if (!customer) return { status: "error", message: "Tu cuenta no tiene ficha de cliente. Escríbenos para ayudarte." };

  const { data, error } = await supabase
    .from("custom_requests")
    .insert({
      customer_id: customer.id,
      category_id: d.categoryId || null,
      product_kind: d.productKind,
      description: d.description,
      colors: d.colors || null,
      dimensions: d.dimensions || null,
      materials: d.materials ? d.materials.split(",").map((m) => m.trim()).filter(Boolean).slice(0, 20) : [],
      quantity: d.quantity,
      personalization_text: d.personalizationText || null,
      desired_date: d.desiredDate || null,
      extra_details: d.extraDetails || null,
    })
    .select("id, number")
    .single();
  if (error || !data) {
    if (error?.message.includes("varias solicitudes")) return { status: "error", message: error.message };
    console.error("[personalizados] crear:", error?.message);
    return { status: "error", message: "No pudimos enviar tu solicitud. Inténtalo de nuevo." };
  }
  return { status: "created", request: { id: data.id, number: data.number } };
}
