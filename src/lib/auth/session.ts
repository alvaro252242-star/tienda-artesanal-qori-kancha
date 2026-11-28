import "server-only";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "owner" | "staff" | "customer";

export type Access = {
  userId: string;
  email: string | null;
  fullName: string | null;
  roles: AppRole[];
  permissions: string[];
  isOwner: boolean;
  isStaff: boolean;
};

/**
 * Sesión y permisos del usuario actual, una vez por petición.
 * Los permisos salen de la base (función my_permissions), la misma fuente que usa RLS.
 */
export const getAccess = cache(async (): Promise<Access | null> => {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const [{ data: roles }, { data: permissions }, { data: profile }] = await Promise.all([
    supabase.rpc("my_roles"),
    supabase.rpc("my_permissions"),
    supabase.from("profiles").select("full_name").eq("id", claims.sub).maybeSingle(),
  ]);
  const roleList = (roles ?? []) as AppRole[];
  return {
    userId: claims.sub,
    email: (claims.email as string | undefined) ?? null,
    fullName: profile?.full_name ?? null,
    roles: roleList,
    permissions: (permissions ?? []) as string[],
    isOwner: roleList.includes("owner"),
    isStaff: roleList.includes("owner") || roleList.includes("staff"),
  };
});

export async function requireUser(next = "/cuenta") {
  const access = await getAccess();
  if (!access) redirect(`/ingresar?siguiente=${encodeURIComponent(next)}`);
  return access;
}

export async function requireStaff(next: string) {
  const access = await requireUser(next);
  if (!access.isStaff) forbidden();
  return access;
}

export async function requireOwner(next: string) {
  const access = await requireUser(next);
  if (!access.isOwner) forbidden();
  return access;
}

export async function requirePermission(permission: string, next: string) {
  const access = await requireUser(next);
  if (!access.permissions.includes(permission)) forbidden();
  return access;
}
