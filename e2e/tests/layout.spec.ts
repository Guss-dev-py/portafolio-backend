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

  test('el logo y los links de la terminal miden al menos 24 px de alto (WCAG 2.5.8)', async ({ page }) => {
    await page.goto('/');
    const targets = [
      page.getByRole('button', { name: /FREIRE\.AF/ }),
      page.locator('a[href="#contacto"]', { hasText: 'contact --form' }),
    ];
    for (const target of targets) {
      // La terminal del hero escribe línea por línea: el link aparece al final.
      await expect(target).toBeVisible({ timeout: 15_000 });
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    }
  });
});

for (const ancho of [1440, 390]) {
  test(`stack a ${ancho} px: ninguna categoría pisa sus tecnologías`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/#sobre');
    const filas = page.locator('#sobre [class*="_srRow_"]');
    await expect(filas.first()).toBeVisible();
    const pisadas = await filas.evaluateAll((els) =>
      els
        .filter((fila) => {
          const k = fila.querySelector('[class*="_srK_"]') as HTMLElement;
          const v = fila.querySelector('[class*="_srV_"]')!.getBoundingClientRect();
          // scrollWidth: el texto que desborda su caja no cambia el rect.
          return k.getBoundingClientRect().left + k.scrollWidth > v.left;
        })
        .map((fila) => fila.textContent),
    );
    expect(pisadas).toEqual([]);
  });
}

// E2E_ADMIN_TOKEN es opcional: sirve cuando el límite de intentos de login ya
// se agotó en la misma corrida.
async function entrarAlAdmin(page: Page) {
  const token = process.env.E2E_ADMIN_TOKEN;
  if (token) {
    await page.addInitScript((t) => localStorage.setItem('token', t), token);
    return;
  }
  await page.goto('/admin/login');
  await page.getByLabel('USUARIO').fill(process.env.E2E_ADMIN_USER!);
  await page.getByLabel('CONTRASEÑA').fill(process.env.E2E_ADMIN_PASS!);
  await page.getByRole('button', { name: /iniciar sesión/i }).click();
  await expect(page).toHaveURL(/\/admin\/(?!login)/);
}

test.describe('Admin en el celular (390 px)', () => {
  test.skip(
    !process.env.E2E_ADMIN_TOKEN && (!process.env.E2E_ADMIN_USER || !process.env.E2E_ADMIN_PASS),
    'Definí E2E_ADMIN_USER y E2E_ADMIN_PASS para revisar el admin',
  );
  test.use({ viewport: { width: 390, height: 844 } });

  test('la tabla de proyectos entra en la pantalla: nada cortado ni encimado', async ({ page }) => {
    await entrarAlAdmin(page);
    await page.goto('/admin/projects');
    const filas = page.locator('[class*="_tableRow_"]:not([class*="_tableHead_"])');
    await expect(filas.first()).toBeVisible();

    const cortados = await filas.evaluateAll((els) =>
      els.flatMap((fila) => {
        const caja = fila.getBoundingClientRect();
        return [...fila.querySelectorAll('button, a')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > caja.right + 0.5 || r.left < caja.left - 0.5);
          })
          .map((el) => el.textContent);
      }),
    );
    expect(cortados).toEqual([]);

    const encimados = await page.locator('[class*="_tableHead_"]').evaluate((head) => {
      const celdas = [...head.children]
        .filter((c) => (c as HTMLElement).offsetParent !== null)
        .map((c) => c.getBoundingClientRect());
      let n = 0;
      for (let i = 0; i < celdas.length; i++)
        for (let j = i + 1; j < celdas.length; j++) {
          const [a, b] = [celdas[i], celdas[j]];
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) n++;
        }
      return n;
    });
    expect(encimados).toBe(0);
  });
});
