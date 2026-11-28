import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatDay, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import {
  CustomMessageForm, CustomStatusForm, NewProposalForm, ProposalImageUploader, QuoteForm, RemoveProposalImage, SendProposalButton, SendQuoteButton,
} from "@/modules/admin/custom/forms";
import { AdminShell } from "@/modules/admin/shell";
import { CUSTOM_STATUS_ADMIN, type CustomStatus, PROPOSAL_STATUS, QUOTE_STATUS } from "@/modules/custom/labels";

export const metadata: Metadata = { title: "Solicitud personalizada", robots: { index: false } };

const NEXT: Record<CustomStatus, string[]> = {
  received: ["in_review", "cancelled"], in_review: ["cancelled"], needs_info: ["in_review", "cancelled"],
  quote_sent: ["in_review", "cancelled"], awaiting_approval: ["in_review", "cancelled"], awaiting_deposit: ["cancelled"],
  approved: ["in_production", "cancelled"], in_production: ["quality_check", "cancelled"],
  quality_check: ["finished", "in_production", "cancelled"], finished: ["preparing_shipment", "delivered", "cancelled"],
  preparing_shipment: ["shipped", "cancelled"], shipped: ["delivered", "cancelled"], delivered: [], cancelled: [],
};
const QUOTABLE: CustomStatus[] = ["received", "in_review", "needs_info", "quote_sent", "awaiting_approval"];

type Quote = {
  id: string; version: number; price_cents: number; shipping_cents: number; deposit_cents: number; currency: string;
  production_days: number; valid_until: string | null; terms: string | null; status: string; customer_comment: string | null;
  sent_at: string | null; created_at: string;
  lines: { description: string; quantity: number; unit_price_cents: number; position: number }[];
};
type Proposal = {
  id: string; version: number; note: string | null; status: string; customer_comment: string | null; created_at: string;
  images: { id: string; storage_path: string; is_ai_representation: boolean; position: number }[];
};

