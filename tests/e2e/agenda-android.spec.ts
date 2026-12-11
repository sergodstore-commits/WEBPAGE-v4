import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import release from '../../public/downloads/sergod-agenda.json';

test('Android: APK descargable, integridad, asociación de firma y agenda privada', async ({
  request,
}) => {
  const legacy = await request.get('/downloads/sergod-agenda-1.0.0.apk', { maxRedirects: 0 });
  expect(legacy.status()).toBe(307);
  expect(legacy.headers().location).toBe(release.path);
  const response = await request.get(release.path);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/vnd.android.package-archive');
  expect(response.headers()['content-disposition']).toContain('attachment');
  const bytes = await response.body();
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.length).toBe(release.bytes);
  expect(bytes.length).toBeLessThan(1024 * 1024);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(release.sha256);
  const links = await (await request.get('/.well-known/assetlinks.json')).json();
  expect(links).toEqual([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: release.packageName,
        sha256_cert_fingerprints: [release.certificateSha256],
      },
    },
  ]);
  const agenda = await request.get('/admin/agenda?app=android', { maxRedirects: 0 });
  expect([302, 303, 307, 308]).toContain(agenda.status());
  expect(agenda.headers().location).toContain('/admin?agenda=1');
  expect((await request.get('/api/admin/agenda/state')).status()).toBe(401);
});

test('Android: el propietario encuentra la descarga en la agenda, también en celular', async ({
  page,
}, info) => {
  await page.goto('/admin');
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill('e2e-agenda-owner@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('E2e-Prueba-Sergod-2026!');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/agenda');
    await page.getByText('App y recordatorios', { exact: true }).click();
    const download = page.getByRole('link', { name: 'Descargar APK para Android', exact: true });
    await expect(download).toBeVisible();
    await expect(download).toHaveAttribute('href', release.path);
    await expect(download).toHaveAttribute('download', '');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`android-descarga-${width}.png`) });
  }
});
