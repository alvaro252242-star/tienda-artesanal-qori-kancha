import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CraftIcon } from "@/components/icons/craft-icon";
import { buttonClasses } from "@/components/ui/button";
import { Niche } from "@/components/ui/niche";
import { getAccess } from "@/lib/auth/session";
import { findCategory, getCategories, getProduct } from "@/modules/catalog/queries";
import { CustomRequestForm } from "@/modules/custom/request-form";

export const metadata: Metadata = {
  title: "Crea tu artesanía",
  description:
    "Solicita una artesanía personalizada: cerámica, bolsos, mochilas, textiles, recuerdos o decoración hechos a pedido.",
};

const whatWeAsk = [
  "Tipo de producto y categoría",
  "Qué necesitas y para qué ocasión",
  "Colores",
  "Medidas",
  "Materiales",
  "Cantidad",
  "Nombres o mensajes a incorporar",
  "Fotos de referencia o diseños propios",
  "Fecha deseada de entrega",
  "Detalles adicionales",
];

const journey = [
  ["Solicitud", "Envías tu idea con fotos o diseños de referencia. Tus archivos solo los ve nuestro equipo."],
  ["Revisión", "Revisamos la idea y, si hace falta, te pedimos más información desde tu cuenta."],
  ["Cotización", "Recibes precio, tiempo de elaboración, costo de envío y el anticipo necesario."],
  ["Propuesta de diseño", "Te mostramos una propuesta visual. Puedes aprobarla, pedir cambios o comentarla. Guardamos cada versión."],
  ["Anticipo", "Tu pedido se confirma cuando apruebas la cotización y se verifica el anticipo."],
  ["Producción", "Nuestros artesanos la elaboran y puedes ver fotos del proceso."],
  ["Control de calidad y envío", "Revisamos la pieza terminada, la empacamos y te enviamos el seguimiento."],
] as const;

export default function CreateYourCraftPage({ searchParams }: PageProps<"/crea-tu-artesania">) {
  return (
    <>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-7">
          <p className="eyebrow">Artesanías personalizadas</p>
          <h1 className="mt-4 font-display text-5xl font-medium leading-tight sm:text-6xl">
            Crea tu artesanía
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
            Piezas únicas o producciones en cantidad, hechas a mano según tu idea:
            cerámica, bolsos, mochilas, textiles, recuerdos y decoración.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:col-span-5" aria-hidden>
          <Niche className="aspect-square"><CraftIcon name="custom" className="w-1/2 text-brown" /></Niche>
          <Niche className="aspect-square translate-y-6"><CraftIcon name="ceramic" className="w-1/2 text-brown" /></Niche>
        </div>
      </section>

      <section className="border-t border-beige">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-4xl font-medium">Qué te pediremos</h2>
            <p className="mt-3 text-ink-muted">Mientras más detalle, más precisa será la cotización.</p>
          </div>
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:col-span-8">
            {whatWeAsk.map((item) => (
              <li key={item} className="flex items-start gap-3 border-b border-beige pb-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-wood" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-cream">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="font-display text-4xl font-medium">Cómo funciona</h2>
          <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {journey.map(([title, text], i) => (
              <li key={title}>
                <span className="font-display text-3xl text-wood">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-2 font-display text-2xl">{title}</h3>
                <p className="mt-2 text-ink-muted">{text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-12 max-w-2xl text-sm text-ink-muted">
            Las imágenes de propuesta que preparemos con herramientas digitales o
            de inteligencia artificial se marcan como representaciones
            ilustrativas, no como fotografías del producto terminado.
          </p>
        </div>
      </section>

      <section id="solicitud" className="mx-auto max-w-4xl scroll-mt-8 px-5 py-16 sm:px-8">
        <p className="eyebrow">Solicitud</p>
        <h2 className="mt-3 font-display text-4xl font-medium">Cuéntanos tu idea</h2>
        <div className="mt-10">
          <Suspense fallback={<p className="text-ink-muted">Cargando formulario…</p>}>
            <RequestSection searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </>
  );
}

async function RequestSection({ searchParams }: { searchParams: PageProps<"/crea-tu-artesania">["searchParams"] }) {
  const [access, sp, roots] = await Promise.all([getAccess(), searchParams, getCategories()]);
  if (!access) {
    return (
      <div className="border border-beige p-8 sm:p-12">
        <p className="max-w-2xl text-ink-muted">
          Cada solicitud se responde dentro de tu cuenta, donde verás la cotización, aprobarás el diseño
          y seguirás la producción. Ingresa o crea tu cuenta para enviarla.
        </p>
        <div className="mt-6 flex flex-wrap gap-4">
          <Link href="/ingresar?siguiente=/crea-tu-artesania%23solicitud" className={buttonClasses("primary")}>Ingresar</Link>
          <Link href="/registro" className={buttonClasses("secondary")}>Crear cuenta</Link>
        </div>
      </div>
    );
  }
  const slug = typeof sp.producto === "string" ? sp.producto.slice(0, 120) : null;
  const product = slug ? await getProduct(slug) : null;
  const productCategory = product ? await findCategory(product.category.slug) : null;
  const categories = roots
    .filter((c) => c.acceptsCustomRequests && /^[0-9a-f-]{36}$/.test(c.id))
    .map((c) => ({ id: c.id, name: c.name }));
  const rootId = productCategory ? (productCategory.trail[0] ?? productCategory.category).id : undefined;
  return (
    <CustomRequestForm
      userId={access.userId}
      categories={categories}
      defaults={{ productKind: product ? `Basado en: ${product.name}` : undefined, categoryId: rootId }}
    />
  );
}
