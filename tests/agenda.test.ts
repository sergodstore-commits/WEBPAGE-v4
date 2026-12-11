import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  agendaAddDays,
  agendaFree,
  agendaInstant,
  agendaLocal,
  agendaToday,
  nextPaymentMonth,
} from '../lib/agenda';
const testRoot = path.resolve('.data'),
  directory = path.join(testRoot, 'test-agenda-' + randomUUID());
Object.assign(process.env, {
  LOCAL_DATA_DIR: directory,
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:3000',
  DATABASE_SCHEMA: 'public',
});
for (const key of [
  'DATABASE_URL',
  'VERCEL',
  'SMTP_HOST',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'AGENDA_VAPID_PUBLIC_KEY',
  'AGENDA_VAPID_PRIVATE_KEY',
  'AGENDA_VAPID_SUBJECT',
])
  delete process.env[key];
test('Fechas de Santiago y pagos mensuales conservan días y horario', () => {
  assert.equal(agendaToday('2026-12-11T01:00:00Z'), '2026-12-10');
  assert.equal(agendaInstant('2026-07-10T10:00'), '2026-07-10T14:00:00.000Z');
  assert.equal(agendaInstant('2026-12-10T10:00'), '2026-12-10T13:00:00.000Z');
  assert.equal(agendaLocal(agendaInstant('2026-12-10T10:00')), '2026-12-10T10:00');
  assert.throws(() => agendaInstant('2026-02-30T12:00'));
  assert.equal(agendaAddDays('2026-12-31', 1), '2027-01-01');
  assert.equal(nextPaymentMonth('2027-01-31', 31), '2027-02-28');
  assert.equal(nextPaymentMonth('2027-02-28', 31), '2027-03-31');
});
test('Editar vencimiento cambia el ancla mensual y febrero conserva el día original', async () => {
  const { initialAgenda, applyAgendaCommand } = await import('../lib/server/agenda-engine');
  let data = initialAgenda();
  const apply = (command: unknown) => {
    data = applyAgendaCommand(data, command).data;
  };
  apply({ type: 'wallet.set', amount: 100000, goal: 0 });
  apply({
    type: 'payment.save',
    value: { title: 'Mensual', amount: 10000, due_on: '2027-01-31', repeat_monthly: true },
  });
  const id = data.payments[0].id;
  apply({
    type: 'payment.save',
    value: { id, title: 'Mensual', amount: 10000, due_on: '2027-01-15', repeat_monthly: true },
  });
  apply({ type: 'payment.allocate', id, amount: 10000 });
  apply({ type: 'payment.pay', id });
  assert.equal(data.payments[1].due_on, '2027-02-15');
  apply({
    type: 'payment.save',
    value: { title: 'Día 31', amount: 10000, due_on: '2027-01-31', repeat_monthly: true },
  });
  const late = data.payments.find((p) => p.title === 'Día 31')!;
  apply({ type: 'payment.allocate', id: late.id, amount: 10000 });
  apply({ type: 'payment.pay', id: late.id });
  const feb = data.payments.find((p) => p.title === 'Día 31' && !p.paid_at)!;
  apply({
    type: 'payment.save',
    value: {
      id: feb.id,
      title: feb.title,
      amount: 11000,
      due_on: feb.due_on,
      repeat_monthly: true,
    },
  });
  apply({ type: 'payment.allocate', id: feb.id, amount: 11000 });
  apply({ type: 'payment.pay', id: feb.id });
  assert.equal(data.payments.find((p) => p.title === 'Día 31' && !p.paid_at)!.due_on, '2027-03-31');
});
test('Agenda privada: permisos, dinero, fotos y recordatorios en PostgreSQL real', async (t) => {
  await mkdir(directory, { recursive: true });
  const { getDb, closeDb } = await import('../lib/server/db'),
    db = await getDb();
  const agenda = await import('../lib/server/agenda'),
    photos = await import('../lib/server/agenda-photos'),
    push = await import('../lib/server/agenda-notifications');
  const { createSession } = await import('../lib/server/auth');
  const api = await import('../app/api/admin/agenda/[...action]/route');
  t.after(async () => {
    await closeDb();
    const relative = path.relative(testRoot, directory);
    if (!relative.startsWith('test-agenda-') || relative.includes(path.sep))
      throw Error('Ruta de limpieza inválida');
    await rm(directory, { recursive: true, force: true });
  });
  async function user(role = 'admin', verified = true) {
    return (
      await db.query(
        "INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES($1,$2,'not-a-password','Prueba',$3,$4) RETURNING *",
        [randomUUID(), randomUUID() + '@example.test', role, verified],
      )
    ).rows[0];
  }
  const owner = await user(),
    other = await user(),
    customer = await user('customer'),
    unverified = await user('admin', false);
  const status = (n: number) => (e: any) => e.status === n;
  await t.test('Ningún administrador se apropia de una agenda sin configurar', async () => {
    await assert.rejects(agenda.agendaState(owner), status(403));
    await assert.rejects(agenda.bindAgendaOwner(customer.email), status(409));
    await assert.rejects(agenda.bindAgendaOwner(unverified.email), status(409));
    await agenda.bindAgendaOwner(owner.email);
    await assert.rejects(agenda.bindAgendaOwner(other.email), status(409));
  });
  await t.test('Solo el ID del propietario accede, aunque cambie su correo', async () => {
    await assert.rejects(agenda.agendaState(other), status(403));
    await assert.rejects(agenda.agendaState(customer), status(403));
    assert.equal((await agenda.agendaAccess(other)).owner, false);
    await agenda.assertAgendaOwner({ ...owner, email: 'new-email@example.test' });
  });
  const send = async (command: Record<string, unknown>) =>
    agenda.mutateAgenda(owner, {
      key: randomUUID(),
      revision: (await agenda.agendaState(owner)).revision,
      command,
    });
  await t.test('Un saldo de 100.000 reserva 40.000 sin alterar otro proveedor', async () => {
    await send({ type: 'wallet.set', amount: 100000, goal: 200000 });
    await send({
      type: 'payment.save',
      value: { title: 'Proveedor A', amount: 70000, due_on: '2027-01-31', repeat_monthly: true },
    });
    await send({
      type: 'payment.save',
      value: { title: 'Proveedor B', amount: 50000, due_on: '2027-01-10' },
    });
    let state = await agenda.agendaState(owner),
      a = state.payments[0];
    await send({ type: 'payment.allocate', id: a.id, amount: 40000 });
    state = await agenda.agendaState(owner);
    assert.equal(state.payments[0].amount - state.payments[0].allocated, 30000);
    assert.equal(state.payments[1].allocated, 0);
    assert.equal(agendaFree(state), 60000);
    await assert.rejects(send({ type: 'wallet.set', amount: 10000, goal: 0 }), status(409));
    await assert.rejects(send({ type: 'payment.pay', id: a.id }), status(409));
  });
  await t.test('Dos dispositivos compiten por el mismo saldo; solo uno guarda', async () => {
    const state = await agenda.agendaState(owner),
      a = state.payments[0],
      b = state.payments[1];
    const commands = [
      { type: 'payment.allocate', id: a.id, amount: 30000 },
      { type: 'payment.allocate', id: b.id, amount: 50000 },
    ];
    const results = await Promise.allSettled(
      commands.map((command) =>
        agenda.mutateAgenda(owner, { key: randomUUID(), revision: state.revision, command }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    const updated = await agenda.agendaState(owner);
    assert.ok(agendaFree(updated) >= 0);
    for (const p of updated.payments)
      if (p.allocated) await send({ type: 'payment.release', id: p.id, amount: p.allocated });
  });
  await t.test('Pagar y reintentar la misma operación descuenta una sola vez', async () => {
    let state = await agenda.agendaState(owner),
      a = state.payments[0];
    await send({ type: 'payment.allocate', id: a.id, amount: 70000 });
    state = await agenda.agendaState(owner);
    const payload = {
      key: randomUUID(),
      revision: state.revision,
      command: { type: 'payment.pay', id: a.id },
    };
    await agenda.mutateAgenda(owner, payload);
    state = await agenda.mutateAgenda(owner, payload);
    assert.equal(state.wallet.balance, 30000);
    assert.equal(state.payments[0].allocated, 0);
    assert.ok(state.payments[0].paid_at);
    assert.equal(state.payments.filter((p) => p.due_on === '2027-02-28').length, 1);
    await assert.rejects(send({ type: 'payment.pay', id: a.id }), status(409));
    await assert.rejects(
      agenda.mutateAgenda(owner, {
        ...payload,
        command: { type: 'wallet.set', amount: 1, goal: 0 },
      }),
      status(409),
    );
    assert.equal(
      Number(
        (await db.query("SELECT count(*) AS n FROM agenda_money_movements WHERE kind='paid'"))
          .rows[0].n,
      ),
      1,
    );
  });
  await t.test(
    'Corregir devuelve saldo una vez y no duplica la mensualidad al repagar',
    async () => {
      const a = (await agenda.agendaState(owner)).payments[0];
      await send({ type: 'payment.reopen', id: a.id });
      await assert.rejects(send({ type: 'payment.reopen', id: a.id }), status(409));
      assert.equal((await agenda.agendaState(owner)).wallet.balance, 100000);
      await send({ type: 'payment.allocate', id: a.id, amount: 70000 });
      await send({ type: 'payment.pay', id: a.id });
      assert.equal(
        (await agenda.agendaState(owner)).payments.filter((p) => p.due_on === '2027-02-28').length,
        1,
      );
    },
  );
  await t.test('Reservas de varios días bloquean cruces del mismo espacio', async () => {
    const e = {
      title: 'Familia de prueba',
      category: 'cabin',
      start_day: '2027-01-10',
      end_day: '2027-01-12',
      start_time: '10:00',
      end_time: '20:00',
      total: 200000,
      deposit: 50000,
    };
    await send({ type: 'event.save', value: e });
    await assert.rejects(
      send({ type: 'event.save', value: { ...e, title: 'Cruce', start_day: '2027-01-11' } }),
      status(409),
    );
    await send({ type: 'event.save', value: { ...e, category: 'pool' } });
    await assert.rejects(
      send({ type: 'event.save', value: { ...e, start_day: '2027-01-20', end_day: '2027-01-19' } }),
      status(400),
    );
    await assert.rejects(
      send({ type: 'event.save', value: { ...e, deposit: 300000 } }),
      status(400),
    );
  });
  let photoId = '';
  function uploadRequest(bytes: Uint8Array) {
    const f = new FormData();
    f.set('file', new File([new Uint8Array(bytes)], 'real.png', { type: 'image/png' }));
    return new Request('http://localhost:3000/api/admin/agenda/photos', {
      method: 'POST',
      body: f,
    });
  }
  await t.test('Fotos reales se comprimen y solo las sirve el dueño', async () => {
    const sharp = (await import('sharp')).default;
    const input = await sharp({
      create: { width: 1500, height: 1000, channels: 3, background: '#127384' },
    })
      .png()
      .toBuffer();
    await assert.rejects(photos.uploadAgendaPhoto(other, uploadRequest(input)), status(403));
    const p = await photos.uploadAgendaPhoto(owner, uploadRequest(input));
    photoId = p.id;
    assert.ok(p.bytes < 200000);
    const bytes = await photos.readAgendaPhoto(owner, photoId);
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.format, 'webp');
    assert.ok((meta.width || 0) <= 1200);
    await assert.rejects(photos.readAgendaPhoto(other, photoId), status(403));
    await assert.rejects(
      photos.uploadAgendaPhoto(owner, uploadRequest(new Uint8Array([1, 2, 3]))),
      status(400),
    );
  });
  await t.test('No se aceptan fotos ajenas o inexistentes y la cuota es estricta', async () => {
    await assert.rejects(
      send({
        type: 'template.save',
        value: { title: 'Ajena', text: 'No válida', photo_ids: [randomUUID()] },
      }),
      status(400),
    );
    await send({
      type: 'template.save',
      value: { title: 'Fotos piscina', text: 'Mensaje de prueba', photo_ids: [photoId] },
    });
    const id = randomUUID();
    await db.query(
      "INSERT INTO agenda_photos(id,owner_id,object_key,bytes,status) VALUES($1,$2,$3,20000000,'deleting')",
      [id, owner.id, owner.id + '/' + id + '.webp'],
    );
    const sharp = (await import('sharp')).default,
      input = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#123456' } })
        .png()
        .toBuffer();
    await assert.rejects(photos.uploadAgendaPhoto(owner, uploadRequest(input)), status(409));
    await db.query('DELETE FROM agenda_photos WHERE id=$1', [id]);
  });
  const cookie = 'sergod_session=' + (await createSession(owner.id)),
    otherCookie = 'sergod_session=' + (await createSession(other.id));
  async function request(action: string, method = 'GET', body?: unknown, session = cookie) {
    return api.GET(
      new Request('http://localhost:3000/api/admin/agenda/' + action, {
        method,
        headers: {
          Cookie: session,
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { params: Promise.resolve({ action: action.split('/') }) },
    );
  }
  await t.test('API, archivos y revisiones niegan acceso sin sesión o a otro admin', async () => {
    for (const action of ['state', 'revision', 'photos/' + photoId, 'notifications']) {
      assert.equal((await request(action, 'GET', undefined, '')).status, 401);
      assert.equal((await request(action, 'GET', undefined, otherCookie)).status, 403);
    }
    const response = await request('photos/' + photoId);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.equal(
      (
        await request(
          'command',
          'POST',
          {
            key: randomUUID(),
            revision: 1,
            command: { type: 'wallet.set', amount: 999999, goal: 0 },
          },
          otherCookie,
        )
      ).status,
      403,
    );
    const rev = await request('revision'),
      etag = rev.headers.get('etag')!;
    const cached = await api.GET(
      new Request('http://localhost:3000/api/admin/agenda/revision', {
        headers: { Cookie: cookie, 'If-None-Match': etag },
      }),
      { params: Promise.resolve({ action: ['revision'] }) },
    );
    assert.equal(cached.status, 304);
  });
  await t.test('CSRF y revisiones antiguas no sobrescriben cambios', async () => {
    const state = await agenda.agendaState(owner);
    await send({ type: 'task.save', value: { title: 'Nueva tarea' } });
    await assert.rejects(
      agenda.mutateAgenda(owner, {
        key: randomUUID(),
        revision: state.revision,
        command: { type: 'wallet.set', amount: 0, goal: 0 },
      }),
      status(409),
    );
    const response = await api.POST(
      new Request('http://localhost:3000/api/admin/agenda/command', {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Origin: 'https://example.invalid',
          'Content-Type': 'application/json',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ action: ['command'] }) },
    );
    assert.equal(response.status, 403);
  });
  await t.test(
    'Rutinas se renuevan una vez bajo concurrencia y conservan la agenda y el dinero',
    async () => {
      const today = agendaToday(),
        yesterday = agendaAddDays(today, -1);
      await send({
        type: 'task.save',
        value: {
          title: 'Rutina diaria de prueba',
          due_on: today,
          repeat_days: [1, 2, 3, 4, 5, 6, 7],
        },
      });
      await send({ type: 'task.save', value: { title: 'Tarea única vencida', due_on: yesterday } });
      const before = await agenda.agendaState(owner);
      const { revision, movements, ...data } = structuredClone(before);
      const daily = data.tasks.find((task) => task.title === 'Rutina diaria de prueba')!;
      daily.due_on = yesterday;
      daily.done = true;
      await db.query(
        'UPDATE agenda_state SET data=$2::jsonb,revision=revision+1 WHERE owner_id=$1',
        [owner.id, JSON.stringify(data)],
      );
      const revisions = await Promise.all([
        agenda.agendaRevision(owner),
        agenda.agendaRevision(owner),
      ]);
      assert.deepEqual(revisions, [revision + 2, revision + 2]);
      const after = await agenda.agendaState(owner);
      assert.equal(after.tasks.length, before.tasks.length);
      assert.equal(after.tasks.find((task) => task.id === daily.id)?.due_on, today);
      assert.equal(after.tasks.find((task) => task.id === daily.id)?.done, false);
      assert.equal(
        after.tasks.find((task) => task.title === 'Tarea única vencida')?.due_on,
        yesterday,
      );
      for (const key of ['events', 'payments', 'wallet', 'templates', 'movements'] as const)
        assert.deepEqual(after[key], before[key]);
      assert.equal(await agenda.agendaRevision(owner), revision + 2);
    },
  );
  await t.test(
    'Limpieza no borra fotos aún referenciadas; eliminar retira referencias',
    async () => {
      await db.query("UPDATE agenda_photos SET created_at=now()-interval '2 days' WHERE id=$1", [
        photoId,
      ]);
      await photos.cleanAgendaPhotos(owner);
      await photos.readAgendaPhoto(owner, photoId);
      const state = await agenda.agendaState(owner);
      await assert.rejects(
        photos.deleteAgendaPhoto(owner, photoId, state.revision - 1),
        status(409),
      );
      const updated = await photos.deleteAgendaPhoto(owner, photoId, state.revision);
      assert.ok(updated.templates.every((t) => !t.photo_ids.includes(photoId)));
      await assert.rejects(photos.readAgendaPhoto(owner, photoId), status(404));
    },
  );
  await t.test('Un bucket público falla cerrado y nunca recibe fotos', async () => {
    const original = globalThis.fetch;
    process.env.SUPABASE_URL = 'https://storage.example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
    let writes = 0;
    globalThis.fetch = async (_url, options) => {
      if (options?.method) writes++;
      return Response.json({ public: true });
    };
    try {
      await assert.rejects(photos.ensurePrivateAgendaBucket(), status(503));
      assert.equal(writes, 0);
    } finally {
      globalThis.fetch = original;
      delete process.env.SUPABASE_URL;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
  });
  await t.test(
    'Storage reconoce NoSuchBucket de Supabase y verifica privacidad después de crear',
    async () => {
      const original = globalThis.fetch;
      process.env.SUPABASE_URL = 'https://storage.example.test';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
      let calls = 0;
      globalThis.fetch = async (_url, options) => {
        calls++;
        if (calls === 1)
          return Response.json(
            { code: 'NoSuchBucket', statusCode: '404', message: 'Bucket not found' },
            { status: 400 },
          );
        if (calls === 2) {
          assert.equal(options?.method, 'POST');
          assert.equal(JSON.parse(String(options?.body)).public, false);
          return Response.json({ created: true });
        }
        return Response.json({ public: false });
      };
      try {
        await photos.ensurePrivateAgendaBucket();
        assert.equal(calls, 3);
      } finally {
        globalThis.fetch = original;
        delete process.env.SUPABASE_URL;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      }
    },
  );
  await t.test(
    'Storage no trata un error de autenticación 400 como depósito inexistente',
    async () => {
      const original = globalThis.fetch;
      process.env.SUPABASE_URL = 'https://storage.example.test';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
      let writes = 0;
      globalThis.fetch = async (_url, options) => {
        if (options?.method) writes++;
        return Response.json({ code: 'InvalidJWT', statusCode: '403' }, { status: 400 });
      };
      try {
        await assert.rejects(photos.ensurePrivateAgendaBucket(), status(503));
        assert.equal(writes, 0);
      } finally {
        globalThis.fetch = original;
        delete process.env.SUPABASE_URL;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      }
    },
  );
  await t.test('Avisos rechazan destinos privados y no revelan datos en el bloqueo', async () => {
    assert.equal(push.validPushEndpoint('https://127.0.0.1/private'), false);
    assert.equal(push.validPushEndpoint('https://fcm.googleapis.com.evil.test/x'), false);
    assert.equal(push.validPushEndpoint('http://fcm.googleapis.com/x'), false);
    assert.equal(push.validPushEndpoint('https://fcm.googleapis.com/fcm/send/test'), true);
    Object.assign(process.env, {
      AGENDA_VAPID_PUBLIC_KEY: 'fake-public',
      AGENDA_VAPID_PRIVATE_KEY: 'fake-private',
      AGENDA_VAPID_SUBJECT: 'mailto:test@example.test',
    });
    await push.subscribeAgendaPush(owner, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      expirationTime: null,
      keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
    });
    await send({
      type: 'task.save',
      value: { title: 'Cliente privado debe $200.000', remind_at: '2020-01-01T10:00:00Z' },
    });
    let payload = '';
    const sender = async (_s: any, p: any) => {
      payload = String(p);
      return { statusCode: 201, body: '', headers: {} };
    };
    assert.equal((await push.sendDueAgendaReminders(Date.now() + 6000, sender)).sent, 1);
    assert.ok(!payload.includes('Cliente'));
    assert.ok(!payload.includes('200.000'));
    assert.equal((await push.sendDueAgendaReminders(Date.now() + 6000, sender)).sent, 0);
  });
  await t.test(
    'Completar una tarea cancela su aviso y baja inválida no rompe el envío',
    async () => {
      await send({
        type: 'task.save',
        value: { title: 'Cancelada', remind_at: '2020-01-01T10:00:00Z' },
      });
      const task = (await agenda.agendaState(owner)).tasks.find((t) => t.title === 'Cancelada')!;
      await send({ type: 'task.done', id: task.id, done: true });
      assert.equal(
        (
          await push.sendDueAgendaReminders(Date.now() + 6000, async () => {
            throw Error('No debe enviar');
          })
        ).sent,
        0,
      );
      await send({
        type: 'task.save',
        value: { title: 'Dispositivo retirado', remind_at: '2020-01-01T10:00:00Z' },
      });
      await push.sendDueAgendaReminders(Date.now() + 6000, async () => {
        throw Object.assign(Error(), { statusCode: 410 });
      });
      assert.equal(
        Number((await db.query('SELECT count(*) AS n FROM agenda_push_subscriptions')).rows[0].n),
        0,
      );
    },
  );
  await t.test('El service worker no almacena páginas, fotos ni API privadas', async () => {
    const source = await readFile('public/agenda-sw.js', 'utf8');
    assert.ok(!source.includes('caches.'));
    assert.ok(!source.includes('cache.put'));
    assert.match(source, /fetch\(event.request\)/);
  });
});
