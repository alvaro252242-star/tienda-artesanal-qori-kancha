"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { moderateReview } from "./actions";

export function ModerateReview({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState(moderateReview, { status: "idle" } as ActionState);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      {status !== "approved" && <Button type="submit" name="status" value="approved" disabled={pending}>Publicar</Button>}
      {status !== "hidden" && <Button type="submit" name="status" value="hidden" variant="ghost" disabled={pending}>Ocultar</Button>}
      <Status state={state} />
    </form>
  );
}
