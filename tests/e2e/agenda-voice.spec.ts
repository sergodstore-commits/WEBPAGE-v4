import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { agendaAddDays, agendaToday } from '../../lib/agenda';
// All three journeys use the same owner's normal session, as the real app does.
// Keep the production login allowance intact when running the complete suite.
let ownerCookies: Awaited<ReturnType<BrowserContext['cookies']>> | null = null;
async function open(page: Page) {
  if (ownerCookies) await page.context().addCookies(ownerCookies);
  else {
    await page.goto('/admin');
    await page
      .getByLabel('Correo electrónico', { exact: true })
      .fill('e2e-agenda-owner@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('E2e-Prueba-Sergod-2026!');
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
    ownerCookies = await page.context().cookies();
  }
  await page.goto('/admin/agenda');
  await expect(page.getByRole('heading', { name: 'Mi agenda', exact: true })).toBeVisible();
}
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__speechInstances = [];
    w.__speechAborted = 0;
    w.SpeechRecognition = class {
      onresult: any;
      onend: any;
      onerror: any;
      constructor() {
        w.__speechInstances.push(this);
      }
      start() {}
      stop() {
        this.onend?.();
      }
      abort() {
        w.__speechAborted++;
        this.onend?.();
      }
    };
  });
}
test('Bitácora por voz: revisar, corregir, registrar horas y descarga móvil', async ({
  page,
}, info) => {
  await fakeSpeech(page);
  await open(page);
  const response = await page.request.get('/admin/agenda');
  expect(response.headers()['permissions-policy']).toContain('microphone=(self)');
  const store = await page.request.get('/tienda');
  expect(store.headers()['permissions-policy']).toContain('microphone=()');
  await page.getByRole('button', { name: 'Registrar mi día', exact: true }).click();
  const textarea = page.getByLabel('Qué pasó en tu día', { exact: true });
  await textarea.fill('Mi día real:');
  await page.getByRole('button', { name: 'Dictar en español', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Guardar en bitácora', exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => {
    const r = (window as any).__speechInstances.at(-1);
    r.onresult({
      results: [{ 0: { transcript: 'Llegué a la piscina a las diez' }, isFinal: false }],
    });
  });
  await expect(textarea).toHaveValue('Mi día real:\nLlegué a la piscina a las diez');
  await page.evaluate(() => {
    const r = (window as any).__speechInstances.at(-1);
    r.onresult({
      results: [
        {
          0: { transcript: 'Llegué a la piscina a las diez y terminé a las once.' },
          isFinal: true,
        },
      ],
    });
  });
  await page.getByRole('button', { name: 'Terminar dictado', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Guardar en bitácora', exact: true }),
  ).toBeEnabled();
  const body = 'Hoy cambié el horario porque tuve que comprar cloro. ' + Date.now();
  await textarea.fill(body);
  const yesterday = agendaAddDays(agendaToday(), -1);
  await page.getByLabel('Inicio real (opcional)', { exact: true }).fill(yesterday + 'T10:00');
  await page.getByLabel('Fin real (opcional)', { exact: true }).fill(yesterday + 'T11:00');
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    expect(
      await page.getByRole('dialog').evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('bitacora-voz-' + width + '.png') });
  }
  await page.getByRole('button', { name: 'Guardar en bitácora', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(body, { exact: true })).toBeVisible();
  const exported = await page.request.get('/api/admin/agenda/notes/export?month=all');
  expect(await exported.text()).toContain(body);
});
test('Voz: permiso denegado, nueva sesión y cierre no pierden el texto ni dejan el micrófono activo', async ({
  page,
}) => {
  await fakeSpeech(page);
  await open(page);
  await page.getByRole('button', { name: 'Registrar mi día', exact: true }).click();
  const textarea = page.getByLabel('Qué pasó en tu día', { exact: true });
  await textarea.fill('Texto escrito antes.');
  await page.getByRole('button', { name: 'Dictar en español', exact: true }).click();
  await page.evaluate(() => {
    (window as any).__speechInstances.at(-1).onerror({ error: 'not-allowed' });
  });
  await expect(textarea).toHaveValue('Texto escrito antes.');
  await expect(page.getByText(/El micrófono no tiene permiso/)).toBeVisible();
  await page.getByRole('button', { name: 'Dictar en español', exact: true }).click();
  await page.evaluate(() => {
    (window as any).__speechInstances
      .at(-1)
      .onresult({ results: [{ 0: { transcript: 'Y además caminé.' }, isFinal: true }] });
  });
  await page.getByRole('button', { name: 'Terminar dictado', exact: true }).click();
  await expect(textarea).toHaveValue('Texto escrito antes.\nY además caminé.');
  await page.getByRole('button', { name: 'Dictar en español', exact: true }).click();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  expect(await page.evaluate(() => (window as any).__speechAborted)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Registrar mi día', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Guardar en bitácora', exact: true }),
  ).toBeEnabled();
});
test('Voz: si el navegador no admite dictado, la bitácora sigue disponible por escrito', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
    Object.defineProperty(window, 'webkitSpeechRecognition', {
      value: undefined,
      configurable: true,
    });
  });
  await open(page);
  await page.getByRole('button', { name: 'Registrar mi día', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Dictar en español' })).toHaveCount(0);
  await expect(
    page.getByText('Puedes escribir o usar el micrófono del teclado de Android.'),
  ).toBeVisible();
  const body = 'Registro sin hora exacta ' + Date.now();
  await page.getByLabel('Qué pasó en tu día', { exact: true }).fill(body);
  await page.getByRole('button', { name: 'Guardar en bitácora', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(body, { exact: true })).toBeVisible();
});
