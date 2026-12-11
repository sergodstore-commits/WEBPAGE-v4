import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as webpush from 'web-push';
import {
  agendaAddDays,
  agendaInstant,
  agendaLocal,
  agendaToday,
  type AgendaTask,
} from '../lib/agenda';
import { taskReminderPlan } from '../lib/agenda-reminders';
const directory = path.resolve('.data/test-agenda-notes-' + randomUUID());
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOCAL_DATA_DIR: directory,
  DATABASE_SCHEMA: 'public',
});
for (const name of [
  'DATABASE_URL',
  'VERCEL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'AGENDA_VAPID_PUBLIC_KEY',
  'AGENDA_VAPID_PRIVATE_KEY',
])
  delete process.env[name];

test('Avisos: hora de Santiago, cruce de medianoche, DST, días y finalización', () => {
  const task: AgendaTask = {
    id: randomUUID(),
    title: 'Cepillado',
    done: false,
    due_on: '2026-12-12',
    remind_at: null,
    start_time: '00:05',
    notify_before: 10,
    repeat_days: [1, 2, 3, 4, 5, 6, 7],
  };
  const plan = taskReminderPlan(task, new Date('2026-12-12T02:00:00Z'))!;
  assert.equal(plan.remind_at, '2026-12-12T02:55:00.000Z');
  assert.equal(plan.day, '2026-12-12');
  assert.equal(
    taskReminderPlan({ ...task, done: true }, new Date('2026-12-12T03:00:00Z'))!.day,
    '2026-12-13',
  );
  assert.equal(taskReminderPlan(task, new Date('2026-12-12T04:00:00Z'))!.day, '2026-12-13');
  assert.equal(
    taskReminderPlan({ ...task, repeat_days: [] }, new Date('2026-12-12T04:00:00Z')),
    null,
  );
  assert.equal(taskReminderPlan({ ...task, notify_before: null }), null);
  assert.equal(
    taskReminderPlan(task, new Date('2026-12-12T03:00:00Z'), '2026-12-12')!.day,
    '2026-12-13',
  );
  assert.equal(
    taskReminderPlan(
      { ...task, start_time: '09:00', repeat_days: [1] },
      new Date('2026-12-12T04:00:00Z'),
    )!.day,
    '2026-12-14',
  );
  const dst = taskReminderPlan(
    { ...task, due_on: '2026-09-06', start_time: '00:10' },
    new Date('2026-09-06T03:00:00Z'),
  )!;
  assert.equal(agendaLocal(dst.starts_at), '2026-09-06T01:00');
  assert.equal(Date.parse(dst.starts_at) - Date.parse(dst.remind_at), 600000);
});

