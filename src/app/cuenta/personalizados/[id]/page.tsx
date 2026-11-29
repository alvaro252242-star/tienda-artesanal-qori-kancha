import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccountShell } from "@/modules/account/shell";
import { requireUser } from "@/lib/auth/session";
import { formatDate, formatDay, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { getCheckoutOptions } from "@/modules/checkout/options";
import { CustomerMessageForm, CustomPaymentForm, ProposalAnswerForm, QuoteAnswerForm } from "@/modules/custom/customer-forms";
import { CUSTOM_STATUS, CUSTOM_STEPS, type CustomStatus, PROPOSAL_STATUS, QUOTE_STATUS } from "@/modules/custom/labels";

export const metadata: Metadata = { title: "Mi pedido personalizado", robots: { index: false } };

// Posición de cada estado en la línea de tiempo del cliente.
const STEP_OF: Partial<Record<CustomStatus, number>> = {
  received: 0, in_review: 1, needs_info: 1, quote_sent: 2, awaiting_approval: 2, awaiting_deposit: 2, approved: 3,
  in_production: 4, quality_check: 4, finished: 5, preparing_shipment: 5, shipped: 5, delivered: 6,
};

type Quote = {
  id: string; version: number; price_cents: number; shipping_cents: number; deposit_cents: number; currency: string;
  production_days: number; valid_until: string | null; terms: string | null; status: string;
  lines: { description: string; quantity: number; unit_price_cents: number; position: number }[];
};
type Proposal = {
  id: string; version: number; note: string | null; status: string;
  images: { id: string; storage_path: string; is_ai_representation: boolean; position: number }[];
};

async function Detail({ params }: { params: PageProps<"/cuenta/personalizados/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireUser(`/cuenta/personalizados/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  // RLS: el cliente solo ve sus solicitudes, cotizaciones y propuestas enviadas, y mensajes no internos.
  const { data: r } = await supabase
    .from("custom_requests")
    .select(`id, number, product_kind, description, quantity, status, desired_date, created_at, order_id, customer:customers(profile_id),
      messages:custom_request_messages(id, kind, body, author_id, created_at),
      quotes:custom_quotes(id, version, price_cents, shipping_cents, deposit_cents, currency, production_days, valid_until, terms, status,
        lines:custom_quote_lines(description, quantity, unit_price_cents, position)),
      proposals:design_proposals(id, version, note, status, images:design_proposal_images(id, storage_path, is_ai_representation, position))`)
    .eq("id", id)
    .maybeSingle();
  const owner = r?.customer as unknown as { profile_id: string | null } | null;
  if (!r || owner?.profile_id !== me.userId) notFound();

  const status = r.status as CustomStatus;
  const quotes = ((r.quotes ?? []) as Quote[]).filter((q) => q.status !== "draft").sort((a, b) => b.version - a.version);
  const proposals = ((r.proposals ?? []) as Proposal[]).filter((p) => p.status !== "draft").sort((a, b) => b.version - a.version);
  const messages = ((r.messages ?? []) as { id: string; kind: string; body: string; author_id: string | null; created_at: string }[])
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const imagePaths = proposals.flatMap((p) => p.images.map((i) => i.storage_path));
  const { data: signed } = imagePaths.length
    ? await supabase.storage.from("custom-requests").createSignedUrls(imagePaths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const url = (path: string) => signed?.find((s) => s.path === path)?.signedUrl ?? undefined;

  // Avances que el taller decidió mostrarte (fotos del proceso).
  const { data: progressData } = await supabase.rpc("custom_request_progress", { p_request: r.id });
  const progress = (progressData ?? []) as { id: string; body: string | null; image_path: string | null; created_at: string }[];
  const progressPaths = progress.flatMap((u) => (u.image_path ? [u.image_path] : []));
  const { data: progressSigned } = progressPaths.length
    ? await supabase.storage.from("production").createSignedUrls(progressPaths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const progressUrl = (path: string) => progressSigned?.find((s) => s.path === path)?.signedUrl ?? undefined;

  const { data: order } = r.order_id
    ? await supabase.from("orders").select("id, number, status, total_cents, deposit_required_cents, currency, payments(amount_cents, status)")
        .eq("id", r.order_id).maybeSingle()
    : { data: null };
  const pays = (order?.payments ?? []) as { amount_cents: number; status: string }[];
  const paid = pays.filter((p) => p.status === "approved").reduce((s, p) => s + Number(p.amount_cents), 0);
  const verifying = pays.some((p) => p.status === "pending_verification");
  const due = order ? (Number(order.deposit_required_cents) > paid ? Number(order.deposit_required_cents) - paid : Number(order.total_cents) - paid) : 0;
  const dueIsDeposit = order ? Number(order.deposit_required_cents) > paid : false;
  const { payments: methods } = order?.status === "pending_payment" ? await getCheckoutOptions() : { payments: [] };
  const step = STEP_OF[status];

  return (
    <AccountShell me={me}>
      <Link href="/cuenta" className="text-sm text-brown">← Mi cuenta</Link>
      <p className="mt-6 eyebrow">{r.number} · {CUSTOM_STATUS[status]}</p>
      <h1 className="mt-2 font-display text-4xl font-medium">{r.product_kind}</h1>
      <p className="mt-1 text-sm text-ink-muted">Enviada el {formatDate(r.created_at)}{r.desired_date ? ` · la quieres para el ${formatDay(r.desired_date)}` : ""}</p>

      {status === "cancelled" ? (
        <p className="mt-8 border-l-2 border-status-error pl-4">Esta solicitud fue cancelada.</p>
      ) : (
        <ol className="mt-10 grid grid-cols-7 gap-1" aria-label="Avance">
          {CUSTOM_STEPS.map((s, i) => (
            <li key={s} className="text-center">
              <span className={`block h-1 rounded-full transition-colors duration-700 ${step !== undefined && i <= step ? "bg-wood" : "bg-beige"}`} />
              <span className={`mt-2 hidden text-[11px] sm:block ${step === i ? "font-semibold text-ink" : "text-ink-muted"}`}>{CUSTOM_STATUS[s]}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-12">
          {status === "needs_info" && (
            <p className="border-l-2 border-status-warn bg-cream px-4 py-3">Necesitamos un dato más para avanzar. Revisa la conversación y respóndenos abajo.</p>
          )}

          {order && order.status === "pending_payment" && (
            <section className="bg-cream p-6 sm:p-8">
              <h2 className="font-display text-3xl">{dueIsDeposit ? "Paga el anticipo para empezar" : "Paga el saldo"}</h2>
              <p className="mt-2">Monto: <strong>{formatMoney(due, order.currency)}</strong> · Pedido {order.number}</p>
              {verifying ? (
                <p className="mt-4 border-l-2 border-status-info pl-4 text-sm">Estamos verificando tu pago. Te avisaremos por aquí.</p>
              ) : methods.length === 0 ? (
                <p className="mt-4 text-sm">Te enviaremos los datos de pago por correo o WhatsApp.</p>
              ) : (
                <div className="mt-6 grid gap-8 lg:grid-cols-2">
                  <ul className="space-y-4">
                    {methods.map((m) => (
                      <li key={m.key}>
                        <p className="font-medium">{m.label}</p>
                        <p className="text-sm whitespace-pre-line text-ink-muted">{m.instructions || "Te enviaremos los datos por correo o WhatsApp."}</p>
                      </li>
                    ))}
                  </ul>
                  <CustomPaymentForm requestId={r.id} orderId={order.id} methods={methods.map((m) => ({ key: m.key, label: m.label }))} />
                </div>
              )}
            </section>
          )}

          {quotes.length > 0 && (
            <section>
              <h2 className="eyebrow">Cotización</h2>
              <ul className="mt-3 space-y-4">
                {quotes.map((q) => (
                  <li key={q.id} className={`border p-5 ${q.status === "sent" ? "border-wood bg-cream" : "border-beige opacity-80"}`}>
                    <p className="flex flex-wrap justify-between gap-2">
                      <span className="font-display text-2xl">{formatMoney(Number(q.price_cents) + Number(q.shipping_cents), q.currency)}</span>
                      <span className="text-sm">{q.status === "sent" ? "Por responder" : QUOTE_STATUS[q.status]}</span>
                    </p>
                    <ul className="mt-3 text-sm">
                      {[...q.lines].sort((a, b) => a.position - b.position).map((l, i) => (
                        <li key={i} className="flex justify-between gap-3"><span>{l.quantity} × {l.description}</span><span>{formatMoney(l.quantity * Number(l.unit_price_cents), q.currency)}</span></li>
                      ))}
                      {Number(q.shipping_cents) > 0 && <li className="flex justify-between"><span>Envío</span><span>{formatMoney(Number(q.shipping_cents), q.currency)}</span></li>}
                    </ul>
                    <p className="mt-3 text-sm text-ink-muted">
                      {Number(q.deposit_cents) > 0 ? `Anticipo para empezar: ${formatMoney(Number(q.deposit_cents), q.currency)} · ` : ""}
                      Listo en unos {q.production_days} días{q.valid_until ? ` · válida hasta el ${formatDay(q.valid_until)}` : ""}
                    </p>
                    {q.terms && <p className="mt-2 text-sm">{q.terms}</p>}
                    {q.status === "sent" && <QuoteAnswerForm requestId={r.id} quoteId={q.id} />}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {proposals.length > 0 && (
            <section>
              <h2 className="eyebrow">Propuestas de diseño</h2>
              <ul className="mt-3 space-y-4">
                {proposals.map((p) => (
                  <li key={p.id} className={`border p-5 ${p.status === "sent" ? "border-wood bg-cream" : "border-beige"}`}>
                    <p className="flex justify-between gap-2"><span className="font-medium">Propuesta {p.version}</span><span className="text-sm">{p.status === "sent" ? "Por responder" : PROPOSAL_STATUS[p.status]}</span></p>
                    {p.note && <p className="mt-2 text-sm whitespace-pre-line">{p.note}</p>}
                    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {[...p.images].sort((a, b) => a.position - b.position).map((img) => (
                        <li key={img.id}>
                          <a href={url(img.storage_path)} target="_blank" rel="noopener noreferrer" className="block">
                            {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado temporal de un bucket privado */}
                            <img src={url(img.storage_path)} alt={`Propuesta de diseño ${p.version}`} className="aspect-square w-full border border-beige object-cover" />
                          </a>
                          {img.is_ai_representation && <span className="mt-1 block text-xs text-ink-muted">Representación ilustrativa, no es foto de la pieza final</span>}
                        </li>
                      ))}
                    </ul>
                    {p.status === "sent" && <ProposalAnswerForm requestId={r.id} proposalId={p.id} />}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {progress.length > 0 && (
            <section>
              <h2 className="eyebrow">Así va tu pieza</h2>
              <ol className="mt-4 space-y-6 border-l border-beige pl-6">
                {progress.map((u) => (
                  <li key={u.id} className="reveal relative">
                    <span className="absolute top-1.5 -left-[1.7rem] h-2.5 w-2.5 rounded-full bg-wood" aria-hidden />
                    <p className="text-xs text-ink-muted">{formatDate(u.created_at)}</p>
                    {u.body && <p className="mt-1">{u.body}</p>}
                    {u.image_path && progressUrl(u.image_path) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={progressUrl(u.image_path)} alt={u.body ?? "Foto del avance de tu pieza"} className="mt-3 max-h-96 rounded-xs border border-beige object-cover" />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section>
            <h2 className="eyebrow">Conversación con el taller</h2>
            {messages.length === 0 && <p className="mt-3 text-ink-muted">Revisaremos tu idea y te escribiremos aquí.</p>}
            <ol className="mt-3 space-y-3">
              {messages.map((m) => {
                const mine = m.author_id === me.userId;
                return (
                  <li key={m.id} className={`max-w-xl border p-3 text-sm ${mine ? "ml-auto border-beige bg-warm-white" : "border-wood/40 bg-cream"}`}>
                    <p className="text-xs text-ink-muted">{mine ? "Tú" : "Qori Kancha"} · {formatDate(m.created_at)}</p>
                    <p className="mt-1 whitespace-pre-line">{m.body}</p>
                  </li>
                );
              })}
            </ol>
            {!["delivered", "cancelled"].includes(status) && <div className="mt-4"><CustomerMessageForm requestId={r.id} /></div>}
          </section>
        </div>

        <aside>
          <h2 className="eyebrow">Tu idea</h2>
          <p className="mt-3 text-sm whitespace-pre-line">{r.description}</p>
          <p className="mt-3 text-sm text-ink-muted">Cantidad: {r.quantity}</p>
        </aside>
      </div>
    </AccountShell>
  );
}

export default function Page(props: PageProps<"/cuenta/personalizados/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Detail params={props.params} /></Suspense>;
}
