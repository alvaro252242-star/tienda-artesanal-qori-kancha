"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field } from "@/components/forms/field";
import { FormMessage } from "@/components/forms/form-message";
import { Button } from "@/components/ui/button";
import { type FormState, requestPasswordReset, signIn, signUp, updatePassword } from "./actions";

const initial: FormState = { status: "idle" };

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="siguiente" value={next} />
      <FormMessage state={state} />
      <Field label="Correo" name="email" type="email" autoComplete="email" required errors={state.fieldErrors?.email} />
      <Field label="Contraseña" name="password" type="password" autoComplete="current-password" required errors={state.fieldErrors?.password} />
      <div className="flex items-center justify-between gap-4 pt-2">
        <Button type="submit" disabled={pending}>{pending ? "Ingresando…" : "Ingresar"}</Button>
        <Link href="/recuperar" className="text-sm text-brown underline-offset-4 hover:underline">¿Olvidaste tu contraseña?</Link>
      </div>
    </form>
  );
}

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, initial);
  if (state.status === "success") return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <Field label="Nombre completo" name="fullName" autoComplete="name" required errors={state.fieldErrors?.fullName} />
      <Field label="Correo" name="email" type="email" autoComplete="email" required errors={state.fieldErrors?.email} />
      <Field label="Contraseña" name="password" type="password" autoComplete="new-password" required minLength={10}
        errors={state.fieldErrors?.password} />
      <p className="text-sm text-ink-muted">Mínimo 10 caracteres, con letras y números.</p>
      <Button type="submit" disabled={pending}>{pending ? "Creando cuenta…" : "Crear cuenta"}</Button>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  if (state.status === "success") return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <Field label="Correo" name="email" type="email" autoComplete="email" required errors={state.fieldErrors?.email} />
      <Button type="submit" disabled={pending}>{pending ? "Enviando…" : "Enviar enlace"}</Button>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initial);
  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <Field label="Nueva contraseña" name="password" type="password" autoComplete="new-password" required errors={state.fieldErrors?.password} />
      <Field label="Repite la contraseña" name="confirm" type="password" autoComplete="new-password" required errors={state.fieldErrors?.confirm} />
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar contraseña"}</Button>
    </form>
  );
}
