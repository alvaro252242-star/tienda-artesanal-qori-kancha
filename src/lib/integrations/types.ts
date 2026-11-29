/**
 * Contratos de integraciones externas (ver docs/02-arquitectura.md).
 * Cada proveedor implementa una interfaz; la app depende solo del contrato.
 * Un adaptador sin credenciales devuelve { ok: false, reason: "not_configured" }
 * para que la interfaz muestre "Integración pendiente" y nunca simule éxito.
 */

export type IntegrationResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "not_configured" | "provider_error" | "invalid_input"; message: string };

export interface Adapter {
  readonly key: string;
  isConfigured(): boolean;
}

/** Montos siempre en céntimos, con código ISO de moneda. */
export type Money = { amountCents: number; currency: "PEN" | "USD" | "EUR" };

// Pagos ------------------------------------------------------------------
export type PaymentStatus =
  | "pending"
  | "pending_verification"
  | "approved"
  | "rejected"
  | "refunded";

export interface PaymentProvider extends Adapter {
  readonly isTestMode: boolean;
  createPayment(input: {
    orderId: string;
    amount: Money;
    customerEmail: string;
    returnUrl: string;
  }): Promise<IntegrationResult<{ providerPaymentId: string; redirectUrl?: string }>>;
  /** Verifica la firma del webhook y devuelve el evento normalizado. */
  parseWebhook(request: Request): Promise<
    IntegrationResult<{ eventId: string; providerPaymentId: string; status: PaymentStatus }>
  >;
  refund(providerPaymentId: string, amount?: Money): Promise<IntegrationResult<{ refundId: string }>>;
}

// Correo -----------------------------------------------------------------
export interface EmailProvider extends Adapter {
  send(message: {
    to: string;
    subject: string;
    html: string;
    text: string;
    idempotencyKey: string;
  }): Promise<IntegrationResult<{ messageId: string }>>;
}

// IA de imágenes -----------------------------------------------------------
// Implementación real en src/lib/ai-images (hoy: Vercel AI Gateway).
export interface ImageAIProvider extends Adapter {
  readonly model: string;
  /** Recibe el original (que nunca se modifica) y devuelve una imagen nueva como propuesta. */
  edit(input: { image: Uint8Array; mimeType: string; prompt: string }): Promise<
    IntegrationResult<{ image: Uint8Array; mimeType: string }>
  >;
}

// Envíos -------------------------------------------------------------------
export interface ShippingCarrier extends Adapter {
  quote(input: {
    originCountry: string;
    destinationCountry: string;
    weightGrams: number;
  }): Promise<IntegrationResult<{ service: string; price: Money; etaDays: [number, number] }[]>>;
  track(trackingNumber: string): Promise<
    IntegrationResult<{ status: string; occurredAt: string; description: string }[]>
  >;
}

// Comprobantes electrónicos -------------------------------------------------
export interface InvoiceProvider extends Adapter {
  issue(input: {
    orderId: string;
    type: "boleta" | "factura";
  }): Promise<IntegrationResult<{ series: string; number: string; pdfUrl: string }>>;
}
