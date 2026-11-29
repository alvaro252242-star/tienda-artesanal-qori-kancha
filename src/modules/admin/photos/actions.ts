"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { buildPrompt, imageEditor } from "@/lib/ai-images";
import { requirePermission } from "@/lib/auth/session";
import { integrations } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";
import { AI_MAX_MB, AI_OPERATIONS, type AiOperation, ORIGINAL_TYPES, SPIN_MAX_FRAMES } from "./labels";

function refresh(productId: string) {
  updateTag("products");
  revalidatePath(`/admin/productos/${productId}`);
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const uuid = z.uuid();

/** Registra una foto original ya subida por el navegador al bucket privado "originals". Nunca se modifica después. */
export async function registerOriginal(productId: string, path: string, size: { width: number; height: number }) {
  await requirePermission("catalog.upload", "/admin/productos");
  if (!uuid.safeParse(productId).success || !path.startsWith(`products/${productId}/`) || path.includes("..")) {
    return { ok: false, message: "Ruta de foto no válida" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("product_images").insert({
    product_id: productId, kind: "original", storage_bucket: "originals", storage_path: path,
    width: size.width || null, height: size.height || null,
  });
  if (error) return { ok: false, message: dbMessage(error.message, "No se pudo registrar la foto") };
  refresh(productId);
  return { ok: true };
}

async function loadOriginal(imageId: string) {
  const supabase = await createClient();
  const { data: img } = await supabase.from("product_images")
    .select("id, product_id, storage_bucket, storage_path, kind, alt").eq("id", imageId).maybeSingle();
  if (!img || img.kind !== "original") return { supabase, img: null, file: null };
  const { data: file } = await supabase.storage.from("originals").download(img.storage_path);
  return { supabase, img, file };
}

/** Pasa un original tal cual al catálogo (sin IA): se copia, el original queda intacto. */
export async function publishOriginal(_: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requirePermission("catalog.manage", "/admin/productos");
  const imageId = String(formData.get("imageId"));
  if (!uuid.safeParse(imageId).success) return { status: "error", message: "Foto no válida" };
  const { supabase, img, file } = await loadOriginal(imageId);
  if (!img || !file) return { status: "error", message: "No se encontró la foto original" };
  if (!EXT[file.type]) return { status: "error", message: "Ese formato no se puede mostrar en la tienda" };
  if (file.size > 10 * 1024 * 1024) return { status: "error", message: "La tienda acepta fotos de hasta 10 MB; usa el editor IA o sube una versión más liviana" };
  const path = `products/${img.product_id}/${crypto.randomUUID()}.${EXT[file.type]}`;
  const up = await supabase.storage.from("catalog").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (up.error) return { status: "error", message: "No se pudo copiar la foto al catálogo" };
  const { data: last } = await supabase.from("product_images").select("position").eq("product_id", img.product_id)
    .eq("kind", "catalog").order("position", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase.from("product_images").insert({
    product_id: img.product_id, kind: "catalog", storage_bucket: "catalog", storage_path: path, source_image_id: img.id,
    alt: img.alt, position: (last?.position ?? -1) + 1,
  }).select("id").single();
  if (error || !data) {
    await supabase.storage.from("catalog").remove([path]);
    return { status: "error", message: dbMessage(error?.message, "No se pudo registrar la foto") };
  }
  await supabase.from("product_images").update({ approved_by: me.userId, approved_at: new Date().toISOString() }).eq("id", data.id);
  refresh(img.product_id);
  return { status: "ok", message: "La foto ya está en la tienda" };
}

/** Edita un original con IA. El resultado queda como propuesta privada hasta que alguien lo apruebe. */
export async function runAiEdit(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("ai_images.use", "/admin/productos");
  if (!integrations.aiImages) return { status: "error", message: "El editor IA no está activado en el servidor" };
  const imageId = String(formData.get("imageId"));
  const operation = String(formData.get("operation")) as AiOperation;
  const instructions = String(formData.get("instructions") ?? "").trim().slice(0, 500);
  if (!uuid.safeParse(imageId).success) return { status: "error", message: "Foto no válida" };
  if (!(operation in AI_OPERATIONS)) return { status: "error", message: "Elige qué quieres hacer con la foto" };
  if (operation === "custom" && instructions.length < 5) return { status: "error", message: "Describe el cambio que quieres" };

  const { supabase, img, file } = await loadOriginal(imageId);
  if (!img || !file) return { status: "error", message: "No se encontró la foto original" };
  if (!ORIGINAL_TYPES.includes(file.type)) return { status: "error", message: "La IA acepta JPG, PNG o WEBP" };
  if (file.size > AI_MAX_MB * 1024 * 1024) return { status: "error", message: `Para la IA usa una foto de hasta ${AI_MAX_MB} MB` };

  const editor = imageEditor();
  const { data: jobId, error: jobError } = await supabase.rpc("create_ai_image_job", {
    p_source: img.id, p_operation: operation, p_instructions: instructions || null, p_provider: editor.key, p_model: editor.model,
  });
  if (jobError || !jobId) return { status: "error", message: dbMessage(jobError?.message, "No se pudo iniciar la edición") };

  const fail = async (message: string) => {
    await supabase.rpc("finish_ai_image_job", { p_job: jobId, p_result_path: null, p_error: message });
    refresh(img.product_id);
    return { status: "error", message } as ActionState;
  };

  const result = await editor.edit({
    image: new Uint8Array(await file.arrayBuffer()), mimeType: file.type, prompt: buildPrompt(operation, instructions),
  });
  if (!result.ok) return fail(result.message);
  const ext = EXT[result.data.mimeType] ?? "png";
  const path = `products/${img.product_id}/ai/${jobId}.${ext}`;
  const up = await supabase.storage.from("processed").upload(path, result.data.image, { contentType: result.data.mimeType });
  if (up.error) return fail("No se pudo guardar la propuesta");
  const { error } = await supabase.rpc("finish_ai_image_job", { p_job: jobId, p_result_path: path, p_error: null });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo guardar la propuesta") };
  refresh(img.product_id);
  return { status: "ok", message: "Propuesta lista: revísala abajo antes de publicarla" };
}

/** Aprobación humana: la propuesta se copia al catálogo público, marcada como retocada con IA. */
export async function reviewAiJob(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("catalog.manage", "/admin/productos");
  const jobId = String(formData.get("jobId"));
  const approve = formData.get("decision") === "approve";
  const alt = String(formData.get("alt") ?? "").trim().slice(0, 200);
  if (!uuid.safeParse(jobId).success) return { status: "error", message: "Propuesta no válida" };
  const supabase = await createClient();
  const { data: job } = await supabase.from("ai_image_jobs").select("id, product_id, status, result_path").eq("id", jobId).maybeSingle();
  if (!job || job.status !== "ready" || !job.result_path) return { status: "error", message: "Esta propuesta ya fue revisada" };

  if (!approve) {
    const { error } = await supabase.rpc("review_ai_image_job", { p_job: jobId, p_approve: false });
    if (error) return { status: "error", message: dbMessage(error.message) };
    refresh(job.product_id);
    return { status: "ok", message: "Propuesta descartada" };
  }
  const { data: file } = await supabase.storage.from("processed").download(job.result_path);
  if (!file) return { status: "error", message: "No se encontró la propuesta" };
  const type = EXT[file.type] ? file.type : "image/png";
  const path = `products/${job.product_id}/ia-${job.id}.${EXT[type]}`;
  const up = await supabase.storage.from("catalog").upload(path, file, { contentType: type, cacheControl: "31536000" });
  if (up.error) return { status: "error", message: "No se pudo copiar la foto al catálogo" };
  const { error } = await supabase.rpc("review_ai_image_job", { p_job: jobId, p_approve: true, p_catalog_path: path, p_alt: alt || null });
  if (error) {
    await supabase.storage.from("catalog").remove([path]);
    return { status: "error", message: dbMessage(error.message) };
  }
  refresh(job.product_id);
  return { status: "ok", message: "Foto aprobada: ya está en la tienda" };
}

/** Registra los cuadros de la vista 360 (fotos reales ya subidas a catalog/products/<id>/360/). Reemplaza la vista anterior. */
export async function registerSpin(productId: string, paths: string[]) {
  const me = await requirePermission("catalog.manage", "/admin/productos");
  if (!uuid.safeParse(productId).success) return { ok: false, message: "Producto no válido" };
  const prefix = `products/${productId}/360/`;
  if (paths.length > SPIN_MAX_FRAMES || paths.some((p) => !p.startsWith(prefix) || p.includes(".."))) {
    return { ok: false, message: "Rutas de fotos no válidas" };
  }
  const supabase = await createClient();
  const { data: old } = await supabase.from("product_images").select("id, storage_path").eq("product_id", productId).eq("kind", "angle_360");
  const now = new Date().toISOString();
  const { error } = await supabase.from("product_images").insert(paths.map((p, i) => ({
    product_id: productId, kind: "angle_360", storage_bucket: "catalog", storage_path: p, position: i,
  })));
  if (error) return { ok: false, message: dbMessage(error.message, "No se pudieron registrar las fotos") };
  await supabase.from("product_images").update({ approved_by: me.userId, approved_at: now })
    .eq("product_id", productId).eq("kind", "angle_360").in("storage_path", paths);
  if (old?.length) await removeImages(supabase, old);
  refresh(productId);
  return { ok: true };
}

async function removeImages(supabase: Awaited<ReturnType<typeof createClient>>, rows: { id: string; storage_path: string }[]) {
  await supabase.from("product_images").delete().in("id", rows.map((r) => r.id));
  await supabase.storage.from("catalog").remove(rows.map((r) => r.storage_path));
}

export async function clearSpin(formData: FormData) {
  await requirePermission("catalog.manage", "/admin/productos");
  const productId = String(formData.get("productId"));
  if (!uuid.safeParse(productId).success) return;
  const supabase = await createClient();
  const { data: rows } = await supabase.from("product_images").select("id, storage_path").eq("product_id", productId).eq("kind", "angle_360");
  if (rows?.length) await removeImages(supabase, rows);
  refresh(productId);
}