async function Detail({ params }: { params: PageProps<"/admin/personalizados/[id]">["params"] }) {
  const { id } = await params;
  const me = await requirePermission("custom.view", `/admin/personalizados/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("custom_requests")
    .select(`*, customer:customers(profile_id, full_name, email, phone, country), category:categories(name),
      attachments:custom_request_attachments(id, kind, storage_path, file_name, mime_type),
      messages:custom_request_messages(id, kind, body, is_internal, author_id, created_at),
      quotes:custom_quotes(*, lines:custom_quote_lines(description, quantity, unit_price_cents, position)),
      proposals:design_proposals(*, images:design_proposal_images(id, storage_path, is_ai_representation, position)),
      history:custom_request_status_history(to_status, note, created_at)`)
    .eq("id", id)
    .maybeSingle();
  if (!r) notFound();

  const status = r.status as CustomStatus;
  const customer = r.customer as { profile_id: string | null; full_name: string | null; email: string; phone: string | null; country: string | null } | null;
  const attachments = (r.attachments ?? []) as { id: string; kind: string; storage_path: string; file_name: string | null; mime_type: string }[];
  const quotes = ((r.quotes ?? []) as Quote[]).sort((a, b) => b.version - a.version);
  const proposals = ((r.proposals ?? []) as Proposal[]).sort((a, b) => b.version - a.version);
  const messages = ((r.messages ?? []) as { id: string; kind: string; body: string; is_internal: boolean; author_id: string | null; created_at: string }[])
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const history = ((r.history ?? []) as { to_status: CustomStatus; note: string | null; created_at: string }[])
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  // Archivos privados: enlaces firmados de 1 hora, solo para quien tiene permiso.
  const paths = [...attachments.map((a) => a.storage_path), ...proposals.flatMap((p) => p.images.map((i) => i.storage_path))];
  const { data: signed } = paths.length
    ? await supabase.storage.from("custom-requests").createSignedUrls(paths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const url = (path: string) => signed?.find((s) => s.path === path)?.signedUrl ?? undefined;

  const { data: order } = r.order_id
    ? await supabase.from("orders").select("number, status, total_cents, currency, payments(amount_cents, status)").eq("id", r.order_id).maybeSingle()
    : { data: null };
  const paid = ((order?.payments ?? []) as { amount_cents: number; status: string }[])
    .filter((p) => p.status === "approved").reduce((s, p) => s + Number(p.amount_cents), 0);
  const canQuote = me.permissions.includes("custom.quote") && QUOTABLE.includes(status);
  const draftProposal = proposals.find((p) => p.status === "draft");
  const whatsapp = customer?.phone?.replace(/[^\d]/g, "");

  return (
    <AdminShell me={me}>
      <Link href="/admin/personalizados" className="text-sm text-brown">← Personalizados</Link>
      <div className="mt-4 mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{CUSTOM_STATUS_ADMIN[status]}</p>
          <h1 className="mt-2 font-display text-4xl font-medium">{r.product_kind}</h1>
          <p className="text-sm text-ink-muted">{r.number} · {formatDate(r.created_at)}{r.category ? ` · ${(r.category as { name: string }).name}` : ""}</p>
        </div>
        {order && (
          <Link href={`/admin/pedidos/${order.number}`} className="text-right">
            <span className="block font-display text-3xl">{formatMoney(Number(order.total_cents), order.currency)}</span>
            <span className="text-sm text-brown">Pedido {order.number} · pagado {formatMoney(paid, order.currency)} →</span>
          </Link>
        )}
      </div>

      <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-12">
          <section>
            <h2 className="eyebrow">Lo que pidió el cliente</h2>
            <p className="mt-3 whitespace-pre-line">{r.description}</p>
            <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <Field label="Cantidad" value={String(r.quantity)} />
              <Field label="Fecha deseada" value={r.desired_date ? formatDay(r.desired_date) : null} />
              <Field label="Colores" value={r.colors} />
              <Field label="Medidas" value={r.dimensions} />
              <Field label="Materiales" value={(r.materials as string[] | null)?.join(", ") || null} />
              <Field label="Texto a personalizar" value={r.personalization_text} />
            </dl>
            {r.extra_details && <p className="mt-4 border-l-2 border-beige pl-3 text-sm whitespace-pre-line">{r.extra_details}</p>}
            {attachments.length > 0 && (
              <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {attachments.map((a) => {
                  const href = url(a.storage_path);
                  return (
                    <li key={a.id}>
                      <a href={href} target="_blank" rel="noopener noreferrer" className="block border border-beige bg-cream transition hover:border-wood">
                        {a.mime_type.startsWith("image/") && href ? (
                          // eslint-disable-next-line @next/next/no-img-element -- enlace firmado temporal de un bucket privado
                          <img src={href} alt={a.file_name ?? "Referencia del cliente"} className="aspect-square w-full object-cover" />
                        ) : (
                          <span className="flex aspect-square items-center justify-center p-3 text-center text-sm">{a.file_name ?? "Archivo"} ↗</span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section>
            <h2 className="eyebrow">Cotizaciones</h2>
            {quotes.length === 0 && <p className="mt-3 text-ink-muted">Aún no hay cotizaciones.</p>}
            <ul className="mt-3 space-y-4">
              {quotes.map((q) => (
                <li key={q.id} className={`border p-4 ${q.status === "sent" || q.status === "accepted" ? "border-wood bg-cream" : "border-beige"}`}>
                  <p className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">Versión {q.version} · {formatMoney(Number(q.price_cents) + Number(q.shipping_cents), q.currency)}</span>
                    <span className="text-sm">{QUOTE_STATUS[q.status]}</span>
                  </p>
                  <ul className="mt-2 text-sm">
                    {[...q.lines].sort((a, b) => a.position - b.position).map((l, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span>{l.quantity} × {l.description}</span>
                        <span>{formatMoney(l.quantity * Number(l.unit_price_cents), q.currency)}</span>
                      </li>
                    ))}
                    {Number(q.shipping_cents) > 0 && <li className="flex justify-between"><span>Envío</span><span>{formatMoney(Number(q.shipping_cents), q.currency)}</span></li>}
                  </ul>
                  <p className="mt-2 text-sm text-ink-muted">
                    Anticipo {formatMoney(Number(q.deposit_cents), q.currency)} · {q.production_days} días de producción
                    {q.valid_until ? ` · válida hasta el ${formatDay(q.valid_until)}` : ""}
                  </p>
                  {q.terms && <p className="mt-1 text-sm">{q.terms}</p>}
                  {q.customer_comment && <p className="mt-2 border-l-2 border-wood pl-3 text-sm">Cliente: “{q.customer_comment}”</p>}
                  {q.status === "draft" && canQuote && <SendQuoteButton requestId={r.id} quoteId={q.id} />}
                </li>
              ))}
            </ul>
            {canQuote && (
              <details className="mt-6 border border-beige p-4" open={quotes.length === 0}>
                <summary className="cursor-pointer font-medium">{quotes.length ? "Nueva versión de la cotización" : "Preparar cotización"}</summary>
                <p className="mt-2 mb-4 text-sm text-ink-muted">Al enviarla, la anterior queda reemplazada. Si el cliente acepta, se crea su pedido y paga el anticipo desde su cuenta.</p>
                <QuoteForm requestId={r.id} productKind={r.product_kind} quantity={r.quantity} />
              </details>
            )}
          </section>

          <section>
            <h2 className="eyebrow">Propuestas de diseño</h2>
            {proposals.length === 0 && <p className="mt-3 text-ink-muted">Aún no hay propuestas. Úsalas para mostrar un boceto o una foto de muestra antes de producir.</p>}
            <ul className="mt-3 space-y-4">
              {proposals.map((p) => (
                <li key={p.id} className={`border p-4 ${p.status === "sent" || p.status === "approved" ? "border-wood bg-cream" : "border-beige"}`}>
                  <p className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">Propuesta {p.version}</span>
                    <span className="text-sm">{PROPOSAL_STATUS[p.status]}</span>
                  </p>
                  {p.note && <p className="mt-1 text-sm whitespace-pre-line">{p.note}</p>}
                  {p.images.length > 0 && (
                    <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {[...p.images].sort((a, b) => a.position - b.position).map((img) => (
                        <li key={img.id} className="space-y-1">
                          {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado temporal de un bucket privado */}
                          <img src={url(img.storage_path)} alt={`Propuesta ${p.version}`} className="aspect-square w-full border border-beige object-cover" />
                          {img.is_ai_representation && <span className="block text-[10px] tracking-wide text-ink-muted uppercase">Ilustrativa (IA)</span>}
                          {p.status === "draft" && <RemoveProposalImage requestId={r.id} imageId={img.id} />}
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.customer_comment && <p className="mt-2 border-l-2 border-wood pl-3 text-sm">Cliente: “{p.customer_comment}”</p>}
                  {p.status === "draft" && me.permissions.includes("custom.quote") && (
                    <div className="mt-4 space-y-4">
                      <ProposalImageUploader requestId={r.id} proposalId={p.id} />
                      <SendProposalButton requestId={r.id} proposalId={p.id} disabled={p.images.length === 0} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!draftProposal && me.permissions.includes("custom.quote") && !["delivered", "cancelled"].includes(status) && (
              <div className="mt-6"><NewProposalForm requestId={r.id} /></div>
            )}
          </section>

          <section>
            <h2 className="eyebrow">Conversación</h2>
            {messages.length === 0 && <p className="mt-3 text-ink-muted">Sin mensajes todavía.</p>}
            <ol className="mt-3 space-y-3">
              {messages.map((m) => {
                const fromCustomer = m.author_id !== null && m.author_id === customer?.profile_id;
                return (
                  <li key={m.id} className={`max-w-xl border p-3 text-sm ${m.is_internal ? "border-dashed border-taupe bg-warm-white" : fromCustomer ? "border-beige bg-warm-white" : "ml-auto border-beige bg-cream"}`}>
                    <p className="text-xs text-ink-muted">
                      {fromCustomer ? "Cliente · " : m.is_internal ? "Nota interna · " : m.kind === "info_request" ? "Pedimos información · " : "Tienda · "}{formatDate(m.created_at)}
                    </p>
                    <p className="mt-1 whitespace-pre-line">{m.body}</p>
                  </li>
                );
              })}
            </ol>
            {me.permissions.includes("custom.respond") && !["delivered", "cancelled"].includes(status) && (
              <div className="mt-4"><CustomMessageForm requestId={r.id} canAskInfo={status === "received" || status === "in_review"} /></div>
            )}
          </section>
        </div>

        <aside className="space-y-10">
          {me.permissions.includes("custom.manage") && (
            <section>
              <h2 className="eyebrow">Estado</h2>
              <div className="mt-3"><CustomStatusForm requestId={r.id} next={NEXT[status]} /></div>
              {status === "awaiting_deposit" && <p className="mt-2 text-xs text-ink-muted">Pasa a “Aprobada” sola cuando verifiques el anticipo en Pagos por verificar.</p>}
            </section>
          )}
          <section>
            <h2 className="eyebrow">Cliente</h2>
            <p className="mt-3">{customer?.full_name ?? "—"}</p>
            {customer?.email && <a href={`mailto:${customer.email}`} className="block text-sm text-brown">{customer.email}</a>}
            {customer?.phone && <p className="text-sm">{customer.phone}</p>}
            {whatsapp && whatsapp.length >= 9 && (
              <a href={`https://wa.me/${whatsapp.length === 9 ? `51${whatsapp}` : whatsapp}?text=${encodeURIComponent(`Hola, te escribimos de Artesanías Qori Kancha por tu solicitud ${r.number}.`)}`}
                target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm text-brown underline underline-offset-4">Escribir por WhatsApp ↗</a>
            )}
          </section>
          <section>
            <h2 className="eyebrow">Historial</h2>
            <ol className="mt-3 space-y-2 border-l border-beige pl-4 text-sm">
              {history.map((h, i) => (
                <li key={i}><strong>{CUSTOM_STATUS_ADMIN[h.to_status]}</strong> · {formatDate(h.created_at)}{h.note ? ` · ${h.note}` : ""}</li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </AdminShell>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-ink-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function Page(props: PageProps<"/admin/personalizados/[id]">) {
  return <Suspense fallback={<div className="flex-1" />}><Detail params={props.params} /></Suspense>;
}
