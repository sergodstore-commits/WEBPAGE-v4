import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { agendaAddDays, agendaToday } from '../../lib/agenda';
const password = 'E2e-Prueba-Sergod-2026!';
async function login(page: Page, owner = true) {
  await page.goto('/admin');
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill(owner ? 'e2e-agenda-owner@example.test' : 'e2e@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
}
async function open(page: Page) {
  await login(page);
  await page.goto('/admin/agenda');
  await expect(page.getByRole('heading', { name: 'Mi agenda', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis tareas', exact: true })).toBeVisible();
}
test('Agenda: página, API y fotos privadas también frente a otro administrador', async ({
  page,
  request,
}) => {
  await page.goto('/admin/agenda');
  await expect(page).toHaveURL(/\/admin\?agenda=1/);
  expect((await request.get('/api/admin/agenda/state')).status()).toBe(401);
  expect((await request.get('/api/admin/agenda/report?month=2026-12')).status()).toBe(401);
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill('e2e-agenda-owner@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL('/admin/agenda');
  await expect(page.getByRole('heading', { name: 'Mi agenda', exact: true })).toBeVisible();
  const context = await page.context().browser()!.newContext();
  const other = await context.newPage();
  await login(other, false);
  await expect(other.getByRole('link', { name: 'Mi agenda', exact: true })).toHaveCount(0);
  expect((await other.request.get('/api/admin/agenda/state')).status()).toBe(403);
  expect((await other.request.get('/api/admin/agenda/report?month=2026-12')).status()).toBe(403);
  expect(
    (
      await other.request.get('/api/admin/agenda/photos/00000000-0000-4000-8000-000000000001')
    ).status(),
  ).toBe(403);
  const denied = await other.goto('/admin/agenda');
  expect(denied?.status()).toBe(404);
  await context.close();
});
test('Agenda: tareas se sincronizan entre dispositivos sin recargar', async ({ page, browser }) => {
  await open(page);
  const context = await browser.newContext();
  await context.addCookies(await page.context().cookies());
  const phone = await context.newPage();
  await phone.goto('/admin/agenda');
  await expect(phone.getByRole('heading', { name: 'Mis tareas' })).toBeVisible();
  const title = 'Tarea sincronizada ' + Date.now();
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
  await page.getByLabel('Tarea', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(phone.getByRole('heading', { name: title, exact: true })).toBeVisible({
    timeout: 30000,
  });
  await phone.getByRole('checkbox', { name: 'Completar ' + title, exact: true }).click();
  await expect(page.getByText(/Completadas/)).toBeVisible({ timeout: 30000 });
  await context.close();
});
test('Agenda: rutinas con instrucciones, días seleccionados y formulario móvil', async ({
  page,
}, info) => {
  await open(page);
  const title = 'Rutina de piscina ' + Date.now();
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
  await page.getByLabel('Tarea', { exact: true }).fill(title);
  await page.getByLabel('Repetición', { exact: true }).selectOption('selected');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Selecciona al menos un día',
  );
  await page.getByRole('checkbox', { name: 'Lun', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Jue', exact: true }).check();
  await page
    .getByLabel('Instrucciones (opcional)', { exact: true })
    .fill('Contar pastillas y reactivos; comprar según consumo real.');
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`rutina-formulario-${width}.png`) });
  }
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const state = await (await page.request.get('/api/admin/agenda/state')).json();
  const task = state.tasks.find((item: any) => item.title === title);
  expect(task.repeat_days).toEqual([1, 4]);
  expect(task.notes).toContain('Contar pastillas');
  const programmed = page
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: /^Programadas/ }) })
    .first();
  if (task.due_on > agendaToday()) await programmed.locator('summary').first().click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar ' + title, exact: true }).click();
  await expect(page.getByLabel('Repetición', { exact: true })).toHaveValue('selected');
  await expect(page.getByRole('checkbox', { name: 'Lun', exact: true })).toBeChecked();
  await page.getByLabel('Repetición', { exact: true }).selectOption('daily');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    (await (await page.request.get('/api/admin/agenda/state')).json()).tasks.find(
      (item: any) => item.title === title,
    ).repeat_days,
  ).toHaveLength(7);
});

