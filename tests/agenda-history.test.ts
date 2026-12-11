import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { agendaAddDays, agendaToday } from '../lib/agenda';
import { summarizeAgendaMonth, type AgendaTaskRecord } from '../lib/agenda-report';
import { initialAgenda, applyAgendaCommand } from '../lib/server/agenda-engine';
const testRoot = path.resolve('.data'),
  directory = path.join(testRoot, 'test-agenda-history-' + randomUUID());
Object.assign(process.env, {
  LOCAL_DATA_DIR: directory,
  NODE_ENV: 'test',
  DATABASE_SCHEMA: 'public',
});
for (const key of [
  'DATABASE_URL',
  'VERCEL',
  'SMTP_HOST',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
])
  delete process.env[key];

test('Historial: tiempo real, corrección y reintentos sin inflar minutos', () => {
  let data = applyAgendaCommand(initialAgenda(), {
    type: 'task.save',
    value: { title: 'Actividad', metric: 'exercise', due_on: '2026-12-12' },
  }).data;
  const id = data.tasks[0].id;
  assert.throws(() => applyAgendaCommand(data, { type: 'task.done', id, done: true }));
  data = applyAgendaCommand(
    data,
    { type: 'task.done', id, done: true, minutes: 25 },
    '2026-12-12T12:00:00Z',
  ).data;
  assert.equal(data.tasks[0].completed_at, '2026-12-12T12:00:00Z');
  assert.equal(data.tasks[0].minutes, 25);
  const retry = applyAgendaCommand(
    data,
    { type: 'task.done', id, done: true, minutes: 60 },
    '2026-12-12T13:00:00Z',
  ).data;
  assert.deepEqual(retry.tasks, data.tasks);
  data = applyAgendaCommand(data, { type: 'task.done', id, done: false }).data;
  assert.equal(data.tasks[0].completed_at, null);
  assert.equal(data.tasks[0].minutes, null);
});
test('Informe: mes de Santiago, días futuros, retiradas y marcas tardías', () => {
  const row = (patch: Partial<AgendaTaskRecord>): AgendaTaskRecord => ({
    task_id: randomUUID(),
    scheduled_on: '2026-12-12',
    title: 'Hábito',
    category: 'personal',
    status: 'pending',
    metric: null,
    minutes: null,
    completed_at: null,
    ...patch,
  });
  const rows = [
    row({ scheduled_on: '2026-11-30', status: 'done', completed_at: '2026-12-01T01:00:00Z' }),
    row({ status: 'done', metric: 'exercise', minutes: 25, completed_at: '2026-12-12T14:00:00Z' }),
    row({ status: 'done', metric: 'sleep', minutes: 450, completed_at: '2026-12-12T23:30:00Z' }),
    row({}),
    row({ status: 'cancelled' }),
    row({ scheduled_on: '2026-12-31' }),
    row({ scheduled_on: '2026-12-13', status: 'done', completed_at: '2027-01-01T04:00:00Z' }),
    row({
      scheduled_on: '2026-11-29',
      status: 'done',
      metric: 'exercise',
      minutes: 15,
      completed_at: '2026-12-12T14:30:00Z',
    }),
  ];
  const report = summarizeAgendaMonth(
    rows,
    '2026-12',
    '2026-11-01',
    '2026-12-13',
    '2026-12-13T20:00:00Z',
  );
  assert.equal(report.total, 4);
  assert.equal(report.completed, 2);
  assert.equal(report.unrecorded, 2);
  assert.equal(report.previous_rate, 50);
  assert.equal(report.exercise_minutes, 40);
  assert.equal(report.exercise_days, 1);
  assert.equal(report.sleep_hours_average, 7.5);
  const empty = summarizeAgendaMonth(
    [],
    '2026-12',
    '2026-12-11',
    '2026-12-13',
    '2026-12-13T20:00:00Z',
  );
  assert.equal(empty.completion_rate, null);
  assert.equal(empty.previous_rate, null);
  assert.equal(empty.sleep_hours_average, null);
});
test('Historial privado: PostgreSQL, renovación, concurrencia y permisos', async (t) => {
  await mkdir(directory, { recursive: true });
  const { getDb, closeDb } = await import('../lib/server/db'),
    db = await getDb(),
    agenda = await import('../lib/server/agenda');
  t.after(async () => {
    await closeDb();
    const relative = path.relative(testRoot, directory);
    if (!relative.startsWith('test-agenda-history-') || relative.includes(path.sep))
      throw Error('Ruta no válida');
    await rm(directory, { recursive: true, force: true });
  });
  async function user() {
    return (
      await db.query(
        "INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES($1,$2,'not-a-password','Prueba','admin',true) RETURNING *",
        [randomUUID(), randomUUID() + '@example.test'],
      )
    ).rows[0];
  }
  const owner = await user(),
    other = await user();
  await agenda.bindAgendaOwner(owner.email);
  const today = agendaToday(),
    month = today.slice(0, 7);
  const send = async (command: unknown) =>
    agenda.mutateAgenda(owner, {
      key: randomUUID(),
      revision: (await agenda.agendaState(owner)).revision,
      command,
    });
  await t.test(
    'Marcar y desmarcar actualiza el informe y una competencia guarda una sola vez',
    async () => {
      let state = await send({
        type: 'task.save',
        value: {
          title: 'Caminar',
          due_on: today,
          metric: 'exercise',
          category: 'personal',
          repeat_days: [1, 2, 3, 4, 5, 6, 7],
        },
      });
      const id = state.tasks[0].id,
        payload = {
          key: randomUUID(),
          revision: state.revision,
          command: { type: 'task.done', id, done: true, minutes: 20 },
        };
      await agenda.mutateAgenda(owner, payload);
      await agenda.mutateAgenda(owner, payload);
      let report = await agenda.agendaMonthlyReport(owner, month);
      assert.equal(report.completed, 1);
      assert.equal(report.exercise_minutes, 20);
      await send({ type: 'task.done', id, done: false });
      report = await agenda.agendaMonthlyReport(owner, month);
      assert.equal(report.completed, 0);
      assert.equal(report.exercise_minutes, 0);
      state = await agenda.agendaState(owner);
      const attempts = await Promise.allSettled(
        [15, 30].map((minutes) =>
          agenda.mutateAgenda(owner, {
            key: randomUUID(),
            revision: state.revision,
            command: { type: 'task.done', id, done: true, minutes },
          }),
        ),
      );
      assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1);
      report = await agenda.agendaMonthlyReport(owner, month);
      assert.equal(report.completed, 1);
      assert.ok([15, 30].includes(report.exercise_minutes));
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int AS n FROM agenda_task_records WHERE owner_id=$1 AND task_id=$2',
            [owner.id, id],
          )
        ).rows[0].n,
        1,
      );
    },
  );
  await t.test('Renombrar y eliminar la tarea conserva su registro', async () => {
    const task = (await agenda.agendaState(owner)).tasks[0];
    await send({
      type: 'task.save',
      value: { id: task.id, title: 'Caminar editado', due_on: today, category: 'personal' },
    });
    await send({ type: 'task.delete', id: task.id });
    const report = await agenda.agendaMonthlyReport(owner, month);
    assert.equal(report.completed, 1);
    assert.equal(report.records.find((r) => r.task_id === task.id)?.title, 'Caminar');
  });
  await t.test(
    'Días sin abrir la app quedan sin marca y no se inventa historia previa',
    async () => {
      await send({
        type: 'task.save',
        value: {
          title: 'Dientes',
          due_on: today,
          category: 'personal',
          repeat_days: [1, 2, 3, 4, 5, 6, 7],
        },
      });
      const state = await agenda.agendaState(owner),
        { revision, movements, ...data } = structuredClone(state),
        routine = data.tasks.find((task) => task.title === 'Dientes')!;
      routine.due_on = agendaAddDays(today, -50);
      await db.query(
        'UPDATE agenda_task_tracking SET started_on=$2::date,through_day=$3::date WHERE owner_id=$1',
        [owner.id, agendaAddDays(today, -2), agendaAddDays(today, -3)],
      );
      await db.query(
        'UPDATE agenda_state SET data=$2::jsonb,revision=revision+1 WHERE owner_id=$1',
        [owner.id, JSON.stringify(data)],
      );
      await agenda.agendaRevision(owner);
      await agenda.agendaState(owner);
      const records = (
        await db.query(
          'SELECT scheduled_on::text FROM agenda_task_records WHERE owner_id=$1 AND task_id=$2 ORDER BY scheduled_on',
          [owner.id, routine.id],
        )
      ).rows;
      assert.deepEqual(
        records.map((r) => r.scheduled_on),
        [agendaAddDays(today, -2), agendaAddDays(today, -1), today],
      );
      const after = await agenda.agendaState(owner);
      assert.equal(after.tasks.length, data.tasks.length);
      assert.deepEqual(after.wallet, data.wallet);
      assert.deepEqual(after.events, data.events);
      assert.deepEqual(after.payments, data.payments);
    },
  );
  await t.test(
    'Otro administrador no ve informes; meses inválidos y futuros se rechazan',
    async () => {
      await assert.rejects(
        agenda.agendaMonthlyReport(other, month),
        (error: any) => error.status === 403,
      );
      await assert.rejects(agenda.agendaMonthlyReport(owner, '2026-99'));
      await assert.rejects(
        agenda.agendaMonthlyReport(owner, '2099-01'),
        (error: any) => error.status === 400,
      );
      const privacy = (
        await db.query(
          "SELECT relname,relrowsecurity FROM pg_class WHERE relname IN ('agenda_task_records','agenda_task_tracking')",
        )
      ).rows;
      assert.equal(privacy.length, 2);
      assert.ok(privacy.every((row) => row.relrowsecurity));
    },
  );
});

test('Historial: una rutina futura no se puede anticipar como completada', () => {
  const data = applyAgendaCommand(initialAgenda(), {
    type: 'task.save',
    value: { title: 'Rutina', due_on: '2026-12-12', repeat_days: [1, 2, 3, 4, 5, 6, 7] },
  }).data;
  assert.throws(() =>
    applyAgendaCommand(
      data,
      { type: 'task.done', id: data.tasks[0].id, done: true },
      '2026-12-11T15:00:00Z',
    ),
  );
  assert.equal(
    applyAgendaCommand(
      data,
      { type: 'task.done', id: data.tasks[0].id, done: true },
      '2026-12-12T15:00:00Z',
    ).data.tasks[0].done,
    true,
  );
});
