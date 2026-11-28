import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Excluye archivos estáticos e imágenes.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|referencias/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
