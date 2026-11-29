import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AddressCard, type AddressRow, NewAddress, ProfileForm } from "@/modules/account/forms";
import { AccountShell } from "@/modules/account/shell";

export const metadata: Metadata = { title: "Perfil y direcciones", robots: { index: false } };

async function Profile() {
  const me = await requireUser("/cuenta/perfil");
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers")
    .select("full_name, phone, country, accepts_marketing, addresses(id, label, recipient, line1, line2, city, region, postal_code, country, phone, is_default, created_at)")
    .eq("profile_id", me.userId).maybeSingle();
  const addresses = ((c?.addresses ?? []) as (AddressRow & { created_at: string })[])
    .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.created_at.localeCompare(b.created_at));
  return (
    <AccountShell me={me}>
      <h1 className="font-display text-4xl font-medium">Perfil y direcciones</h1>
      <p className="mt-2 text-ink-muted">{me.email}</p>
      <div className="mt-10 grid gap-14 lg:grid-cols-[22rem_1fr]">
        <section>
          <h2 className="eyebrow">Tus datos</h2>
          <div className="mt-4">
            <ProfileForm d={{ fullName: c?.full_name ?? me.fullName ?? "", phone: c?.phone ?? "", country: c?.country ?? "", marketing: c?.accepts_marketing ?? false }} />
          </div>
        </section>
        <section>
          <h2 className="eyebrow">Direcciones de entrega</h2>
          {addresses.length === 0 && <p className="mt-4 text-ink-muted">Guarda una dirección para no escribirla en cada compra.</p>}
          <ul className="mt-4 grid gap-4 xl:grid-cols-2">
            {addresses.map((a) => <AddressCard key={a.id} a={a} />)}
          </ul>
          <div className="mt-6"><NewAddress disabled={addresses.length >= 10} /></div>
        </section>
      </div>
    </AccountShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Profile /></Suspense>;
}
