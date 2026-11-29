import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas de recorrido en el navegador. Solo leen: nunca crean pedidos ni datos en producción.
 * BASE_URL: la web a probar (por defecto la de producción). En CI se corren tras cada despliegue.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "https://qori-kancha.vercel.app",
    trace: "off",
    locale: "es-PE",
    timezoneId: "America/Lima",
  },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    { name: "celular", use: { ...devices["Pixel 7"] } },
  ],
});