test('Bitácora y avisos: persistencia, exportación completa, cron autónomo y privacidad', async (t) => {
  await mkdir(directory, { recursive: true });
  const { getDb, closeDb } = await import('../lib/server/db'),
    db = await getDb();
  const agenda = await import('../lib/server/agenda'),
    notes = await import('../lib/server/agenda-notes'),
    push = await import('../lib/server/agenda-notifications');
  t.after(async () => {
    await closeDb();
    if (
      path.dirname(directory) !== path.resolve('.data') ||
      !path.basename(directory).startsWith('test-agenda-notes-')
    )
      throw Error('Ruta');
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
  const send = async (command: unknown) =>
    agenda.mutateAgenda(owner, {
      key: randomUUID(),
      revision: (await agenda.agendaState(owner)).revision,
      command,
    });
  const today = agendaToday();
  await t.test(
    'Añade varias notas sin duplicar reintentos, separadas de las instrucciones',
    async () => {
      const state = await send({
          type: 'task.save',
          value: { title: 'Piscina privada', due_on: today, notes: 'Instrucciones permanentes' },
        }),
        id = state.tasks[0].id;
      const payload = {
        key: randomUUID(),
        revision: state.revision,
        command: { type: 'task.note', id, day: today, text: 'Agua clara, revisión terminada.' },
      };
      await agenda.mutateAgenda(owner, payload);
      await agenda.mutateAgenda(owner, payload);
      await send({ type: 'task.note', id, day: today, text: 'Mañana revisar reactivos.' });
      const saved = await notes.agendaTaskNotes(owner, id);
      assert.equal(saved.note.match(/Agua clara/g)?.length, 1);
      assert.match(saved.note, /Mañana revisar/);
      assert.match(saved.note, /Santiago/);
      assert.equal((await agenda.agendaState(owner)).tasks[0].notes, 'Instrucciones permanentes');
      await assert.rejects(
        send({ type: 'task.note', id, day: agendaAddDays(today, -1), text: 'Otra fecha' }),
        (e: any) => e.status === 409,
      );
      await assert.rejects(notes.agendaTaskNotes(other, id), (e: any) => e.status === 403);
      await send({ type: 'task.done', id, done: true });
      await send({ type: 'task.delete', id });
      const text = await new Response(
        await notes.agendaNotesExport(owner, today.slice(0, 7), true),
      ).text();
      assert.match(text, /Tareas marcadas: 1\/1/);
      assert.match(text, /Agua clara/);
      assert.match(text, /Mañana revisar/);
      assert.match(text, /Piscina privada/);
      await assert.rejects(notes.agendaNotesExport(other, 'all'), (e: any) => e.status === 403);
    },
  );
  await t.test(
    'Exporta todas las notas por tramos, incluidas tareas retiradas y otros meses',
    async () => {
      for (let i = 0; i < 56; i++)
        await db.query(
          `INSERT INTO agenda_task_records(owner_id,task_id,scheduled_on,title,category,note) VALUES($1,$2,$3::date,$4,'personal',$5)`,
          [
            owner.id,
            randomUUID(),
            agendaAddDays(today, -i),
            'Registro ' + i,
            'Nota independiente ' + i,
          ],
        );
      const all = await new Response(await notes.agendaNotesExport(owner, 'all')).text();
      assert.equal(all.match(/Nota independiente/g)?.length, 56);
      assert.match(all, /Agua clara/);
      const monthly = await new Response(
        await notes.agendaNotesExport(owner, today.slice(0, 7)),
      ).text();
      assert.doesNotMatch(monthly, /Nota independiente 55/);
    },
  );
  await t.test('Renovar una rutina conserva las notas y desmarcar no borra el diario', async () => {
    let state = await send({
      type: 'task.save',
      value: {
        title: 'Caminar con notas',
        due_on: today,
        metric: 'exercise',
        repeat_days: [1, 2, 3, 4, 5, 6, 7],
      },
    });
    const id = state.tasks.at(-1)!.id;
    await send({
      type: 'task.done',
      id,
      done: true,
      minutes: 20,
      note: 'Caminé veinte minutos, sin molestias.',
    });
    await send({ type: 'task.done', id, done: false });
    assert.match((await notes.agendaTaskNotes(owner, id)).note, /sin molestias/);
    await db.transaction((tx) => agenda.lockAgenda(tx, owner.id, agendaAddDays(today, 1)));
    assert.equal((await notes.agendaTaskNotes(owner, id)).note, '');
    assert.match(
      await new Response(await notes.agendaNotesExport(owner, 'all')).text(),
      /Caminé veinte minutos/,
    );
  });
  const keys = webpush.generateVAPIDKeys();
  Object.assign(process.env, {
    AGENDA_VAPID_PUBLIC_KEY: keys.publicKey,
    AGENDA_VAPID_PRIVATE_KEY: keys.privateKey,
    AGENDA_VAPID_SUBJECT: 'mailto:test@example.test',
  });
  const endpoint = 'https://fcm.googleapis.com/fcm/send/test-agenda';
  await push.subscribeAgendaPush(owner, {
    endpoint,
    keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) },
  });
  const start = new Date(Date.now() + 5 * 60000),
    local = agendaLocal(start),
    day = local.slice(0, 10);
  let taskId = '';
  await t.test(
    'Un aviso repetido se envía y avanza sin abrir la app; notas no rearman el aviso',
    async () => {
      const state = await send({
        type: 'task.save',
        value: {
          title: 'Rutina',
          due_on: day,
          start_time: local.slice(11),
          notify_before: 10,
          repeat_days: [1, 2, 3, 4, 5, 6, 7],
        },
      });
      taskId = state.tasks.at(-1)!.id;
      const before = (await db.query('SELECT * FROM agenda_reminders WHERE target_id=$1', [taskId]))
        .rows[0];
      await send({
        type: 'task.note',
        id: taskId,
        day,
        text: 'Nota sensible que nunca aparece en la notificación',
      });
      assert.equal(
        (await db.query('SELECT id FROM agenda_reminders WHERE target_id=$1', [taskId])).rows[0].id,
        before.id,
      );
      let payload = '';
      const sent = await push.sendDueAgendaReminders(Date.now() + 6000, async (_s, p) => {
        payload = String(p);
        return { statusCode: 201, body: '', headers: {} };
      });
      assert.equal(sent.sent, 1);
      assert.doesNotMatch(payload, /sensible|Rutina/);
      const next = (
        await db.query(
          'SELECT *,scheduled_on::text AS day,last_notified_on::text AS last FROM agenda_reminders WHERE target_id=$1',
          [taskId],
        )
      ).rows[0];
      assert.equal(next.day, agendaAddDays(day, 1));
      assert.equal(next.last, day);
      assert.equal(next.status, 'pending');
      assert.equal(
        (
          await push.sendDueAgendaReminders(Date.now() + 6000, async () => {
            throw Error('Duplicado');
          })
        ).sent,
        0,
      );
      await send({ type: 'task.note', id: taskId, day, text: 'Segunda nota' });
      assert.equal(
        (await db.query('SELECT id FROM agenda_reminders WHERE target_id=$1', [taskId])).rows[0].id,
        next.id,
      );
    },
  );
  await t.test(
    'Cancelar, editar y retirar invalidan el aviso que ya se estaba enviando',
    async () => {
      await db.query(
        "UPDATE agenda_reminders SET remind_at=now()-interval '1 minute',starts_at=now()+interval '5 minutes' WHERE target_id=$1",
        [taskId],
      );
      await push.sendDueAgendaReminders(Date.now() + 6000, async () => {
        await send({
          type: 'task.save',
          value: {
            id: taskId,
            title: 'Nueva hora',
            due_on: day,
            start_time: '23:59',
            notify_before: 10,
          },
        });
        return { statusCode: 201, body: '', headers: {} };
      });
      const row = (
        await db.query('SELECT status,starts_at FROM agenda_reminders WHERE target_id=$1', [taskId])
      ).rows[0];
      assert.equal(row.status, 'pending');
      assert.equal(agendaLocal(row.starts_at).slice(11), '23:59');
      await send({ type: 'task.delete', id: taskId });
      assert.equal(
        (await db.query('SELECT status FROM agenda_reminders WHERE target_id=$1', [taskId])).rows[0]
          .status,
        'cancelled',
      );
    },
  );
  await t.test('Avisos vencidos no generan una avalancha al reabrir el celular', async () => {
    const state = await send({
        type: 'task.save',
        value: {
          title: 'Vencida',
          due_on: day,
          start_time: local.slice(11),
          notify_before: 10,
          repeat_days: [1, 2, 3, 4, 5, 6, 7],
        },
      }),
      id = state.tasks.at(-1)!.id;
    await db.query(
      "UPDATE agenda_reminders SET remind_at=now()-interval '20 minutes',starts_at=now()-interval '10 minutes' WHERE target_id=$1",
      [id],
    );
    assert.equal(
      (
        await push.sendDueAgendaReminders(Date.now() + 6000, async () => {
          throw Error('No enviar un vencido');
        })
      ).sent,
      0,
    );
    const next = (
      await db.query(
        'SELECT scheduled_on::text AS day,status FROM agenda_reminders WHERE target_id=$1',
        [id],
      )
    ).rows[0];
    assert.equal(next.day, agendaAddDays(day, 1));
    assert.equal(next.status, 'pending');
  });
  await t.test('Prueba de push solo al dispositivo inscrito por el propietario', async () => {
    let count = 0;
    const sender = async () => {
      count++;
      return { statusCode: 201, body: '', headers: {} };
    };
    await assert.rejects(
      push.testAgendaPush(other, endpoint, sender),
      (e: any) => e.status === 403,
    );
    await assert.rejects(
      push.testAgendaPush(owner, endpoint + 'other', sender),
      (e: any) => e.status === 404,
    );
    assert.deepEqual(await push.testAgendaPush(owner, endpoint, sender), { accepted: true });
    assert.equal(count, 1);
  });
});
