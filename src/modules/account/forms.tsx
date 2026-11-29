"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/admin/utils";
import { addressCommand, requestReturn, saveAddress, submitReview, toggleFavorite, updateProfile } from "./actions";

const idle: ActionState = { status: "idle" };
const input = "mt-2 block h-12 w-full rounded-xs border border-beige bg-warm-white px-4";

function Feedback({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={`text-sm ${state.status === "error" ? "text-status-error" : "text-status-ok"}`}>
      {state.message}
    </p>
  );
}

export function ProfileForm({ d }: { d: { fullName: string; phone: string; country: string; marketing: boolean } }) {
  const [state, action, pending] = useActionState(updateProfile, idle);
  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm font-medium">Nombre completo<input name="fullName" required defaultValue={d.fullName} autoComplete="name" className={input} /></label>
      <label className="block text-sm font-medium">Teléfono o WhatsApp<input name="phone" type="tel" defaultValue={d.phone} autoComplete="tel" className={input} /></label>
      <label className="block text-sm font-medium">País (2 letras, por ejemplo PE)<input name="country" maxLength={2} defaultValue={d.country} className={`${input} uppercase`} /></label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="marketing" defaultChecked={d.marketing} className="mt-1 accent-brown" />
        Quiero recibir novedades y piezas nuevas por correo
      </label>
      <Button type="submit" disabled={pending}>Guardar</Button>
      <Feedback state={state} />
    </form>
  );
}

export type AddressRow = {
  id: string; label: string | null; recipient: string; line1: string; line2: string | null; city: string;
  region: string | null; postal_code: string | null; country: string; phone: string | null; is_default: boolean;
};

export function AddressForm({ a, onDone }: { a?: AddressRow; onDone?: () => void }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await saveAddress(prev, fd);
    if (r.status === "ok") onDone?.();
    return r;
  }, idle);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {a && <input type="hidden" name="id" value={a.id} />}
      <label className="text-sm font-medium">Nombre de la dirección (opcional)<input name="label" placeholder="Casa, trabajo…" defaultValue={a?.label ?? ""} className={input} /></label>
      <label className="text-sm font-medium">Quién recibe<input name="recipient" required defaultValue={a?.recipient ?? ""} autoComplete="name" className={input} /></label>
      <label className="text-sm font-medium sm:col-span-2">Dirección<input name="line1" required defaultValue={a?.line1 ?? ""} autoComplete="address-line1" className={input} /></label>
      <label className="text-sm font-medium sm:col-span-2">Departamento, piso, referencia (opcional)<input name="line2" defaultValue={a?.line2 ?? ""} autoComplete="address-line2" className={input} /></label>
      <label className="text-sm font-medium">Ciudad<input name="city" required defaultValue={a?.city ?? ""} autoComplete="address-level2" className={input} /></label>
      <label className="text-sm font-medium">Región o provincia<input name="region" defaultValue={a?.region ?? ""} autoComplete="address-level1" className={input} /></label>
      <label className="text-sm font-medium">Código postal (opcional)<input name="postalCode" defaultValue={a?.postal_code ?? ""} autoComplete="postal-code" className={input} /></label>
      <label className="text-sm font-medium">País (2 letras)<input name="country" required maxLength={2} defaultValue={a?.country ?? "PE"} className={`${input} uppercase`} /></label>
      <label className="text-sm font-medium">Teléfono de contacto (opcional)<input name="phone" type="tel" defaultValue={a?.phone ?? ""} className={input} /></label>
      <label className="flex items-center gap-3 self-end pb-3 text-sm">
        <input type="checkbox" name="makeDefault" defaultChecked={a?.is_default ?? false} className="accent-brown" /> Usar como predeterminada
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>{a ? "Guardar cambios" : "Guardar dirección"}</Button>
        {onDone && <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>}
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function AddressCard({ a }: { a: AddressRow }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(addressCommand, idle);
  const [confirm, setConfirm] = useState(false);
  if (editing) return <li className="border border-wood p-5"><AddressForm a={a} onDone={() => setEditing(false)} /></li>;
  return (
    <li className={`border p-5 transition-colors ${a.is_default ? "border-wood bg-cream" : "border-beige"}`}>
      <p className="flex justify-between gap-3">
        <span className="font-medium">{a.label || a.recipient}</span>
        {a.is_default && <span className="text-xs tracking-[0.14em] text-brown uppercase">Predeterminada</span>}
      </p>
      <address className="mt-1 text-sm not-italic text-ink-muted">
        {[a.recipient, a.line1, a.line2, a.city, a.region, a.postal_code, a.country].filter(Boolean).join(", ")}{a.phone ? ` · ${a.phone}` : ""}
      </address>
      <form action={action} className="mt-3 flex flex-wrap items-center gap-4 text-sm">
        <input type="hidden" name="id" value={a.id} />
        <button type="button" onClick={() => setEditing(true)} className="text-brown hover:underline">Editar</button>
        {!a.is_default && <button type="submit" name="command" value="default" disabled={pending} className="text-brown hover:underline">Hacer predeterminada</button>}
        {confirm ? (
          <>
            <button type="submit" name="command" value="delete" disabled={pending} className="font-semibold text-status-error">Confirmar borrado</button>
            <button type="button" onClick={() => setConfirm(false)} className="text-ink-muted">No</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="text-ink-muted hover:text-status-error">Borrar</button>
        )}
        <Feedback state={state} />
      </form>
    </li>
  );
}

