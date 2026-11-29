export const RETURN_STATUS = {
  requested: "En revisión", approved: "Aprobada: envíanos la pieza", received: "Recibimos la pieza", refunded: "Reembolsada", rejected: "No aprobada",
} as const;
export const RETURN_STATUS_ADMIN = {
  requested: "Por revisar", approved: "Aprobada, esperando la pieza", received: "Pieza recibida", refunded: "Reembolsada", rejected: "Rechazada",
} as const;
