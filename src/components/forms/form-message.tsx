import type { FormState } from "@/modules/auth/actions";

export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  const ok = state.status === "success";
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`border-l-2 px-4 py-3 text-sm ${ok ? "border-status-ok bg-cream text-ink" : "border-status-error bg-cream text-ink"}`}
    >
      {state.message}
    </p>
  );
}
