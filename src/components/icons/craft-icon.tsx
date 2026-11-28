import type { CraftIcon as CraftIconName } from "@/modules/catalog/initial-categories";

/**
 * Ilustraciones de línea fina para cada tipo de artesanía. Se usan mientras
 * no haya fotografías reales; luego el CMS las reemplaza por fotos.
 */
const paths: Record<CraftIconName, React.ReactNode> = {
  ceramic: (
    <>
      <path d="M26 10h12M27 10c0 4-1 6-4 9-4 4-7 9-7 16 0 10 6 19 16 19s16-9 16-19c0-7-3-12-7-16-3-3-4-5-4-9" />
      <path d="M20 32c8 3 16 3 24 0M18 40c9 3 19 3 28 0" />
      <path d="M26 54h12" />
    </>
  ),
  handbag: (
    <>
      <path d="M14 26h36l-3 28H17z" />
      <path d="M24 26c0-9 3-14 8-14s8 5 8 14" />
      <path d="M14 26c6 6 30 6 36 0" />
      <rect x="29" y="31" width="6" height="5" rx="1" />
    </>
  ),
  backpack: (
    <>
      <path d="M18 24c0-7 6-12 14-12s14 5 14 12v28a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3z" />
      <path d="M27 12c0-3 2-5 5-5s5 2 5 5" />
      <path d="M22 38h20v12H22zM22 43h20" />
      <path d="M18 28h28" />
    </>
  ),
  textile: (
    <>
      <path d="M10 18h44v12H10zM10 34h44v12H10z" />
      <path d="M10 46l4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6" />
      <path d="M14 24l5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3M14 40l5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3" />
    </>
  ),
  souvenir: (
    <>
      <path d="M14 28h36v26H14zM11 20h42v8H11z" />
      <path d="M32 20v34" />
      <path d="M32 20c-3-7-12-9-12-3 0 3 6 3 12 3 6 0 12 0 12-3 0-6-9-4-12 3" />
    </>
  ),
  decor: (
    <>
      <rect x="12" y="12" width="40" height="40" />
      <rect x="17" y="17" width="30" height="30" />
      <path d="M17 41l9-11 6 7 5-5 10 9" />
      <circle cx="39" cy="24" r="3" />
    </>
  ),
  accessory: (
    <>
      <path d="M14 14c0 18 8 30 18 30s18-12 18-30" />
      <circle cx="32" cy="48" r="4" />
      <circle cx="20" cy="34" r="2" />
      <circle cx="44" cy="34" r="2" />
      <circle cx="25" cy="40" r="2" />
      <circle cx="39" cy="40" r="2" />
    </>
  ),
  custom: (
    <>
      <path d="M40 12l12 12-24 24-14 2 2-14z" />
      <path d="M36 16l12 12" />
      <path d="M12 56c8-4 14 2 22-2s12-4 18 0" />
    </>
  ),
};

export function CraftIcon({
  name,
  className = "",
  title,
}: {
  name: CraftIconName;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {paths[name]}
    </svg>
  );
}