export function NewAddress({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  if (disabled) return <p className="text-sm text-ink-muted">Llegaste al máximo de 10 direcciones.</p>;
  return open
    ? <div className="border border-wood p-5"><AddressForm onDone={() => setOpen(false)} /></div>
    : <Button variant="secondary" onClick={() => setOpen(true)}>Agregar dirección</Button>;
}

export function FavoriteButton({ productId, slug, initial, compact = false }: { productId: string; slug: string; initial: boolean; compact?: boolean }) {
  const [fav, setFav] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        aria-pressed={fav}
        aria-label={fav ? "Quitar de favoritos" : "Guardar en favoritos"}
        disabled={pending}
        onClick={() => start(async () => {
          const r = await toggleFavorite(productId, slug);
          if (r.login) return router.push(`/ingresar?siguiente=${encodeURIComponent(`/productos/${slug}`)}`);
          if (r.ok) { setFav(!!r.favorite); setMsg(null); } else setMsg(r.message ?? "No se pudo guardar");
        })}
        className={`inline-flex items-center gap-2 text-sm transition-colors ${fav ? "text-brown" : "text-ink-muted hover:text-brown"}`}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className="transition-transform duration-500 active:scale-90">
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"
            fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {!compact && (fav ? "En tus favoritos" : "Guardar en favoritos")}
      </button>
      {msg && <span role="alert" className="text-xs text-status-error">{msg}</span>}
    </span>
  );
}

export function ReviewForm({ orderItemId, productId }: { orderItemId: string; productId: string }) {
  const [state, action, pending] = useActionState(submitReview, idle);
  const [rating, setRating] = useState(0);
  if (state.status === "ok") return <Feedback state={state} />;
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="orderItemId" value={orderItemId} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="rating" value={rating || ""} />
      <div role="radiogroup" aria-label="Calificación" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrella${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)} className={`text-2xl transition-colors ${n <= rating ? "text-wood" : "text-beige hover:text-wood-light"}`}>★</button>
        ))}
      </div>
      <input name="title" maxLength={120} placeholder="Título (opcional)" className={input} />
      <textarea name="body" maxLength={4000} rows={3} placeholder="¿Qué te pareció la pieza?" className="block w-full rounded-xs border border-beige bg-warm-white px-4 py-3" />
      <Button type="submit" disabled={pending || rating === 0}>Publicar reseña</Button>
      <Feedback state={state} />
    </form>
  );
}

export function ReturnForm({ orderId, items }: { orderId: string; items: { id: string; name: string; max: number }[] }) {
  const [state, action, pending] = useActionState(requestReturn, idle);
  if (state.status === "ok") return <Feedback state={state} />;
  return (
    <form action={action} className="mt-4 space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <ul className="space-y-2">
        {items.map((it) => (
          <li key={it.id} className="flex items-center justify-between gap-4 text-sm">
            <span>{it.name}</span>
            <label className="flex items-center gap-2">Cantidad
              <select name={`qty_${it.id}`} defaultValue="0" className="h-10 rounded-xs border border-beige bg-warm-white px-2">
                {Array.from({ length: it.max + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <textarea name="reason" required minLength={5} maxLength={2000} rows={3} placeholder="Cuéntanos qué pasó (por ejemplo: llegó con una grieta)"
        className="block w-full rounded-xs border border-beige bg-warm-white px-4 py-3" />
      <Button type="submit" variant="secondary" disabled={pending}>Solicitar devolución</Button>
      <Feedback state={state} />
    </form>
  );
}
