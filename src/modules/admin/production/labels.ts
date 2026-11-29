export type ProductionStatus = "planned" | "in_progress" | "quality_check" | "done" | "cancelled";

export const PRODUCTION_STATUS: Record<ProductionStatus, string> = {
  planned: "Planificada", in_progress: "En taller", quality_check: "Control de calidad", done: "Terminada", cancelled: "Cancelada",
};

export const PRODUCTION_STEPS: ProductionStatus[] = ["planned", "in_progress", "quality_check", "done"];

/** Siguientes pasos que puede dar quien gestiona producción (la aprobación final va aparte). */
export const PRODUCTION_NEXT: Record<ProductionStatus, { to: ProductionStatus; label: string }[]> = {
  planned: [{ to: "in_progress", label: "Empezar en el taller" }],
  in_progress: [{ to: "quality_check", label: "Pasar a control de calidad" }],
  quality_check: [{ to: "in_progress", label: "Devolver al taller" }],
  done: [],
  cancelled: [],
};
