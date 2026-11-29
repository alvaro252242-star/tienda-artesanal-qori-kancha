import "server-only";
import { z } from "zod";

/**
 * Variables de entorno del servidor. Nunca importar este archivo desde un
 * componente de cliente: `server-only` hace fallar la compilación si ocurre.
 * Las variables opcionales activan integraciones cuando existen; si faltan,
 * la integración se muestra como "pendiente", nunca como funcionando.
 */
const serverSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  MERCADOPAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MERCADOPAGO_WEBHOOK_SECRET: z.string().min(1).optional(),
  AI_IMAGE_PROVIDER: z.enum(["vercel-ai-gateway", "off"]).optional(),
  AI_IMAGE_MODEL: z.string().min(3).optional(),
  AI_GATEWAY_API_KEY: z.string().min(1).optional(),
  VERCEL: z.string().optional(),
  CRON_SECRET: z.string().min(16).optional(),
});

export const env = serverSchema.parse(process.env);

export const integrations = {
  supabase: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  email: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
  mercadopago: Boolean(env.MERCADOPAGO_ACCESS_TOKEN && env.MERCADOPAGO_WEBHOOK_SECRET),
  // En Vercel el Gateway se autentica solo (token OIDC del despliegue); fuera de Vercel hace falta AI_GATEWAY_API_KEY.
  aiImages: env.AI_IMAGE_PROVIDER !== "off" && Boolean(env.AI_GATEWAY_API_KEY || env.VERCEL === "1"),
} as const;