test('Agenda: tachar hábitos, registrar actividad y sueño, informe privado y descarga móvil', async ({
  page,
}, info) => {
  await open(page);
  const baseline = await (
    await page.request.get('/api/admin/agenda/report?month=' + agendaToday().slice(0, 7))
  ).json();
  const exercise = 'Actividad personal ' + Date.now(),
    sleep = 'Descanso personal ' + Date.now();
  for (const [title, metric] of [
    [exercise, 'exercise'],
    [sleep, 'sleep'],
  ]) {
    await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
    await page.getByLabel('Tarea', { exact: true }).fill(title);
    await page.getByLabel('Área de la tarea', { exact: true }).selectOption('personal');
    await page.getByLabel('Registro de tiempo', { exact: true }).selectOption(metric);
    await page.getByLabel('Repetición', { exact: true }).selectOption('daily');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Completar ' + title, exact: true }).click();
    await page
      .getByLabel(
        metric === 'sleep' ? 'Horas que dormiste realmente' : 'Minutos de actividad realizados',
        { exact: true },
      )
      .fill(metric === 'sleep' ? '7.5' : '25');
    await page.getByRole('button', { name: 'Registrar y completar', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.getByRole('tab', { name: 'Informe', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Informe mensual', exact: true })).toBeVisible();
  await expect(
    page.getByText(baseline.exercise_minutes + 25 + ' min', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('7.5 h', { exact: true })).toBeVisible();
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: info.outputPath(`informe-mensual-${width}.png`),
      fullPage: true,
    });
  }
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar informe', exact: true }).click();
  expect((await downloadEvent).suggestedFilename()).toBe(
    'agenda-sergod-' + agendaToday().slice(0, 7) + '.txt',
  );
  await page.getByRole('tab', { name: 'Tareas', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Completadas (' }).click();
  const heading = page.getByRole('heading', { name: exercise, exact: true });
  await expect(heading).toHaveClass(/done/);
  await page.getByRole('checkbox', { name: 'Completar ' + exercise, exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Completar ' + exercise, exact: true }),
  ).not.toBeChecked();
  const report = await (
    await page.request.get('/api/admin/agenda/report?month=' + agendaToday().slice(0, 7))
  ).json();
  expect(report.exercise_minutes).toBe(baseline.exercise_minutes);
  expect(report.sleep_hours_average).toBe(7.5);
  const filters = page.getByRole('group', { name: 'Filtrar tareas por área', exact: true });
  await filters.getByRole('button', { name: 'Piscina', exact: true }).click();
  await expect(page.getByRole('heading', { name: exercise, exact: true })).toHaveCount(0);
});

test('Agenda: reservas de varios días, calendario y adaptación móvil', async ({ page }, info) => {
  await open(page);
  await page.getByRole('tab', { name: 'Calendario', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo evento', exact: true }).click();
  const title = 'Reserva local ' + Date.now();
  await page.getByLabel('Nombre del evento', { exact: true }).fill(title);
  await page.getByLabel('Categoría', { exact: true }).selectOption('personal');
  await page.getByLabel('Último día', { exact: true }).fill(agendaAddDays(agendaToday(), 2));
  await page.getByLabel('Total (CLP)', { exact: true }).fill('200000');
  await page.getByLabel('Abono recibido (CLP)', { exact: true }).fill('50000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('heading', { name: title, exact: true })
      .locator('..')
      .getByText('Saldo $150.000', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Semana', exact: true }).click();
  await expect(page.locator('button[data-today]')).toHaveCount(7);
  await page.getByRole('button', { name: 'Mes', exact: true }).click();
  await expect(page.locator('button[data-today]')).toHaveCount(42);
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const tab of ['Tareas', 'Calendario', 'Mensajes', 'Pagos']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        tab + ' ' + width,
      ).toBeLessThanOrEqual(1);
      if (width !== 320)
        await page.screenshot({ path: info.outputPath(`${tab}-${width}.png`), fullPage: true });
    }
  }
});
test('Agenda: apartar, liberar y registrar un pago con saldo coherente', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Pagos', exact: true }).click();
  await page.getByRole('button', { name: 'Actualizar saldo y meta', exact: true }).click();
  await page.getByLabel('Dinero actual (CLP)', { exact: true }).fill('100000');
  await page.getByLabel('Meta general (CLP)', { exact: true }).fill('200000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nuevo pago', exact: true }).click();
  const title = 'Proveedor local ' + Date.now();
  await page.getByLabel('Proveedor o cuenta', { exact: true }).fill(title);
  await page.getByLabel('Monto (CLP)', { exact: true }).fill('70000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const card = page.getByRole('article', { name: 'Pago ' + title, exact: true });
  await expect(card.getByRole('button', { name: 'Registrar pago', exact: true })).toBeDisabled();
  await card.getByRole('button', { name: 'Apartar dinero', exact: true }).click();
  await page.getByLabel('Monto a repartir (CLP)', { exact: true }).fill('40000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(card.getByText('$30.000', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Apartar dinero', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await card.getByRole('button', { name: 'Registrar pago', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(card.locator('span[data-ready=true]')).toHaveText('Pagado');
  const state = await (await page.request.get('/api/admin/agenda/state')).json();
  expect(state.wallet.balance).toBe(30000);
});
test('Agenda: mensaje propio con fotos comprimidas y descarga protegida', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Mensajes', exact: true }).click();
  await expect(page.getByText('$200.000 hasta 40 personas.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  const title = 'Mensaje real ' + Date.now();
  await page.getByLabel('Título del mensaje', { exact: true }).fill(title);
  await page
    .getByLabel('Texto del mensaje', { exact: true })
    .fill('Texto privado para compartir con mis clientes.');
  const buffer = await sharp({
    create: { width: 1400, height: 1000, channels: 3, background: '#158898' },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel('Añadir fotos reales', { exact: true })
    .setInputFiles({ name: 'piscina.png', mimeType: 'image/png', buffer });
  await expect(page.getByRole('img', { name: 'Foto adjunta 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: title + ' 1 fotos', exact: true }).click();
  const image = page.getByRole('img', { name: 'Foto real 1 de ' + title, exact: true });
  await expect(image).toBeVisible();
  const url = await image.getAttribute('src');
  expect(url).toMatch(/^\/api\/admin\/agenda\/photos\//);
  const response = await page.request.get(url!);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-store');
  expect((await response.body()).length).toBeLessThan(200000);
});
test('Agenda: manifest instalable y service worker sin datos privados en caché', async ({
  page,
}) => {
  await open(page);
  const manifest = await (await page.request.get('/admin/agenda/manifest.webmanifest')).json();
  expect(manifest.scope).toBe('/admin/agenda');
  expect(manifest.start_url).toBe('/admin/agenda');
  expect(manifest.icons.some((i: any) => i.sizes === '512x512')).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean(await navigator.serviceWorker.getRegistration('/admin/agenda')),
      ),
    )
    .toBe(true);
  const privateCaches = await page.evaluate(async () => {
    const keys = await caches.keys();
    const urls: string[] = [];
    for (const key of keys) {
      for (const request of await (await caches.open(key)).keys()) urls.push(request.url);
    }
    return urls.filter((u) => u.includes('/agenda'));
  });
  expect(privateCaches).toEqual([]);
  const response = await page.request.get('/admin/agenda');
  expect(response.headers()['cache-control']).toContain('no-store');
  expect(response.headers()['x-robots-tag']).toContain('noindex');
});

test('Agenda: los errores se explican dentro del formulario y conservan sus datos', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('tab', { name: 'Calendario', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo evento', exact: true }).click();
  const title = 'Validación local ' + Date.now();
  await page.getByLabel('Nombre del evento', { exact: true }).fill(title);
  await page.getByLabel('Categoría', { exact: true }).selectOption('personal');
  await page.getByLabel('Total (CLP)', { exact: true }).fill('10000');
  await page.getByLabel('Abono recibido (CLP)', { exact: true }).fill('20000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toHaveText('El abono no puede superar el total.');
  await expect(page.getByLabel('Nombre del evento', { exact: true })).toHaveValue(title);
  await page.getByLabel('Abono recibido (CLP)', { exact: true }).fill('5000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});

test('Agenda: un formulario abierto no sobrescribe una edición remota sincronizada', async ({
  page,
}) => {
  await open(page);
  async function mutate(command: Record<string, unknown>) {
    const state = await (await page.request.get('/api/admin/agenda/state')).json();
    const response = await page.request.post('/api/admin/agenda/command', {
      headers: { Origin: 'http://localhost:3100' },
      data: { key: crypto.randomUUID(), revision: state.revision, command },
    });
    expect(response.status()).toBe(200);
    return response.json();
  }
  const title = 'Edición simultánea ' + Date.now();
  const state = await mutate({ type: 'task.save', value: { title } }),
    task = state.tasks.find((t: any) => t.title === title);
  await page.reload();
  await page.getByRole('button', { name: 'Editar ' + title, exact: true }).click();
  await page.getByLabel('Tarea', { exact: true }).fill(title + ' desde PC');
  await mutate({ type: 'task.save', value: { id: task.id, title: title + ' desde celular' } });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('h3').filter({ hasText: title + ' desde celular' })).toHaveCount(1, {
    timeout: 30000,
  });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'La agenda cambió en otro dispositivo',
  );
  const confirmed = await (await page.request.get('/api/admin/agenda/state')).json();
  expect(confirmed.tasks.find((t: any) => t.id === task.id).title).toBe(title + ' desde celular');
  await expect(page.getByLabel('Tarea', { exact: true })).toHaveValue(title + ' desde PC');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title + ' desde PC', exact: true })).toBeVisible();
});

test('Agenda: al cambiar de día actualiza tareas programadas aunque la revisión no cambie', async ({
  page,
}) => {
  await page.clock.install({ time: new Date() });
  await open(page);
  const title = 'Tarea de mañana ' + Date.now();
  const state = await (await page.request.get('/api/admin/agenda/state')).json();
  const tomorrow = agendaAddDays(agendaToday(), 1);
  const response = await page.request.post('/api/admin/agenda/command', {
    headers: { Origin: 'http://localhost:3100' },
    data: {
      key: crypto.randomUUID(),
      revision: state.revision,
      command: { type: 'task.save', value: { title, due_on: tomorrow } },
    },
  });
  expect(response.status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mis tareas', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(new Date(tomorrow + 'T15:00:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});
