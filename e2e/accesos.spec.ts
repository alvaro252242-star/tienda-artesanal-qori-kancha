import { expect, test } from "@playwright/test";

/** Sin sesión, ninguna parte privada se abre: todo lleva al ingreso. */
const PRIVATE = ["/admin", "/admin/pedidos", "/admin/finanzas", "/admin/reportes", "/admin/contenido", "/admin/avisos", "/trabajo", "/cuenta", "/cuenta/avisos"];

for (const path of PRIVATE) {
  test(`sin sesión ${path} pide ingresar`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/ingresar/);
  });
}

test("la descarga de reportes no se entrega sin permiso", async ({ request }) => {
  const res = await request.get("/admin/reportes/csv", { maxRedirects: 0 });
  expect([302, 303, 307, 403]).toContain(res.status());
  expect(await res.text()).not.toContain("Pedidos,Unidades");
});
