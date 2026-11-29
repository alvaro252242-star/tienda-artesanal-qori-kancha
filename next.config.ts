import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Solo imágenes públicas del catálogo en Supabase Storage.
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Evita que el código de seguimiento de la URL se filtre a otros sitios.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Solo HTTPS durante 2 años, también en subdominios.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // La cámara solo la usa el escáner de la caja e inventario, en este mismo sitio.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
          // Nadie puede incrustar la tienda ni cambiar a dónde envían los formularios.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
        ],
      },
    ];
  },
  experimental: {
    authInterrupts: true, // habilita forbidden() para accesos sin permiso
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
