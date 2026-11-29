import "server-only";
import { getVercelOidcToken } from "@vercel/oidc";
import { env, integrations } from "@/lib/env";
import type { ImageAIProvider, IntegrationResult } from "@/lib/integrations/types";
import type { AiOperation } from "@/modules/admin/photos/labels";

/**
 * Editor de fotos con IA. El proveedor se elige aquí y el resto de la app solo conoce
 * el contrato `ImageAIProvider`, así que cambiarlo no toca pantallas ni base de datos.
 * La credencial vive solo en el servidor: en Vercel se usa el token OIDC del despliegue
 * (rota solo); fuera de Vercel, AI_GATEWAY_API_KEY. Nunca llega al navegador.
 */

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
export const DEFAULT_IMAGE_MODEL = "google/gemini-2.5-flash-image";
const TIMEOUT_MS = 120_000;

async function gatewayToken() {
  if (env.AI_GATEWAY_API_KEY) return env.AI_GATEWAY_API_KEY;
  try {
    return await getVercelOidcToken();
  } catch {
    return null;
  }
}

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

function parseDataUrl(url: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  return m ? { mimeType: m[1], image: new Uint8Array(Buffer.from(m[2], "base64")) } : null;
}

const vercelGateway: ImageAIProvider = {
  key: "vercel-ai-gateway",
  model: env.AI_IMAGE_MODEL ?? DEFAULT_IMAGE_MODEL,
  isConfigured: () => integrations.aiImages,
  async edit({ image, mimeType, prompt }): Promise<IntegrationResult<{ image: Uint8Array; mimeType: string }>> {
    if (!integrations.aiImages) return { ok: false, reason: "not_configured", message: "El editor IA no está configurado" };
    const token = await gatewayToken();
    if (!token) return { ok: false, reason: "not_configured", message: "Falta la credencial del AI Gateway en el servidor" };
    let res: Response;
    try {
      res = await fetch(GATEWAY_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          model: this.model,
          stream: false,
          modalities: ["text", "image"],
          messages: [{
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${toBase64(image)}` } },
            ],
          }],
        }),
      });
    } catch (e) {
      const timeout = e instanceof Error && e.name === "TimeoutError";
      return { ok: false, reason: "provider_error", message: timeout ? "La IA tardó demasiado; inténtalo de nuevo" : "No se pudo conectar con la IA" };
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const hint = body.includes("customer_verification_required") ? "falta registrar una tarjeta en Vercel → AI Gateway"
        : res.status === 401 || res.status === 403 ? "credencial rechazada"
        : res.status === 402 ? "la cuenta del AI Gateway no tiene saldo"
        : res.status === 429 ? "demasiadas solicitudes, espera un momento" : `error ${res.status}`;
      console.error("[ai-images] gateway", res.status, body.slice(0, 500));
      return { ok: false, reason: "provider_error", message: `La IA no respondió (${hint})` };
    }
    type Out = { choices?: { message?: { content?: string | null; images?: { image_url?: { url?: string } }[] } }[] };
    const data = (await res.json().catch(() => null)) as Out | null;
    const msg = data?.choices?.[0]?.message;
    const url = msg?.images?.find((i) => i.image_url?.url)?.image_url?.url;
    const parsed = url ? parseDataUrl(url) : null;
    if (!parsed) {
      return { ok: false, reason: "provider_error", message: msg?.content ? `La IA no devolvió una imagen: ${msg.content.slice(0, 200)}` : "La IA no devolvió una imagen" };
    }
    return { ok: true, data: parsed };
  },
};

export function imageEditor(): ImageAIProvider {
  return vercelGateway;
}

/** Reglas fijas que acompañan a toda edición: la pieza artesanal no se altera. */
const PRESERVE =
  "This is a real product photo of a handmade Peruvian craft sold in an online store. Edit the photo, do not create a new product. " +
  "Keep the product exactly as it is: same shape, proportions, size, colors, materials, textures, patterns, stitching, painted details and small handmade imperfections. " +
  "Do not add, remove, straighten or redesign any part of the product. Do not add text, logos, watermarks, people or props unless asked. " +
  "Return one photorealistic image with the product fully visible and centered.";

const PROMPTS: Record<Exclude<AiOperation, "custom">, string> = {
  white_background: "Replace only the background with a clean, seamless pure white studio background and a soft, natural contact shadow under the product.",
  beige_background: "Replace only the background with a seamless warm cream/beige (#F3EBDD) studio backdrop with soft, even light and a gentle natural shadow.",
  enhance: "Keep the original background and framing. Only improve exposure, white balance, contrast and sharpness so it looks like a professional catalog photo, without changing any colors of the product.",
  studio_scene: "Place the product on a minimal light natural wood surface with a soft neutral warm backdrop and natural window daylight. Keep the scene simple and premium.",
};

export function buildPrompt(operation: AiOperation, instructions?: string | null) {
  const extra = operation === "custom" ? `Requested change from the shop owner (in Spanish): "${(instructions ?? "").slice(0, 500)}".` : PROMPTS[operation];
  return `${PRESERVE}\n\n${extra}`;
}
