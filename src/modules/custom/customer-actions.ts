"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "@/modules/admin/utils";

function refresh(id: string) {
  revalidatePath(`/cuenta/personalizados/${id}`);
  revalidatePath(`/admin/personalizados/${id}`);
  revalidatePath("/cuenta");
}

export async function customerMessage(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), body: z.string().trim().min(1).max(5000) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Escribe tu mensaje" };
  const me = await requireUser("/cuenta");
  const supabase = await createClient();
  const { error } = await supabase.from("custom_request_messages").insert({ request_id: parsed.data.requestId, body: parsed.data.body, author_id: me.userId });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo enviar el mensaje.") };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Mensaje enviado. Te responderemos pronto." };
}

export async function answerQuote(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    requestId: z.uuid(), quoteId: z.uuid(), decision: z.enum(["accept", "reject"]), comment: z.string().trim().max(1000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requireUser("/cuenta");
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_custom_quote", {
    p_quote: parsed.data.quoteId, p_accept: parsed.data.decision === "accept", p_comment: parsed.data.comment || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo registrar tu respuesta.") };
  refresh(parsed.data.requestId);
  return { status: "ok", message: parsed.data.decision === "accept" ? "¡Cotización aceptada!" : "Gracias, revisaremos tu comentario." };
}

export async function answerProposal(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    requestId: z.uuid(), proposalId: z.uuid(), decision: z.enum(["approved", "changes_requested", "rejected"]),
    comment: z.string().trim().max(1000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  if (parsed.data.decision === "changes_requested" && !parsed.data.comment) return { status: "error", message: "Cuéntanos qué cambios quieres" };
  await requireUser("/cuenta");
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_design_proposal", {
    p_proposal: parsed.data.proposalId, p_decision: parsed.data.decision, p_comment: parsed.data.comment || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo registrar tu respuesta.") };
  refresh(parsed.data.requestId);
  return { status: "ok", message: parsed.data.decision === "approved" ? "Diseño aprobado. ¡Gracias!" : "Recibimos tu respuesta." };
}

export async function payCustomOrder(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), orderId: z.uuid(), method: z.string().min(2).max(30), operationCode: z.string().trim().min(4).max(40) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Escribe el número de operación" };
  await requireUser("/cuenta");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_custom_payment", {
    p_order: parsed.data.orderId, p_method: parsed.data.method, p_operation_code: parsed.data.operationCode,
  });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo informar el pago.") };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Recibimos tu aviso de pago. Lo verificamos y te confirmamos por aquí." };
}
