import { expect, test } from '@playwright/test';

test('Portada: cartas originales, accesos visibles y sin cargar el catálogo', async ({
  page,
}, info) => {
  let productRequests = 0;
  await page.route('**/api/products**', (route) => {
    productRequests++;
    return route.fulfill({ json: [] });
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: null }));
  await page.route('**/api/settings', (route) => route.fulfill({ json: { name: 'SERGOD STORE' } }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const hero = page.getByTestId('home-hero');
    await expect(hero).toHaveAttribute('data-motion', 'reduced');
    await expect(
      page.getByRole('heading', { name: 'Tu próxima partida empieza aquí.' }),
    ).toBeVisible();
    for (const name of ['Explorar la tienda', 'Ver preventas']) {
      const bounds = await hero.getByRole('link', { name, exact: true }).boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.y).toBeGreaterThan(0);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
    }
    await expect(page.locator('.store-product-card')).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
    ).toBeLessThanOrEqual(1);
    await expect
      .poll(() =>
        page
          .locator('[data-hero-card] img:visible')
          .evaluateAll((images) =>
            images.every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0,
            ),
          ),
      )
      .toBe(true);
    await page.screenshot({ path: info.outputPath(`portada-${viewport.width}.png`) });
  }
  expect(productRequests).toBe(0);
  await page
    .getByTestId('home-hero')
    .getByRole('link', { name: 'Ver preventas', exact: true })
    .click();
  await expect(page).toHaveURL(/\/tienda\?tipo=preventa/);
});

test('Portada: se puede pausar el movimiento y se conserva al recargar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const hero = page.getByTestId('home-hero');
  await expect(hero).toHaveAttribute('data-motion', 'running');
  await page.getByRole('button', { name: 'Pausar movimiento', exact: true }).click();
  await expect(hero).toHaveAttribute('data-motion', 'paused');
  await page.reload();
  await expect(hero).toHaveAttribute('data-motion', 'paused');
  await page.getByRole('button', { name: 'Activar movimiento', exact: true }).click();
  await expect(hero).toHaveAttribute('data-motion', 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(hero).toHaveAttribute('data-motion', 'reduced');
  await expect(
    page.getByRole('button', { name: 'Movimiento reducido', exact: true }),
  ).toBeDisabled();
});

test('Navegación: enlaces antiguos conservan filtros y la pestaña activa distingue las preventas', async ({
  page,
}) => {
  await page.goto('/?tipo=preventa&busqueda=Chaos');
  await expect(page).toHaveURL(/\/tienda\?tipo=preventa&busqueda=Chaos/);
  const nav = page.locator('header nav').first();
  await expect(nav.getByRole('link', { name: 'Preventas', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await nav.getByRole('link', { name: 'Tienda', exact: true }).click();
  await expect(page).toHaveURL(/\/tienda$/);
  await expect(nav.getByRole('link', { name: 'Tienda', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('button', { name: 'Mostrar filtros', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(page.getByRole('combobox', { name: 'Categoría', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar filtros', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Categoría', exact: true })).toBeVisible();
});
