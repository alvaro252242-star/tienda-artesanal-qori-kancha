import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { CurrencyProvider } from "@/modules/currency/currency";
import { getUsdRate } from "@/modules/currency/rate";
import { Suspense } from "react";
import { getSiteContent } from "@/modules/cms/content";
import { AnnouncementBar } from "@/modules/cms/sections";

async function Announcement() {
  return <AnnouncementBar a={(await getSiteContent()).announcement} />;
}

export default function StoreLayout({ children }: LayoutProps<"/">) {
  // El tipo de cambio llega como promesa: no frena la página; solo lo esperan los precios en dólares.
  return (
    <CurrencyProvider rate={getUsdRate()}>
      <Suspense fallback={null}><Announcement /></Suspense>
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </CurrencyProvider>
  );
}
