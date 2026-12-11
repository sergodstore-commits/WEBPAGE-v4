import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { agendaToday } from '../../lib/agenda';
test('Agenda: notas fechadas, avisos de rutina y exportación privada móvil', async ({
  page,
}, info) => {
  await page.goto('/admin');
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill('e2e-agenda-owner@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('E2e-Prueba-Sergod-2026!');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
  await page.goto('/admin/agenda');
  await expect(page.getByRole('heading', { name: 'Mis tareas', exact: true })).toBeVisible();
  const title = 'Bitácora de prueba ' + Date.now();
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
  await page.getByLabel('Tarea', { exact: true }).fill(title);
  await page.getByLabel('Repetición', { exact: true }).selectOption('daily');
  await page.getByLabel('Hora de inicio (Santiago)', { exact: true }).fill('09:00');
  await expect(page.getByLabel('Aviso antes de comenzar')).toHaveValue('10');
  await page.getByLabel('Instrucciones (opcional)').fill('Instrucción permanente de prueba');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Notas de ' + title, exact: true }).click();
  await page
    .getByLabel('Nueva nota', { exact: true })
    .fill('Hoy caminé y me sentí con más energía.');
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    const titleBox = await page.getByRole('heading', { name: title, exact: true }).boundingBox();
    expect(titleBox!.width).toBeGreaterThan(130);
    await page.screenshot({ path: info.outputPath('nota-' + width + '.png') });
  }
  await page.getByRole('button', { name: 'Guardar nota', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Completar ' + title, exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Completadas (' }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Completar ' + title, exact: true }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Notas de ' + title, exact: true }).click();
  await expect(page.getByLabel('Notas guardadas')).toContainText('más energía');
  await page.getByLabel('Nueva nota', { exact: true }).fill('Mañana intentaré mantener el hábito.');
  await page.getByRole('button', { name: 'Guardar nota', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Informe', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar informe', exact: true }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('agenda-sergod-' + agendaToday().slice(0, 7) + '.txt');
  const content = await readFile((await file.path())!, 'utf8');
  expect(content).toContain('Hoy caminé');
  expect(content).toContain('Mañana intentaré');
  expect(content).toContain('Santiago');
  const allDownload = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar todas mis notas' }).click();
  const all = await allDownload;
  expect(all.suggestedFilename()).toBe('agenda-sergod-all.txt');
  expect(await readFile((await all.path())!, 'utf8')).toContain(title);
  const state = await (await page.request.get('/api/admin/agenda/state')).json();
  const task = state.tasks.find((t: any) => t.title === title);
  expect(task.notes).toBe('Instrucción permanente de prueba');
  expect(task.notify_before).toBe(10);
  expect(task.start_time).toBe('09:00');
  const outsider = await page.context().browser()!.newContext();
  expect(
    (
      await outsider.request.get('http://localhost:3100/api/admin/agenda/notes/export?month=all')
    ).status(),
  ).toBe(401);
  await outsider.close();
});
