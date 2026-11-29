import { expect, test, type Page } from "@playwright/test";

/** Junta los errores de la consola y de la página para fallar si aparece alguno. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "la página no debe desplazarse a los lados").toBeLessThanOrEqual(1);
}

test("la portada carga con la marca y sin errores", async ({ page }) => {
  const errors = watchErrors(page);
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/Qori Kancha/i);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await noHorizontalScroll(page);
  expect(errors).toEqual([]);
});

test("cabeceras de seguridad presentes", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("del catálogo se llega a la ficha de un producto", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/buscar");
  const product = page.locator('a[href^="/productos/"]').first();
  if ((await product.count()) === 0) test.skip(true, "Aún no hay productos publicados");
  const href = await product.getAttribute("href");
  await page.goto(href!);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/S\/|PEN/).first()).toBeVisible();
  await noHorizontalScroll(page);
  expect(errors).toEqual([]);
});

test("la búsqueda responde", async ({ page }) => {
  const res = await page.goto("/buscar?q=ceramica");
  expect(res?.status()).toBe(200);
  await noHorizontalScroll(page);
});

test("el carrito vacío se muestra bien", async ({ page }) => {
  const res = await page.goto("/carrito");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("formulario Crea tu artesanía visible", async ({ page }) => {
  await page.goto("/crea-tu-artesania");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Con sesión se ve el formulario; sin sesión, la invitación a ingresar.
  await expect(page.locator("#solicitud form, a[href^='/ingresar']").first()).toBeVisible();
  await noHorizontalScroll(page);
});

test("seguimiento de pedido pide número y código", async ({ page }) => {
  await page.goto("/seguimiento");
  await expect(page.locator("form input:not([type=hidden])").first()).toBeVisible();
});

test("ingreso y registro cargan", async ({ page }) => {
  for (const path of ["/ingresar", "/registro", "/recuperar"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator('input[type="email"]').first()).toBeVisible();
  }
});

test("una dirección inexistente muestra la página 404 en español", async ({ page }) => {
  const res = await page.goto("/esta-ruta-no-existe-qk");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("No encontramos esta página")).toBeVisible();
});

test("un producto que no existe muestra la página de no encontrado", async ({ page }) => {
  // Con contenido en streaming el código puede llegar como 200; lo que importa es lo que se muestra y que no se indexe.
  await page.goto("/productos/esto-no-existe-qk-404");
  await expect(page.getByText(/No encontramos esta página|could not be found/).first()).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).not.toHaveCount(0);
});
