import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { agendaAddDays, agendaInstant, agendaToday } from '../lib/agenda';
import { initialAgenda, applyAgendaCommand } from '../lib/server/agenda-engine';
const directory = path.resolve('.data/test-agenda-journal-' + randomUUID());
Object.assign(process.env, {
  LOCAL_DATA_DIR: directory,
  DATABASE_SCHEMA: 'public',
  NODE_ENV: 'test',
});
for (const key of [
  'DATABASE_URL',
  'VERCEL',
  'SMTP_HOST',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
])
  delete process.env[key];

test('Bitácora: horarios opcionales, fin válido, futuro y sin cambios de rutina', () => {
  const data = initialAgenda(),
    now = '2026-12-12T18:00:00Z';
  const result = applyAgendaCommand(
    data,
    { type: 'journal.add', text: '  Hoy salí más tarde.  ' },
    now,
  );
  assert.deepEqual(result.data, data);
  assert.equal(result.journal?.occurred_at, null);
  assert.equal(result.journal?.body, 'Hoy salí más tarde.');
  assert.equal(result.journal?.created_at, now);
  const endOnly = applyAgendaCommand(
    data,
    {
      type: 'journal.add',
      text: 'Solo recuerdo que terminé a las diez.',
      ended_at: '2026-12-12T13:00:00Z',
    },
    now,
  );
  assert.equal(endOnly.journal?.occurred_at, null);
  assert.equal(endOnly.journal?.ended_at, '2026-12-12T13:00:00Z');
  for (const value of [
    { occurred_at: '2026-12-12T11:00:00Z', ended_at: '2026-12-12T10:00:00Z' },
    { occurred_at: '2026-12-13T10:00:00Z' },
  ])
    assert.throws(
      () => applyAgendaCommand(data, { type: 'journal.add', text: 'Error de hora', ...value }, now),
      (e: any) => e.status === 400,
    );
  assert.throws(() =>
    applyAgendaCommand(data, { type: 'journal.add', text: 'x'.repeat(2001) }, now),
  );
});
test('Bitácora privada: reintentos, memoria de horarios, meses y exportación paginada', async (t) => {
  await mkdir(directory, { recursive: true });
  const { getDb, closeDb } = await import('../lib/server/db'),
    db = await getDb();
  const agenda = await import('../lib/server/agenda'),
    journal = await import('../lib/server/agenda-journal'),
    notes = await import('../lib/server/agenda-notes');
  t.after(async () => {
    await closeDb();
    if (
      path.dirname(directory) !== path.resolve('.data') ||
      !path.basename(directory).startsWith('test-agenda-journal-')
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
  const today = agendaToday(),
    yesterday = agendaAddDays(today, -1);
  const send = async (command: unknown) =>
    agenda.mutateAgenda(owner, {
      key: randomUUID(),
      revision: (await agenda.agendaState(owner)).revision,
      command,
    });
  await t.test(
    'El relato guarda las horas reales sin completar ni reprogramar la tarea',
    async () => {
      const state = await send({
          type: 'task.save',
          value: { title: 'Piscina flexible', due_on: yesterday, start_time: '09:00' },
        }),
        task = state.tasks[0];
      const payload = {
        key: randomUUID(),
        revision: state.revision,
        command: {
          type: 'journal.add',
          text: 'Empecé más tarde por el traslado.',
          task_id: task.id,
          occurred_at: agendaInstant(yesterday + 'T10:15'),
          ended_at: agendaInstant(yesterday + 'T11:20'),
        },
      };
      await agenda.mutateAgenda(owner, payload);
      await agenda.mutateAgenda(owner, payload);
      const saved = await journal.agendaJournal(owner, 'all');
      assert.equal(saved.entries.length, 1);
      assert.equal(saved.entries[0].scheduled_at, agendaInstant(yesterday + 'T09:00'));
      assert.equal(saved.entries[0].occurred_at, agendaInstant(yesterday + 'T10:15'));
      const after = await agenda.agendaState(owner);
      for (const key of ['tasks', 'events', 'wallet', 'payments', 'templates'] as const)
        assert.deepEqual(after[key], state[key]);
      await send({ type: 'task.delete', id: task.id });
      assert.equal(
        (await journal.agendaJournal(owner, 'all')).entries[0].task_title,
        'Piscina flexible',
      );
    },
  );
  await t.test('La hora real no se inventa y el mes respeta el día de Santiago', async () => {
    await send({ type: 'journal.add', text: 'No recuerdo la hora exacta.' });
    const saved = (await journal.agendaJournal(owner, 'all')).entries.find((e) =>
      e.body.startsWith('No recuerdo'),
    )!;
    assert.equal(saved.occurred_at, null);
    assert.equal(saved.ended_at, null);
    await send({
      type: 'journal.add',
      text: 'Solo recuerdo el fin.',
      ended_at: agendaInstant(yesterday + 'T11:30'),
    });
    await db.query(
      `INSERT INTO agenda_journal_entries(id,owner_id,body,occurred_at) VALUES($1,$2,'Límite de noviembre','2026-12-01T02:30:00Z')`,
      [randomUUID(), owner.id],
    );
    assert.ok(
      (await journal.agendaJournal(owner, '2026-11')).entries.some(
        (e) => e.body === 'Límite de noviembre',
      ),
    );
    assert.ok(
      !(await journal.agendaJournal(owner, '2026-12')).entries.some(
        (e) => e.body === 'Límite de noviembre',
      ),
    );
  });
  await t.test(
    'No omite filas con la misma fecha, incluso con microsegundos de PostgreSQL',
    async () => {
      for (let i = 0; i < 46; i++)
        await db.query(
          `INSERT INTO agenda_journal_entries(id,owner_id,body,created_at) VALUES($1,$2,$3,'2026-10-15T15:00:00.123456Z')`,
          [randomUUID(), owner.id, 'Registro paginado ' + i],
        );
      let cursor: string | null = null;
      const ids: string[] = [];
      do {
        const page = await journal.agendaJournal(owner, 'all', cursor);
        ids.push(...page.entries.map((e) => e.id));
        cursor = page.next;
      } while (cursor);
      assert.equal(ids.length, 50);
      assert.equal(new Set(ids).size, 50);
      const exported = await new Response(await notes.agendaNotesExport(owner, 'all')).text();
      assert.equal(exported.match(/Registro paginado /g)?.length, 46);
      assert.match(exported, /Inicio real: No especificado/);
      assert.match(exported, /Empecé más tarde/);
      const october = await new Response(
        await notes.agendaNotesExport(owner, '2026-10', true),
      ).text();
      assert.match(october, /Registro paginado/);
      assert.doesNotMatch(october, /Empecé más tarde/);
    },
  );
  await t.test('Otro administrador, cursores inválidos y meses futuros no acceden', async () => {
    await assert.rejects(journal.agendaJournal(other, 'all'), (e: any) => e.status === 403);
    await assert.rejects(
      journal.agendaJournal(owner, 'all', 'not-json'),
      (e: any) => e.status === 400,
    );
    await assert.rejects(journal.agendaJournal(owner, '2999-01'), (e: any) => e.status === 400);
    const { createSession } = await import('../lib/server/auth');
    const api = await import('../app/api/admin/agenda/[...action]/route');
    const raw = await createSession(owner.id),
      otherRaw = await createSession(other.id);
    async function request(cookie = '') {
      return api.GET(
        new Request('http://localhost:3000/api/admin/agenda/journal?month=all', {
          headers: { Cookie: cookie },
        }),
        { params: Promise.resolve({ action: ['journal'] }) },
      );
    }
    assert.equal((await request()).status, 401);
    assert.equal((await request('sergod_session=' + otherRaw)).status, 403);
    const response = await request('sergod_session=' + raw);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
  });
});
