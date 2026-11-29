"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { addStaff, saveStaffPermissions, setStaffActive, updateStaffInfo } from "./actions";
import { BASE_PERMISSIONS, PERMISSION_MODULES, type Permission } from "./labels";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export function AddStaffForm() {
  const [state, action, pending] = useActionState(addStaff, idle);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
      <label className="block text-sm font-medium">Correo con el que se registró en la tienda
        <input name="email" type="email" required autoComplete="off" placeholder="nombre@correo.com" className={input} />
      </label>
      <label className="block text-sm font-medium">Puesto (opcional)
        <input name="jobTitle" maxLength={80} placeholder="Vendedora, almacén…" className={input} />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Agregando…" : "Agregar al equipo"}</Button>
      <div className="sm:col-span-3"><Status state={state} /></div>
    </form>
  );
}

export function PermissionsForm({ employeeId, permissions, granted, canSensitive, locked }: {
  employeeId: string; permissions: Permission[]; granted: string[]; canSensitive: boolean; locked?: string;
}) {
  const [state, action, pending] = useActionState(saveStaffPermissions, idle);
  const [selected, setSelected] = useState(() => new Set(granted));
  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  const groups = PERMISSION_MODULES.map((m) => ({ ...m, items: permissions.filter((p) => p.module === m.key) })).filter((g) => g.items.length);

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="id" value={employeeId} />
      {locked && <p className="border-l-2 border-status-warn bg-cream px-4 py-3 text-sm">{locked}</p>}
      <div className="grid gap-6 md:grid-cols-2">
        {groups.map((g) => (
          <fieldset key={g.key} className="border border-beige p-5 transition-colors focus-within:border-wood">
            <legend className="px-2 text-sm font-medium">
              {g.label}
              {g.upcoming && <span className="ml-2 text-xs font-normal text-ink-muted">herramienta en {g.upcoming}</span>}
            </legend>
            <ul className="space-y-1">
              {g.items.map((p) => {
                const base = BASE_PERMISSIONS.includes(p.key);
                const disabled = !!locked || base || (p.sensitive && !canSensitive);
                const checked = base || selected.has(p.key);
                return (
                  <li key={p.key}>
                    <label className={`flex items-start gap-3 rounded-xs px-2 py-2 text-sm transition-colors ${disabled ? "text-ink-muted" : "cursor-pointer hover:bg-cream"} ${checked && !disabled ? "bg-cream/60" : ""}`}>
                      <input type="checkbox" className="mt-0.5 accent-brown" checked={checked} disabled={disabled}
                        onChange={() => toggle(p.key)} />
                      {/* Los deshabilitados no viajan en el formulario: los sensibles se conservan en la base. */}
                      {!disabled && checked && <input type="hidden" name="perm" value={p.key} />}
                      <span className="min-w-0">
                        {p.description}
                        {base && <span className="ml-2 text-xs text-ink-muted">incluido para todo el equipo</span>}
                        {p.sensitive && <span className="ml-2 text-xs font-medium text-status-warn">sensible{canSensitive ? "" : " · solo el dueño"}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
      {!locked && (
        <div className="sticky bottom-4 flex flex-wrap items-center gap-4 border border-beige bg-warm-white/95 px-5 py-4 shadow-sm backdrop-blur">
          <span className="text-sm text-ink-muted">{selected.size} permiso{selected.size === 1 ? "" : "s"} marcado{selected.size === 1 ? "" : "s"} además de los básicos</span>
          <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar permisos"}</Button>
          <Status state={state} />
        </div>
      )}
    </form>
  );
}

export function StaffInfoForm({ e }: { e: { employee_id: string; job_title: string | null; code: string | null; hired_at: string | null } }) {
  const [state, action, pending] = useActionState(updateStaffInfo, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={e.employee_id} />
      <label className="block text-xs text-ink-muted">Puesto<input name="jobTitle" maxLength={80} defaultValue={e.job_title ?? ""} className={input} /></label>
      <label className="block text-xs text-ink-muted">Código interno (opcional)<input name="code" maxLength={30} defaultValue={e.code ?? ""} className={input} /></label>
      <label className="block text-xs text-ink-muted">Fecha de ingreso<input name="hiredAt" type="date" defaultValue={e.hired_at ?? ""} className={input} /></label>
      <Button type="submit" variant="secondary" disabled={pending}>Guardar</Button>
      <Status state={state} />
    </form>
  );
}

export function ActiveToggle({ employeeId, active }: { employeeId: string; active: boolean }) {
  const [state, action, pending] = useActionState(setStaffActive, idle);
  const [confirm, setConfirm] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={employeeId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      {active ? (
        confirm ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>Sí, quitar acceso</Button>
            <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>Cancelar</Button>
          </div>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setConfirm(true)}>Desactivar acceso</Button>
        )
      ) : (
        <Button type="submit" disabled={pending}>Reactivar acceso</Button>
      )}
      <p className="text-xs text-ink-muted">
        {active ? "Deja de entrar al panel de trabajo. Sus permisos quedan guardados por si vuelve." : "Vuelve a entrar con los permisos que tenía."}
      </p>
      <Status state={state} />
    </form>
  );
}
