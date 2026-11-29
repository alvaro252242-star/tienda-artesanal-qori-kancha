export const MOVEMENT_LABEL: Record<string, string> = {
  purchase: "Ingreso", production_in: "Producción", sale_online: "Venta online", sale_pos: "Venta en tienda", return: "Devolución",
  adjustment: "Ajuste", transfer_out: "Transferencia (salida)", transfer_in: "Transferencia (entrada)", count_correction: "Conteo",
};

export const COUNT_STATUS: Record<string, string> = { open: "En curso", applied: "Aplicado", cancelled: "Cancelado" };

export const LOCATION_KIND: Record<string, string> = { store: "Tienda", warehouse: "Almacén", workshop: "Taller" };

export type StockRow = {
  variant_id: string; product_id: string; product_name: string; variant_title: string | null; sku: string; barcode: string | null;
  product_status: string; location_id: string; location_code: string; location_name: string;
  on_hand: number; reserved: number; available: number; min_stock: number; total_available: number;
};
