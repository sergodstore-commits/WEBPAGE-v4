import { expect, test } from '@playwright/test';
import type { Product } from '../../lib/types';

test('Retired pages and public import endpoints return 404', async ({ request }) => {
  for (const route of [
    '/noticias',
    '/noticias/tcg/old-article',
    '/comunidad',
    '/torneos',
    '/publicacion/old-post',
    '/pruebas/explorador',
    '/admin/noticias',
    '/admin/liga',
    '/admin/integraciones',
    '/admin/transmisiones',
    '/api/news',
    '/api/community/editions',
    '/api/rankings',
    '/api/tournaments',
    '/api/posts',
    '/api/cron/content',
    '/api/cron/content-worker',
  ])
    expect((await request.get(route)).status(), route).toBe(404);
});

test('Legacy preorder links preserve search and redirect to the unified catalog', async ({
  request,
  page,
}) => {
  const response = await request.get('/preventas?busqueda=Chaos&grupo=yugioh', { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  const target = new URL(response.headers().location, 'http://localhost:3100');
  expect(target.pathname).toBe('/tienda');
  expect(target.searchParams.get('tipo')).toBe('preventa');
  expect(target.searchParams.get('busqueda')).toBe('Chaos');
  expect(target.searchParams.get('grupo')).toBe('yugioh');
  await page.goto('/preventas?busqueda=Chaos');
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/tienda' &&
      url.searchParams.get('tipo') === 'preventa' &&
      url.searchParams.get('busqueda') === 'Chaos',
  );
});

test('Store shows store and preorder cards; the accessible preorder filter keeps dates and conditions', async ({
  page,
}, info) => {
  const now = Date.now();
  const base: Product = {
    id: 'phase1-store',
    slug: 'phase1-store',
    name: 'Sobre disponible',
    description: 'Descripción del producto.',
    sku: 'STORE-1',
    price: 5000,
    discount_percent: 0,
    category: 'Yu-Gi-Oh!',
    catalog_group: '',
    catalog_name: '',
    brand: 'Konami',
    options: {},
    tags: [],
    specifications: [],
    source_url: '',
    stock: 5,
    reserved: 0,
    available: 5,
    kind: 'store',
    status: 'published',
    images: ['/brand/sergod-logo.webp'],
    opens_at: null,
    closes_at: null,
    max_per_customer: null,
    delivery_terms: '',
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    version: 1,
  };
  const preorder: Product = {
    ...base,
    id: 'phase1-preorder',
    slug: 'phase1-preorder',
    name: 'Chaos de preventa',
    kind: 'preorder',
    opens_at: new Date(now - 86400000).toISOString(),
    closes_at: new Date(now + 86400000).toISOString(),
    release_date: '2099-02-01',
    max_per_customer: 2,
    delivery_terms: 'Entrega después del lanzamiento.',
  };
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: null });
    if (url.pathname === '/api/settings')
      return route.fulfill({ json: { name: 'SERGOD STORE', carriers: [] } });
    if (url.pathname === '/api/products') return route.fulfill({ json: [base, preorder] });
    return route.fulfill({ status: 404, json: { error: 'Fuera de este recorrido' } });
  });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tienda');
    await expect(page.getByRole('heading', { name: 'Tienda', exact: true })).toBeVisible();
    await expect(page.locator('.store-product-card')).toHaveCount(2);
    if (width === 375)
      expect(
        (await page.locator('.store-product-card').first().boundingBox())!.height,
      ).toBeLessThan(650);
    await expect(page.locator('[data-banner-art], [data-hero]')).toHaveCount(0);
    for (const label of ['Comunidad', 'Noticias', 'Torneos'])
      await expect(page.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    const mode = page.getByRole('navigation', { name: 'Tipo de compra' });
    await mode.getByRole('button', { name: 'Preventas', exact: true }).click();
    await expect(page.locator('.store-product-card')).toHaveCount(1);
    await expect(page.locator('.store-product-card')).toContainText('Chaos de preventa');
    await expect(page.locator('.store-product-card')).toContainText('Reserva abierta');
    await expect(page.locator('.store-product-card')).toContainText('Máximo 2 por cliente');
    await expect(page).toHaveURL((url) => url.searchParams.get('tipo') === 'preventa');
    await page.reload();
    await expect(page.locator('.store-product-card')).toHaveCount(1);
    await mode.getByRole('button', { name: 'Todo el catálogo', exact: true }).click();
    await expect(page.locator('.store-product-card')).toHaveCount(2);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`catalogo-${width}.png`), fullPage: true });
  }
});
