import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { markAllRead, openNotification } from "./actions";

/** Avisos de la persona que inició sesión (la base solo entrega los suyos). */
export async function NotificationList({ back }: { back: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, title, body, link, read_at, created_at")
    .order("created_at", { ascending: false }).limit(100);
  const rows = data ?? [];
  const unread = rows.filter((n) => !n.read_at).length;
  if (!rows.length) return <p className="text-ink-muted">No tienes avisos por ahora.</p>;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{unread ? `${unread} sin leer` : "Todo leído"}</p>
        {unread > 0 && (
          <form action={markAllRead}>
            <input type="hidden" name="back" value={back} />
            <button type="submit" className="text-sm text-brown hover:underline">Marcar todo como leído</button>
          </form>
        )}
      </div>
      <ul className="divide-y divide-beige border-y border-beige">
        {rows.map((n) => (
          <li key={n.id}>
            <form action={openNotification}>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="back" value={back} />
              <button type="submit" className="flex w-full items-start gap-3 py-4 text-left transition-colors hover:text-brown">
                <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-brown"}`} />
                <span className="flex-1">
                  <span className={n.read_at ? "" : "font-medium"}>{n.title}</span>
                  {n.body && <span className="block text-sm text-ink-muted">{n.body}</span>}
                  <span className="block text-xs text-ink-muted">{formatDate(n.created_at)}{n.read_at ? "" : " · sin leer"}</span>
                </span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}

