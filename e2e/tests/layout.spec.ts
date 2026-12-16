import { test, expect, type Page } from '@playwright/test';

// jsdom no calcula layout: estas medidas solo existen en un navegador real.

async function anchoTextoProyectos(page: Page) {
  const filas = page.locator('#proyectos [class*="_indexRow_"]');
  await expect(filas.first()).toBeVisible();
  return filas.evaluateAll((els) =>
    els.map((fila) => {
      const texto = fila.querySelector('[class*="_projDesc_"]')!.parentElement!;
      const estilo = getComputedStyle(fila);
      const util =
        fila.getBoundingClientRect().width -
        parseFloat(estilo.paddingLeft) -
        parseFloat(estilo.paddingRight);
      return texto.getBoundingClientRect().width / util;
    }),
  );
}

test.describe('Layout en el celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('el texto de cada proyecto usa casi todo el ancho de la fila', async ({ page }) => {
    await page.goto('/#proyectos');
    for (const proporcion of await anchoTextoProyectos(page)) {
      expect(proporcion).toBeGreaterThan(0.85);
    }
  });
});
