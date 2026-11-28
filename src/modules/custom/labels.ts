export type CustomStatus =
  | "received" | "in_review" | "needs_info" | "quote_sent" | "awaiting_approval" | "awaiting_deposit" | "approved"
  | "in_production" | "quality_check" | "finished" | "preparing_shipment" | "shipped" | "delivered" | "cancelled";

/** Como lo ve el cliente. */
export const CUSTOM_STATUS: Record<CustomStatus, string> = {
  received: "Recibida", in_review: "En revisión", needs_info: "Necesitamos información", quote_sent: "Cotización enviada",
  awaiting_approval: "Esperando tu aprobación", awaiting_deposit: "Esperando anticipo", approved: "Aprobada",
  in_production: "En producción", quality_check: "Control de calidad", finished: "Terminada",
  preparing_shipment: "Preparando envío", shipped: "Enviada", delivered: "Entregada", cancelled: "Cancelada",
};

/** Como lo ve el taller. */
export const CUSTOM_STATUS_ADMIN: Record<CustomStatus, string> = {
  ...CUSTOM_STATUS,
  received: "Nueva", needs_info: "Esperando información del cliente", awaiting_approval: "Esperando aprobación del diseño",
};

/** Pasos que se muestran al cliente como línea de tiempo. */
export const CUSTOM_STEPS: CustomStatus[] = ["received", "in_review", "quote_sent", "approved", "in_production", "finished", "delivered"];

export const QUOTE_STATUS: Record<string, string> = {
  draft: "Borrador", sent: "Enviada", accepted: "Aceptada", rejected: "Rechazada", expired: "Vencida", superseded: "Reemplazada",
};
export const PROPOSAL_STATUS: Record<string, string> = {
  draft: "Borrador", sent: "Enviada", approved: "Aprobada", changes_requested: "Cambios pedidos", rejected: "Rechazada", superseded: "Reemplazada",
};
